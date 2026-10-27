// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

// Package agent reconciles what CentralDispatch wants (the deployments pushed on the channel) with
// what this backend holds. In ISOLATED custody the AGENT carries the clock: a certificate is
// renewed when it expires within --renew-before (+ a per-deployment jitter up to 12 h), a failure
// backs off exponentially (5 min → 6 h, jittered). After each attempt the agent reports its status
// (fingerprint and expiry — never a key) and, on success, the public chain.
package agent

import (
	"context"
	"crypto/ed25519"
	"crypto/sha256"
	"crypto/x509"
	"encoding/binary"
	"encoding/json"
	"encoding/pem"
	"log"
	"net/http"
	"os"
	"slices"
	"sync"
	"sync/atomic"
	"time"

	"centraldispatch/cd-agent/internal/acmeiso"
	"centraldispatch/cd-agent/internal/channel"
	"centraldispatch/cd-agent/internal/install"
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
	ACME struct {
		Directory string `json:"directory"`
		Email     string `json:"email"`
		CAPEM     string `json:"caPem"`
	} `json:"acme"`
	Deployments []Deployment `json:"deployments"`
}

// Options are the local settings of this agent.
type Options struct {
	Dir                state.Dir
	Roots              []string
	Reload             reload.Options
	Resolver           string
	PropagationTimeout time.Duration
	CheckInterval      time.Duration
	RenewBefore        time.Duration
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

type attempt struct {
	failures int
	next     time.Time
}

// obtained: an isolated certificate already issued whose install failed (lot C3: retried as is — a local
// failure never costs another ACME order; Let's Encrypt allows 5 duplicate certificates a week).
type obtained struct {
	names    []string
	cert     []byte
	key      []byte
	notAfter time.Time
}

// pushFailure: a CENTRAL certificate whose install failed (lot C3: the same one is not re-installed —
// and the service not restarted twice again — before its backoff).
type pushFailure struct {
	fingerprint string
	failures    int
	until       time.Time
}

// Agent is the reconciler.
type Agent struct {
	Opts    Options
	Channel *channel.Client

	mu        sync.Mutex
	cfg       *Config
	wake      chan struct{}
	backoff   map[string]attempt
	obtained  map[string]obtained                                                          // reconcile goroutine only
	issue     func(ctx context.Context, cfg *Config, d Deployment) ([]byte, []byte, error) // acmeiso.Obtain; a fake in tests
	pushFail  map[string]pushFailure                                                       // under mu
	out       outbox                                                                       // lot agent-3: status / report not delivered yet
	send      func(ctx context.Context, m channel.Message) (channel.Message, error)        // Channel.Request; a fake in tests
	ups       atomic.Int64
	rotating  atomic.Bool
	updating  atomic.Bool
	mirroring atomic.Bool
	pending   atomic.Pointer[update.Pending]
}

// New wires the agent to its channel.
func New(o Options, ch *channel.Client) *Agent {
	a := &Agent{Opts: o, Channel: ch, wake: make(chan struct{}, 1), backoff: map[string]attempt{}, obtained: map[string]obtained{}, pushFail: map[string]pushFailure{}}
	ch.OnConfig = a.onConfig
	ch.OnCertificate = a.onCertificate
	ch.OnUpdate = a.onUpdate
	ch.OnUp = a.onUp
	ch.OnMirror = a.onMirror
	a.pending.Store(o.Pending)
	a.loadObtained()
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

// Run reconciles on every config and every CheckInterval.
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
		a.reconcile(ctx)
		a.maybeRotate(ctx)
	}
}

func spread(id string, max time.Duration) time.Duration {
	sum := sha256.Sum256([]byte(id))
	return time.Duration(binary.BigEndian.Uint64(sum[:8]) % uint64(max))
}

// Due reports whether the installed certificate must be (re)obtained.
func Due(d Deployment, renewBefore time.Duration, now time.Time) bool {
	raw, err := os.ReadFile(d.CertPath)
	if err != nil {
		return true
	}
	block, _ := pem.Decode(raw)
	if block == nil {
		return true
	}
	leaf, err := x509.ParseCertificate(block.Bytes)
	if err != nil {
		return true
	}
	for _, n := range d.Names {
		found := false
		for _, s := range leaf.DNSNames {
			found = found || s == n
		}
		if !found {
			return true // names changed in CentralDispatch
		}
	}
	return !now.Before(leaf.NotAfter.Add(-renewBefore - spread(d.ID, 12*time.Hour)))
}

