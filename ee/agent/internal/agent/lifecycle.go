// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

package agent

import (
	"context"
	"fmt"
	"log"
	"os"
	"time"

	"centraldispatch/cd-agent/internal/channel"
	"centraldispatch/cd-agent/internal/install"
	"centraldispatch/cd-agent/internal/reload"
	"centraldispatch/cd-agent/internal/rotate"
	"centraldispatch/cd-agent/internal/update"
)

func (a *Agent) deployment(id string) (Deployment, bool) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.cfg != nil {
		for _, d := range a.cfg.Deployments {
			if d.ID == id {
				return d, true
			}
		}
	}
	return Deployment{}, false
}

// onCertificate installs a CENTRAL certificate + key pushed by CentralDispatch (the clock is CD's).
// Lot C3: the certificate already installed is not installed again (no reload: a duplicate push restarts
// nothing), and one that failed is not retried before its backoff — CD backs off too.
// Lot E2: the key arrives SEALED to this agent's client key (seal.go) — a key in clear is refused, as is a frame
// whose fingerprint does not name its certificate, or a certificate older than the installed one.
func (a *Agent) onCertificate(m channel.Message) {
	id, _ := m["deploymentId"].(string)
	certPEM, _ := m["certPem"].(string)
	fp, _ := m["fingerprint"].(string)
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	d, ok := a.deployment(id)
	if !ok || d.Custody != "CENTRAL" {
		log.Printf("[agent] pushed certificate for %q ignored: not a CENTRAL deployment of this agent", id)
		return
	}
	if raw, err := os.ReadFile(d.CertPath); err == nil && fp != "" {
		if leaf := leafOf(raw); leaf != nil && install.Fingerprint(leaf) == fp {
			a.deliver(ctx, "status:"+d.ID, channel.Message{"type": "status", "deploymentId": d.ID, "ok": true, "fingerprint": fp, "notAfter": leaf.NotAfter.Format(time.RFC3339)})
			return
		}
	}
	a.mu.Lock()
	f := a.pushFail[d.ID]
	a.mu.Unlock()
	if fp != "" && f.fingerprint == fp && time.Now().Before(f.until) {
		a.deliver(ctx, "status:"+d.ID, channel.Message{"type": "status", "deploymentId": d.ID, "ok": false, "fingerprint": fp, "error": fmt.Sprintf("this certificate failed to install; not retried before %s", f.until.Format(time.RFC3339))})
		return
	}
	keyPEM, err := a.unseal(m, d, certPEM, fp)
	if err != nil {
		log.Printf("[agent] %s: pushed certificate refused (%v)", d.ID, err)
		a.deliver(ctx, "status:"+d.ID, channel.Message{"type": "status", "deploymentId": d.ID, "ok": false, "fingerprint": fp, "error": err.Error()})
		return
	}
	res, err := install.Apply(ctx, a.Opts.Roots, install.Target{
		Names: d.Names, CertPath: d.CertPath, KeyPath: d.KeyPath, CheckAddress: d.CheckAddress,
		Reload: func(c context.Context) error { return reload.Do(c, d.Reload, a.Opts.Reload) },
	}, []byte(certPEM), keyPEM)
	if err != nil {
		if f.fingerprint != fp {
			f = pushFailure{fingerprint: fp}
		}
		f.failures++
		f.until = time.Now().Add(min(15*time.Minute<<min(f.failures-1, 5), 6*time.Hour))
		a.mu.Lock()
		a.pushFail[d.ID] = f
		a.mu.Unlock()
		log.Printf("[agent] %s: pushed certificate not installed (%v) — not retried before %s", d.ID, err, f.until.Format(time.RFC3339))
		a.deliver(ctx, "status:"+d.ID, channel.Message{"type": "status", "deploymentId": d.ID, "ok": false, "fingerprint": fp, "error": err.Error()})
		return
	}
	a.mu.Lock()
	delete(a.pushFail, d.ID)
	a.mu.Unlock()
	log.Printf("[agent] %s: pushed certificate installed %s (until %s)", d.ID, res.Fingerprint[:12], res.NotAfter.Format(time.RFC3339))
	a.deliver(ctx, "status:"+d.ID, channel.Message{"type": "status", "deploymentId": d.ID, "ok": true, "fingerprint": res.Fingerprint, "notAfter": res.NotAfter.Format(time.RFC3339)})
}

