// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

package install

import (
	"context"
	"crypto/tls"
	"errors"
	"net"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"centraldispatch/cd-agent/internal/testpki"
)

var ca = testpki.NewCA()

func setup(t *testing.T) (root string, tgt Target, oldCert, oldKey []byte) {
	root = t.TempDir()
	oldCert, oldKey = ca.Pair([]string{"app.example.net"}, time.Now().Add(48*time.Hour))
	tgt = Target{Names: []string{"app.example.net"}, CertPath: filepath.Join(root, "svc", "tls.crt"), KeyPath: filepath.Join(root, "svc", "tls.key")}
	_ = os.MkdirAll(filepath.Dir(tgt.CertPath), 0o755)
	_ = os.WriteFile(tgt.CertPath, oldCert, 0o644)
	_ = os.WriteFile(tgt.KeyPath, oldKey, 0o600)
	return
}

func read(t *testing.T, p string) []byte { b, _ := os.ReadFile(p); return b }

func TestAllowed(t *testing.T) {
	roots := []string{"/etc/nginx/certs"}
	for p, want := range map[string]bool{"/etc/nginx/certs/a.crt": true, "/etc/nginx/certs/x/a.crt": true, "/etc/nginx/certs": false, "/etc/nginx/certs/../shadow": false, "/etc/shadow": false, "/etc/nginx/certsX/a": false, "rel/a.crt": false} {
		if Allowed(roots, p) != want {
			t.Errorf("Allowed(%q) = %v", p, !want)
		}
	}
	if Allowed([]string{"/"}, "/etc/shadow") {
		t.Error("the filesystem root must never be an install root")
	}
}

func TestApplyInstallsAtomicallyAndReloads(t *testing.T) {
	root, tgt, _, _ := setup(t)
	reloads := 0
	tgt.Reload = func(context.Context) error { reloads++; return nil }
	newCert, newKey := ca.Pair([]string{"app.example.net"}, time.Now().Add(90*24*time.Hour))
	res, err := Apply(context.Background(), []string{root}, tgt, newCert, newKey)
	if err != nil {
		t.Fatal(err)
	}
	if string(read(t, tgt.CertPath)) != string(newCert) || string(read(t, tgt.KeyPath)) != string(newKey) || reloads != 1 || len(res.Fingerprint) != 64 {
		t.Fatalf("not installed: reloads=%d", reloads)
	}
	if info, _ := os.Stat(tgt.KeyPath); info.Mode().Perm() != 0o600 {
		t.Fatalf("key mode %v", info.Mode().Perm())
	}
	if left, _ := filepath.Glob(filepath.Join(root, "svc", ".tmp-*")); len(left) != 0 {
		t.Fatalf("temp files left: %v", left)
	}
}

func TestFailedReloadRollsBackAndReloadsTheOldCertificate(t *testing.T) {
	root, tgt, oldCert, oldKey := setup(t)
	calls := 0
	tgt.Reload = func(context.Context) error {
		calls++
		if calls == 1 {
			return errors.New("nginx: [emerg] bad certificate")
		}
		return nil
	}
	newCert, newKey := ca.Pair([]string{"app.example.net"}, time.Now().Add(90*24*time.Hour))
	_, err := Apply(context.Background(), []string{root}, tgt, newCert, newKey)
	if err == nil || !strings.Contains(err.Error(), "previous certificate restored") {
		t.Fatalf("want a rollback error, got %v", err)
	}
	if string(read(t, tgt.CertPath)) != string(oldCert) || string(read(t, tgt.KeyPath)) != string(oldKey) || calls != 2 {
		t.Fatalf("old files not restored or service not reloaded on them (calls=%d)", calls)
	}
}

// serve answers TLS with whatever certificate is on disk at handshake time (like a reloaded service).
func serve(t *testing.T, tgt Target, stale bool) string {
	ln, err := tls.Listen("tcp", "127.0.0.1:0", &tls.Config{GetCertificate: func(*tls.ClientHelloInfo) (*tls.Certificate, error) {
		if stale {
			c, k := ca.Pair([]string{"app.example.net"}, time.Now().Add(time.Hour))
			pair, err := tls.X509KeyPair(c, k)
			return &pair, err
		}
		pair, err := tls.LoadX509KeyPair(tgt.CertPath, tgt.KeyPath)
		return &pair, err
	}})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { ln.Close() })
	go func() {
		for {
			c, err := ln.Accept()
			if err != nil {
				return
			}
			_ = c.(*tls.Conn).Handshake()
			c.Close()
		}
	}()
	return ln.Addr().(*net.TCPAddr).String()
}