func (a *Agent) reconcile(ctx context.Context) {
	a.mu.Lock()
	cfg := a.cfg
	a.mu.Unlock()
	if cfg == nil {
		return
	}
	for _, d := range cfg.Deployments {
		if d.Custody != "" && d.Custody != "ISOLATED" {
			continue // CENTRAL: pushed by CentralDispatch (lot 6b), its socle carries the clock
		}
		if b := a.backoff[d.ID]; time.Now().Before(b.next) || !Due(d, a.Opts.RenewBefore, time.Now()) {
			continue
		}
		a.renew(ctx, cfg, d)
	}
}

func (a *Agent) renew(ctx context.Context, cfg *Config, d Deployment) {
	log.Printf("[agent] %s: obtaining %v", d.ID, d.Names)
	actx, cancel := context.WithTimeout(ctx, 10*time.Minute)
	defer cancel()
	certPEM, keyPEM, err := a.obtain(actx, cfg, d)
	var res install.Result
	if err == nil {
		res, err = install.Apply(actx, a.Opts.Roots, install.Target{
			Names: d.Names, CertPath: d.CertPath, KeyPath: d.KeyPath, CheckAddress: d.CheckAddress,
			Reload: func(c context.Context) error { return reload.Do(c, d.Reload, a.Opts.Reload) },
		}, certPEM, keyPEM)
	}
	if err != nil {
		b := a.backoff[d.ID]
		b.failures++
		wait := 5 * time.Minute << min(b.failures-1, 7)
		b.next = time.Now().Add(min(wait, 6*time.Hour) + spread(d.ID+time.Now().String(), wait/4+1))
		a.backoff[d.ID] = b
		log.Printf("[agent] %s: failed (%v) — next attempt %s", d.ID, err, b.next.Format(time.RFC3339))
		a.deliver(ctx, "status:"+d.ID, channel.Message{"type": "status", "deploymentId": d.ID, "ok": false, "error": err.Error()})
		return
	}
	delete(a.backoff, d.ID)
	if _, kept := a.obtained[d.ID]; kept {
		delete(a.obtained, d.ID)
		a.saveObtained()
	}
	log.Printf("[agent] %s: installed %s (until %s)", d.ID, res.Fingerprint[:12], res.NotAfter.Format(time.RFC3339))
	a.deliver(ctx, "report:"+d.ID, channel.Message{"type": "report", "certPem": string(certPEM)})
	a.deliver(ctx, "status:"+d.ID, channel.Message{"type": "status", "deploymentId": d.ID, "ok": true, "fingerprint": res.Fingerprint, "notAfter": res.NotAfter.Format(time.RFC3339)})
}

// obtain returns the certificate already issued for d when its install failed and it is still good for
// the same names (no new ACME order), else issues one and keeps it until it is installed.
func (a *Agent) obtain(ctx context.Context, cfg *Config, d Deployment) ([]byte, []byte, error) {
	if o, ok := a.obtained[d.ID]; ok && slices.Equal(o.names, d.Names) && time.Now().Before(o.notAfter.Add(-a.Opts.RenewBefore/2)) {
		log.Printf("[agent] %s: retrying the install of the certificate already obtained (no new ACME order)", d.ID)
		return o.cert, o.key, nil
	}
	if _, kept := a.obtained[d.ID]; kept {
		delete(a.obtained, d.ID) // stale (names changed, or too close to its expiry): a new order
		a.saveObtained()
	}
	issue := a.issue
	if issue == nil {
		issue = func(ctx context.Context, cfg *Config, d Deployment) ([]byte, []byte, error) {
			return acmeiso.Obtain(ctx, a.Opts.Dir, broker{a.Channel}, acmeiso.Config{
				Directory: cfg.ACME.Directory, Email: cfg.ACME.Email, CAPEM: cfg.ACME.CAPEM,
				Resolver: a.Opts.Resolver, PropagationTimeout: a.Opts.PropagationTimeout,
			}, d.Names)
		}
	}
	certPEM, keyPEM, err := issue(ctx, cfg, d)
	if err != nil {
		return nil, nil, err
	}
	if leaf := leafOf(certPEM); leaf != nil {
		a.obtained[d.ID] = obtained{names: slices.Clone(d.Names), cert: certPEM, key: keyPEM, notAfter: leaf.NotAfter}
		a.saveObtained() // lot agent-3: survives a restart until it is installed
	}
	return certPEM, keyPEM, nil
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
