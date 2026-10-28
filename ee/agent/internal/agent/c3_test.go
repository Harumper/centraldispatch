// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

package agent

import (
	"crypto/x509"
	"encoding/pem"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"centraldispatch/cd-agent/internal/channel"
	"centraldispatch/cd-agent/internal/install"
	"centraldispatch/cd-agent/internal/reload"
	"centraldispatch/cd-agent/internal/testpki"
)

var ca = testpki.NewCA()

func fingerprint(t *testing.T, certPEM []byte) string {
	block, _ := pem.Decode(certPEM)
	leaf, err := x509.ParseCertificate(block.Bytes)
	if err != nil {
		t.Fatal(err)
	}
	return install.Fingerprint(leaf)
}

// countingReload: a COMMAND reload appending to a file — the number of lines is the number of restarts.
func countingReload(t *testing.T) (reload.Spec, reload.Options, func() int) {
	counter := filepath.Join(t.TempDir(), "reloads")
	spec := reload.Spec{Kind: "COMMAND", Args: []string{"sh", "-c", "echo x >> " + counter}}
	return spec, reload.Options{AllowCommand: true}, func() int {
		b, _ := os.ReadFile(counter)
		return strings.Count(string(b), "\n")
	}
}

func newAgent(roots []string, ro reload.Options) *Agent {
	// offline channel: statuses are kept (outbox); its client key receives the sealed pushes (lot E2)
	return New(Options{Roots: roots, Reload: ro, ConsumerID: "agent-test", Holder: testHolder()}, &channel.Client{})
}

// Lot C3: a CENTRAL push of the certificate already installed restarts nothing; a failed one is not
// re-installed (no second restart) before its backoff; a new certificate goes through at once.
func TestCentralPushDedupAndBackoff(t *testing.T) {
	root := t.TempDir()
	spec, ro, reloads := countingReload(t)
	a := newAgent([]string{root}, ro)
	d := Deployment{ID: "c1", Custody: "CENTRAL", Names: []string{"app.example.test"}, CertPath: filepath.Join(root, "app.crt"), KeyPath: filepath.Join(root, "app.key"), Reload: spec}
	a.cfg = &Config{Deployments: []Deployment{d}}
	push := func(c, k []byte) {
		a.onCertificate(sealedPush(t, a, "c1", c, k))
	}

	good, goodKey := ca.Pair([]string{"app.example.test"}, time.Now().Add(60*24*time.Hour))
	push(good, goodKey)
	push(good, goodKey) // the same certificate again (a reconnect + the hook)
	if n := reloads(); n != 1 {
		t.Fatalf("restarts = %d, want 1: a duplicate push must not restart the service", n)
	}
	bad, _ := ca.Pair([]string{"app.example.test"}, time.Now().Add(60*24*time.Hour))
	_, otherKey := ca.Pair([]string{"app.example.test"}, time.Now().Add(time.Hour))
	push(bad, otherKey) // certificate and key do not match → refused before any write
	push(bad, otherKey)
	if f := a.pushFail["c1"]; f.failures != 1 || f.until.Before(time.Now().Add(10*time.Minute)) {
		t.Fatalf("the same failed certificate must be skipped within its backoff: %+v", f)
	}
	next, nextKey := ca.Pair([]string{"app.example.test"}, time.Now().Add(80*24*time.Hour))
	push(next, nextKey) // a NEW certificate (a renewal): installed at once
	if n := reloads(); n != 2 {
		t.Fatalf("restarts = %d, want 2", n)
	}
	if _, ok := a.pushFail["c1"]; ok {
		t.Fatal("a success clears the backoff")
	}
}