func TestCheckAddressConfirmsTheNewCertificateIsServed(t *testing.T) {
	root, tgt, _, _ := setup(t)
	tgt.CheckAddress, tgt.CheckTimeout = serve(t, tgt, false), 5*time.Second
	newCert, newKey := ca.Pair([]string{"app.example.net"}, time.Now().Add(90*24*time.Hour))
	if _, err := Apply(context.Background(), []string{root}, tgt, newCert, newKey); err != nil {
		t.Fatal(err)
	}
}

func TestServiceStillOnTheOldCertificateRollsBack(t *testing.T) {
	root, tgt, oldCert, _ := setup(t)
	tgt.CheckAddress, tgt.CheckTimeout = serve(t, tgt, true), 2*time.Second
	newCert, newKey := ca.Pair([]string{"app.example.net"}, time.Now().Add(90*24*time.Hour))
	if _, err := Apply(context.Background(), []string{root}, tgt, newCert, newKey); err == nil {
		t.Fatal("expected the check to fail")
	}
	if string(read(t, tgt.CertPath)) != string(oldCert) {
		t.Fatal("old certificate not restored")
	}
}

func TestNothingTouchedOnRefusal(t *testing.T) {
	root, tgt, oldCert, _ := setup(t)
	c1, _ := ca.Pair([]string{"app.example.net"}, time.Now().Add(time.Hour))
	_, k2 := ca.Pair([]string{"app.example.net"}, time.Now().Add(time.Hour))
	cases := map[string]func() (Target, []byte, []byte){
		"key of another certificate": func() (Target, []byte, []byte) { return tgt, c1, k2 },
		"names not covered": func() (Target, []byte, []byte) {
			c, k := ca.Pair([]string{"other.example.net"}, time.Now().Add(time.Hour))
			return tgt, c, k
		},
		"outside the install root": func() (Target, []byte, []byte) {
			o := tgt
			o.CertPath = "/etc/passwd"
			c, k := ca.Pair([]string{"app.example.net"}, time.Now().Add(time.Hour))
			return o, c, k
		},
	}
	for name, mk := range cases {
		target, c, k := mk()
		if _, err := Apply(context.Background(), []string{root}, target, c, k); err == nil {
			t.Errorf("%s: accepted", name)
		}
		if string(read(t, tgt.CertPath)) != string(oldCert) {
			t.Errorf("%s: the installed certificate was touched", name)
		}
	}
}

// Lot C3: a symlink under the install root is never followed — neither a symlinked directory leading
// outside, nor a file that is itself a link.
func TestAllowedNeverFollowsASymlink(t *testing.T) {
	root, outside := t.TempDir(), t.TempDir()
	if err := os.Symlink(outside, filepath.Join(root, "link")); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Join(outside, "target.crt"), filepath.Join(root, "a.crt")); err != nil {
		t.Fatal(err)
	}
	for p, want := range map[string]bool{filepath.Join(root, "ok.crt"): true, filepath.Join(root, "sub", "ok.crt"): true, filepath.Join(root, "link", "x.crt"): false, filepath.Join(root, "a.crt"): false} {
		if Allowed([]string{root}, p) != want {
			t.Errorf("Allowed(%q) = %v", p, !want)
		}
	}
}

// Lot C3: an apex certificate does not cover *.x; the wildcard one covers both a sub-name and itself.
func TestWildcardNeedsTheWildcardSAN(t *testing.T) {
	apexCert, apexKey := ca.Pair([]string{"x.example.test"}, time.Now().Add(time.Hour))
	if _, err := Check(apexCert, apexKey, []string{"*.x.example.test"}, time.Now()); err == nil {
		t.Fatal("an apex certificate must not satisfy *.x")
	}
	wc, wk := ca.Pair([]string{"x.example.test", "*.x.example.test"}, time.Now().Add(time.Hour))
	if _, err := Check(wc, wk, []string{"*.x.example.test", "app.x.example.test", "x.example.test"}, time.Now()); err != nil {
		t.Fatal(err)
	}
}
