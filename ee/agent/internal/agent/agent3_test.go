// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

package agent

import (
	"context"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"centraldispatch/cd-agent/internal/channel"
	"centraldispatch/cd-agent/internal/reload"
)

// fakeCD stands for the channel: offline (ErrOffline, nothing received) or online (every request received, ok).
type fakeCD struct {
	mu       sync.Mutex
	online   bool
	refuse   bool
	received []channel.Message
}

func (f *fakeCD) send(_ context.Context, m channel.Message) (channel.Message, error) {
	f.mu.Lock()
	defer f.mu.Unlock()
	if !f.online {
		return nil, channel.ErrOffline
	}
	f.received = append(f.received, m)
	if f.refuse {
		return channel.Message{"ok": false}, os.ErrPermission
	}
	return channel.Message{"ok": true}, nil
}

func (f *fakeCD) types() []string {
	f.mu.Lock()
	defer f.mu.Unlock()
	out := []string{}
	for _, m := range f.received {
		out = append(out, m["type"].(string)+":"+str(m["ok"]))
	}
	return out
}

func str(v any) string {
	if b, ok := v.(bool); ok && b {
		return "ok"
	}
	if v == nil {
		return ""
	}
	return "ko"
}

// Lot agent-3: a status the channel could not carry is kept — the latest per deployment — and re-sent once at
// the next connection; an answer (even a refusal) is a delivery, never re-sent.
func TestUndeliveredStatusIsResentAfterReconnection(t *testing.T) {
	root := t.TempDir()
	a := newAgent([]string{root}, reload.Options{})
	cd := &fakeCD{}
	a.send = cd.send
	d := Deployment{ID: "d1", Custody: "CENTRAL", Names: []string{"app.example.test"}, CertPath: filepath.Join(root, "app.crt"), KeyPath: filepath.Join(root, "app.key")}
	a.cfg = &Config{Deployments: []Deployment{d}}
	c, k := ca.Pair([]string{"app.example.test"}, time.Now().Add(60*24*time.Hour))
	a.onCertificate(channel.Message{"deploymentId": "d1", "certPem": string(c), "keyPem": string(k), "fingerprint": fingerprint(t, c)}) // installed while the channel is down
	if a.Pending() != 1 || len(cd.types()) != 0 {
		t.Fatalf("the status kept while offline: pending=%d received=%v", a.Pending(), cd.types())
	}
	a.flush(context.Background()) // still down: kept
	if a.Pending() != 1 {
		t.Fatal("a flush on a down channel keeps everything")
	}
	cd.online = true
	a.onUp() // the reconnection
	if got := cd.types(); len(got) != 1 || got[0] != "status:ok" || a.Pending() != 0 {
		t.Fatalf("re-sent at the reconnection: %v (pending %d)", got, a.Pending())
	}
	a.onUp()
	if len(cd.types()) != 1 {
		t.Fatal("delivered once only")
	}

	// the latest status per deployment wins; a refusal is an answer
	cd.online = false
	a.deliver(context.Background(), "status:d1", channel.Message{"type": "status", "ok": false, "error": "first"})
	a.deliver(context.Background(), "status:d1", channel.Message{"type": "status", "ok": true})
	if a.Pending() != 1 {
		t.Fatalf("one kept per key, got %d", a.Pending())
	}
	cd.online, cd.refuse = true, true
	a.flush(context.Background())
	if got := cd.types(); got[len(got)-1] != "status:ok" || a.Pending() != 0 {
		t.Fatalf("the latest is the one re-sent, and a refusal is not retried: %v (pending %d)", got, a.Pending())
	}
}
