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
	"centraldispatch/cd-agent/internal/state"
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

func isolated(root string) Deployment {
	return Deployment{ID: "d1", Names: []string{"app.example.test"}, CertPath: filepath.Join(root, "app.crt"), KeyPath: filepath.Join(root, "app.key")}
}

func issuing(a *Agent, orders *int) {
	a.issue = func(context.Context, *Config, Deployment) ([]byte, []byte, error) {
		*orders++
		c, k := ca.Pair([]string{"app.example.test"}, time.Now().Add(90*24*time.Hour))
		return c, k, nil
	}
}

// Lot agent-3: a report / status the channel could not carry is kept — the latest per deployment — and re-sent
// once at the next connection; an answer (even a refusal) is a delivery, never re-sent.
func TestUndeliveredReportAndStatusAreResentAfterReconnection(t *testing.T) {
	root := t.TempDir()
	a := newAgent([]string{root}, reload.Options{})
	cd := &fakeCD{}
	a.send = cd.send
	orders := 0
	issuing(a, &orders)
	a.renew(context.Background(), &Config{}, isolated(root)) // installed while the channel is down
	if a.Pending() != 2 || len(cd.types()) != 0 {
		t.Fatalf("report + status kept while offline: pending=%d received=%v", a.Pending(), cd.types())
	}
	a.flush(context.Background()) // still down: kept
	if a.Pending() != 2 {
		t.Fatal("a flush on a down channel keeps everything")
	}
	cd.online = true
	a.onUp() // the reconnection
	if got := cd.types(); len(got) != 2 || got[0] != "report:" || got[1] != "status:ok" || a.Pending() != 0 {
		t.Fatalf("re-sent in order at the reconnection: %v (pending %d)", got, a.Pending())
	}
	a.onUp()
	if len(cd.types()) != 2 {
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

// Lot agent-3: an isolated certificate obtained but not installed survives a RESTART (state directory, 0600):
// the new process retries its install — no new ACME order; once installed, the file is gone.
func TestObtainedCertificateSurvivesARestart(t *testing.T) {
	root, dir := t.TempDir(), state.Dir(t.TempDir())
	opts := Options{Dir: dir, Roots: []string{root}, RenewBefore: 30 * 24 * time.Hour}
	first := New(opts, &channel.Client{})
	first.send = (&fakeCD{}).send
	orders := 0
	issuing(first, &orders)
	d := isolated(root)
	broken := d
	broken.CertPath, broken.KeyPath = "/outside/app.crt", "/outside/app.key" // install refused
	first.renew(context.Background(), &Config{}, broken)
	if orders != 1 {
		t.Fatalf("orders = %d", orders)
	}
	fi, err := os.Lstat(dir.Path(PendingFile))
	if err != nil || fi.Mode().Perm() != 0o600 {
		t.Fatalf("kept on disk, mode 0600: %v %v", err, fi)
	}

	second := New(opts, &channel.Client{}) // the restart
	second.send = (&fakeCD{}).send
	issuing(second, &orders)
	second.renew(context.Background(), &Config{}, d)
	if orders != 1 {
		t.Fatalf("a restart must retry the certificate already obtained, not order again (orders = %d)", orders)
	}
	if _, err := os.Stat(d.CertPath); err != nil {
		t.Fatal("installed", err)
	}
	if _, err := os.Lstat(dir.Path(PendingFile)); !os.IsNotExist(err) {
		t.Fatal("nothing waits any more: the file is removed")
	}
}

// A symbolic link in place of the file is never followed (read nor written through).
func TestPendingFileSymlinkIgnored(t *testing.T) {
	dir := state.Dir(t.TempDir())
	target := filepath.Join(t.TempDir(), "elsewhere.json")
	if err := os.WriteFile(target, []byte(`{"d1":{"names":["app.example.test"],"certPem":"x","keyPem":"y","notAfter":"2999-01-01T00:00:00Z"}}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(target, dir.Path(PendingFile)); err != nil {
		t.Fatal(err)
	}
	a := New(Options{Dir: dir, RenewBefore: time.Hour}, &channel.Client{})
	if len(a.obtained) != 0 {
		t.Fatal("a symlinked pending file must be ignored")
	}
}