// onUp: every (re)connection confirms a pending update, reports a rolled-back one and re-sends what waits.
func (a *Agent) onUp() {
	a.ups.Add(1)
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	if p := a.pending.Swap(nil); p != nil {
		// lot C3: a failed confirmation is reported as a failure (it was reported as a success)
		if err := update.Confirm(a.Opts.Dir, a.Opts.Exe, p); err != nil {
			log.Printf("[update] confirmation failed: %v", err)
			_, _ = a.Channel.Request(ctx, channel.Message{"type": "update-status", "ok": false, "version": p.To, "error": "confirmation failed: " + err.Error()})
		} else {
			_, _ = a.Channel.Request(ctx, channel.Message{"type": "update-status", "ok": true, "version": p.To})
		}
	}
	if r := update.TakeResult(a.Opts.Dir); r != "" {
		_, _ = a.Channel.Request(ctx, channel.Message{"type": "update-status", "ok": false, "error": r})
	}
	a.flush(ctx) // lot agent-3: the status the previous connection could not carry
}

// Confirmed reports whether no update is waiting for confirmation (the watchdog's test).
func (a *Agent) Confirmed() bool { return a.pending.Load() == nil }

func (a *Agent) maybeRotate(ctx context.Context) {
	path := a.Opts.Dir.Path("agent.crt")
	due, unreadable := rotate.Check(path, a.Opts.Holder, a.Opts.RotateBefore, time.Now())
	if unreadable != nil { // lot agent-3: never a silent « no rotation »
		log.Printf("[rotate] %s unreadable (%v) — deciding on the certificate in use (due: %v)", path, unreadable, due)
	}
	if !due || !a.rotating.CompareAndSwap(false, true) {
		return
	}
	defer a.rotating.Store(false)
	err := rotate.Run(ctx, a.Opts.Dir, a.Opts.Holder, a.Opts.Hostname, rotate.Ops{
		Sign: func(c context.Context, csr []byte) ([]byte, error) {
			res, err := a.Channel.Request(c, channel.Message{"type": "rotate", "csr": string(csr)})
			if err != nil {
				return nil, err
			}
			cert, _ := res["certPem"].(string)
			return []byte(cert), nil
		},
		Reconnect: func() { a.Opts.HTTP.CloseIdleConnections(); a.Channel.Reconnect() },
		Ups:       a.ups.Load,
		Timeout:   30 * time.Second,
	})
	if err != nil {
		log.Printf("[rotate] %v", err)
	}
}

// onUpdate applies an update order from CentralDispatch — only if the operator of this machine allowed it.
func (a *Agent) onUpdate(m channel.Message) {
	version, _ := m["version"].(string)
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()
	report := func(err error) {
		_, _ = a.Channel.Request(ctx, channel.Message{"type": "update-status", "ok": false, "version": version, "error": err.Error()})
	}
	if !a.Opts.AllowRemoteUpdate {
		log.Printf("[update] order for %s refused: start the agent with --allow-remote-update to permit remote updates", version)
		report(fmt.Errorf("remote updates are not allowed on this machine (start the agent with --allow-remote-update)"))
		return
	}
	if !a.updating.CompareAndSwap(false, true) {
		return
	}
	defer a.updating.Store(false)
	if err := a.Update(ctx, version); err != nil {
		log.Printf("[update] %s refused: %v", version, err)
		report(err)
	}
}

// Update downloads, verifies and swaps to version, then execs it (it confirms once its channel is up).
func (a *Agent) Update(ctx context.Context, version string) error {
	manifest, sig, bin, err := update.Download(ctx, a.Opts.HTTP, a.Channel.URL, version, a.Opts.Platform)
	if err != nil {
		return err
	}
	m, err := update.Verify(a.Opts.ReleaseKey, manifest, sig, bin, a.Opts.Platform, a.Opts.Version, update.Floor(a.Opts.Dir, a.Opts.Version))
	if err != nil {
		return err
	}
	if err := update.Swap(ctx, a.Opts.Dir, a.Opts.Exe, m, bin, a.Opts.Version); err != nil {
		return err
	}
	log.Printf("[update] %s verified and swapped in — restarting on it", m.Version)
	return update.Exec(a.Opts.Exe)
}
