// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

package agent

import (
	"context"
	"fmt"
	"log"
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
func (a *Agent) onCertificate(m channel.Message) {
	id, _ := m["deploymentId"].(string)
	certPEM, _ := m["certPem"].(string)
	keyPEM, _ := m["keyPem"].(string)
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	d, ok := a.deployment(id)
	if !ok || d.Custody != "CENTRAL" {
		log.Printf("[agent] pushed certificate for %q ignored: not a CENTRAL deployment of this agent", id)
		return
	}
	res, err := install.Apply(ctx, a.Opts.Roots, install.Target{
		Names: d.Names, CertPath: d.CertPath, KeyPath: d.KeyPath, CheckAddress: d.CheckAddress,
		Reload: func(c context.Context) error { return reload.Do(c, d.Reload, a.Opts.Reload) },
	}, []byte(certPEM), []byte(keyPEM))
	if err != nil {
		log.Printf("[agent] %s: pushed certificate not installed (%v)", d.ID, err)
		_, _ = a.Channel.Request(ctx, channel.Message{"type": "status", "deploymentId": d.ID, "ok": false, "error": err.Error()})
		return
	}
	log.Printf("[agent] %s: pushed certificate installed %s (until %s)", d.ID, res.Fingerprint[:12], res.NotAfter.Format(time.RFC3339))
	_, _ = a.Channel.Request(ctx, channel.Message{"type": "status", "deploymentId": d.ID, "ok": true, "fingerprint": res.Fingerprint, "notAfter": res.NotAfter.Format(time.RFC3339)})
}

// onUp: every (re)connection confirms a pending update and reports a rolled-back one.
func (a *Agent) onUp() {
	a.ups.Add(1)
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	if p := a.pending.Swap(nil); p != nil {
		if err := update.Confirm(a.Opts.Dir, a.Opts.Exe, p); err != nil {
			log.Printf("[update] confirmation failed: %v", err)
		}
		_, _ = a.Channel.Request(ctx, channel.Message{"type": "update-status", "ok": true, "version": p.To})
	}
	if r := update.TakeResult(a.Opts.Dir); r != "" {
		_, _ = a.Channel.Request(ctx, channel.Message{"type": "update-status", "ok": false, "error": r})
	}
}

// Confirmed reports whether no update is waiting for confirmation (the watchdog's test).
func (a *Agent) Confirmed() bool { return a.pending.Load() == nil }

func (a *Agent) maybeRotate(ctx context.Context) {
	if !rotate.Due(a.Opts.Dir.Path("agent.crt"), a.Opts.RotateBefore, time.Now()) || !a.rotating.CompareAndSwap(false, true) {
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
