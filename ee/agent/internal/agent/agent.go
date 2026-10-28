// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

// Package agent installs what CentralDispatch pushes: agents are CENTRAL only (the ISOLATED mode — the agent ordering
// its own certificate through the broker — was removed). CentralDispatch issues, renews and carries the clock; it
// pushes the desired deployments (config) and each certificate + key on the channel; the agent installs them
// atomically (pair checked, swap, reload, probe, rollback) and reports its status — never a key. Its own clock only
// rotates its client certificate.
package agent

import (
	"context"
	"crypto/ed25519"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"log"
	"net/http"
	"sync"
	"sync/atomic"
	"time"

	"centraldispatch/cd-agent/internal/channel"
	"centraldispatch/cd-agent/internal/mirror"
	"centraldispatch/cd-agent/internal/reload"
	"centraldispatch/cd-agent/internal/rotate"
	"centraldispatch/cd-agent/internal/state"
	"centraldispatch/cd-agent/internal/update"
)

// Deployment as pushed by CentralDispatch.
type Deployment struct {
	ID           string      `json:"id"`
	Names        []string    `json:"names"`
	Custody      string      `json:"custody"`
	CertPath     string      `json:"certPath"`
	KeyPath      string      `json:"keyPath"`
	Reload       reload.Spec `json:"reload"`
	CheckAddress string      `json:"checkAddress"`
}

// Config is CentralDispatch's desired state.
type Config struct {
	Deployments []Deployment `json:"deployments"`
}

// Options are the local settings of this agent.
type Options struct {
	Dir           state.Dir
	ConsumerID    string // this agent's identity (agent.json) — a sealed push is bound to it (lot E2)
	Roots         []string
	Reload        reload.Options
	CheckInterval time.Duration // how often the client certificate's rotation is checked
	// lot 6b
	RotateBefore      time.Duration
	AllowRemoteUpdate bool // the operator of THIS machine lets CentralDispatch order updates
	Version           string
	Platform          string
	Hostname          string
	ReleaseKey        ed25519.PublicKey // pinned at build; nil = updates disabled
	HTTP              *http.Client      // the channel's mTLS client (release downloads)
	Holder            *rotate.Holder
	Exe               string
	Pending           *update.Pending // an update this process must confirm (from update.Startup)
	Mirror            mirror.Options  // étape 5: standby host (empty Root = refused)
}

// pushFailure: a CENTRAL certificate whose install failed (lot C3: the same one is not re-installed —
// and the service not restarted twice again — before its backoff).
type pushFailure struct {
	fingerprint string
	failures    int
	until       time.Time
}

// Agent is the installer.
type Agent struct {
	Opts    Options
	Channel *channel.Client

	mu        sync.Mutex
	cfg       *Config
	wake      chan struct{}
	pushFail  map[string]pushFailure                                                // under mu
	out       outbox                                                                // lot agent-3: status not delivered yet
	send      func(ctx context.Context, m channel.Message) (channel.Message, error) // Channel.Request; a fake in tests
	ups       atomic.Int64
	rotating  atomic.Bool
	updating  atomic.Bool
	mirroring atomic.Bool
	pending   atomic.Pointer[update.Pending]
}

// New wires the agent to its channel.
func New(o Options, ch *channel.Client) *Agent {
	a := &Agent{Opts: o, Channel: ch, wake: make(chan struct{}, 1), pushFail: map[string]pushFailure{}}
	ch.OnConfig = a.onConfig
	ch.OnCertificate = a.onCertificate
	ch.OnUpdate = a.onUpdate
	ch.OnUp = a.onUp
	ch.OnMirror = a.onMirror
	a.pending.Store(o.Pending)
	return a
}

func (a *Agent) onConfig(m channel.Message) {
	raw, _ := json.Marshal(m)
	var cfg Config
	if err := json.Unmarshal(raw, &cfg); err != nil {
		log.Printf("[agent] bad config: %v", err)
		return
	}
	a.mu.Lock()
	a.cfg = &cfg
	a.mu.Unlock()
	log.Printf("[agent] config received: %d deployment(s)", len(cfg.Deployments))
	select {
	case a.wake <- struct{}{}:
	default:
	}
}

// Run checks the client certificate's rotation on every config and every CheckInterval (the certificates
// themselves arrive pushed: CentralDispatch carries their clock).
func (a *Agent) Run(ctx context.Context) {
	t := time.NewTicker(a.Opts.CheckInterval)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
		case <-a.wake:
		}
		a.maybeRotate(ctx)
	}
}

// leafOf parses the first certificate of a PEM chain, nil when unreadable.
func leafOf(certPEM []byte) *x509.Certificate {
	block, _ := pem.Decode(certPEM)
	if block == nil {
		return nil
	}
	leaf, err := x509.ParseCertificate(block.Bytes)
	if err != nil {
		return nil
	}
	return leaf
}
