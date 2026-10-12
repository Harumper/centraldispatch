// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

package update

import (
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"testing"

	"centraldispatch/cd-agent/internal/state"
)

func signed(t *testing.T, priv ed25519.PrivateKey, m Manifest, bin []byte) ([]byte, []byte) {
	sum := sha256.Sum256(bin)
	if m.SHA256 == "" {
		m.SHA256 = hex.EncodeToString(sum[:])
	}
	raw, _ := json.Marshal(m)
	return raw, []byte(base64.StdEncoding.EncodeToString(ed25519.Sign(priv, raw)))
}

func TestVerify(t *testing.T) {
	pub, priv, _ := ed25519.GenerateKey(rand.Reader)
	bin := []byte("new binary")
	ok, sig := signed(t, priv, Manifest{Version: "1.3.0", Platform: "linux-amd64"}, bin)
	if _, err := Verify(pub, ok, sig, bin, "linux-amd64", "1.2.0", "1.2.0"); err != nil {
		t.Fatalf("valid release refused: %v", err)
	}
	tampered := append([]byte{}, ok...)
	tampered[len(tampered)-3] ^= 1
	if _, err := Verify(pub, tampered, sig, bin, "linux-amd64", "1.2.0", "1.2.0"); err == nil {
		t.Error("tampered manifest accepted")
	}
	if _, err := Verify(pub, ok, sig, []byte("another binary"), "linux-amd64", "1.2.0", "1.2.0"); err == nil {
		t.Error("binary not matching the signed digest accepted")
	}
	if _, err := Verify(pub, ok, sig, bin, "linux-arm64", "1.2.0", "1.2.0"); err == nil {
		t.Error("wrong platform accepted")
	}
	if _, err := Verify(pub, ok, sig, bin, "linux-amd64", "1.3.0", "1.3.0"); !errors.Is(err, ErrDowngrade) {
		t.Error("same version must be refused")
	}
	old, oldSig := signed(t, priv, Manifest{Version: "1.1.0", Platform: "linux-amd64"}, bin)
	if _, err := Verify(pub, old, oldSig, bin, "linux-amd64", "1.0.0", "1.2.0"); !errors.Is(err, ErrDowngrade) {
		t.Error("an older signed (vulnerable) release below the floor must be refused")
	}
	if _, err := Verify(nil, ok, sig, bin, "linux-amd64", "1.2.0", "1.2.0"); !errors.Is(err, ErrNoReleaseKey) {
		t.Error("no pinned key must disable updates")
	}
	if _, err := ParseKey(""); !errors.Is(err, ErrNoReleaseKey) {
		t.Error("empty pinned key")
	}
}

func TestCompare(t *testing.T) {
	for _, c := range []struct {
		a, b string
		want int
	}{{"1.2.3", "1.2.3", 0}, {"1.10.0", "1.9.9", 1}, {"0.1.0-dev", "0.1.0", -1}, {"2.0.0", "10.0.0", -1}, {"1.0.0-rc.9", "1.0.0-rc.10", -1}, {"1.0.0-rc.10", "1.0.0-rc.9", 1}, {"1.0.0-alpha", "1.0.0-alpha.1", -1}, {"1.0.0-1", "1.0.0-alpha", -1}, {"1.0.0-beta", "1.0.0-alpha.9", 1}} {
		if got := Compare(c.a, c.b); got != c.want {
			t.Errorf("Compare(%s,%s)=%d", c.a, c.b, got)
		}
	}
}

func script(t *testing.T, body string) []byte {
	return []byte("#!/bin/sh\n" + body + "\n")
}

func TestSwapRefusesABinaryThatDoesNotStart(t *testing.T) {
	dir := state.Dir(t.TempDir())
	exe := filepath.Join(t.TempDir(), "cd-agent")
	_ = os.WriteFile(exe, script(t, "echo 1.0.0"), 0o755)
	err := Swap(context.Background(), dir, exe, Manifest{Version: "1.1.0"}, script(t, "exit 1"), "1.0.0")
	if err == nil {
		t.Fatal("a binary failing its selftest was swapped in")
	}
	if b, _ := os.ReadFile(exe); string(b) != string(script(t, "echo 1.0.0")) {
		t.Fatal("the running binary was touched")
	}
	if _, err := os.Stat(dir.Path(MarkerFile)); err == nil {
		t.Fatal("marker left behind")
	}
}

func TestSwapThenRollbackAfterUnconfirmedStarts(t *testing.T) {
	dir := state.Dir(t.TempDir())
	exe := filepath.Join(t.TempDir(), "cd-agent")
	oldBin, newBin := script(t, "echo 1.0.0"), script(t, `[ "$1" = selftest ] && echo 1.1.0`)
	_ = os.WriteFile(exe, oldBin, 0o755)
	if err := Swap(context.Background(), dir, exe, Manifest{Version: "1.1.0", MinVersion: "1.0.5"}, newBin, "1.0.0"); err != nil {
		t.Fatal(err)
	}
	for i := 1; i <= MaxAttempts; i++ {
		p, rb, err := Startup(dir, exe, "1.1.0")
		if err != nil || rb || p == nil || p.Attempts != i {
			t.Fatalf("start %d: pending=%v rollback=%v err=%v", i, p, rb, err)
		}
	}
	if _, rb, err := Startup(dir, exe, "1.1.0"); err != nil || !rb {
		t.Fatalf("expected a rollback after %d unconfirmed starts (err=%v)", MaxAttempts, err)
	}
	if b, _ := os.ReadFile(exe); string(b) != string(oldBin) {
		t.Fatal("previous binary not restored")
	}
	if r := TakeResult(dir); r == "" {
		t.Fatal("the rollback must be reported")
	}
}

func TestConfirmRaisesTheFloor(t *testing.T) {
	dir := state.Dir(t.TempDir())
	exe := filepath.Join(t.TempDir(), "cd-agent")
	_ = os.WriteFile(exe, script(t, "echo 1.0.0"), 0o755)
	if err := Swap(context.Background(), dir, exe, Manifest{Version: "1.1.0", MinVersion: "1.1.0"}, script(t, `[ "$1" = selftest ] && echo 1.1.0`), "1.0.0"); err != nil {
		t.Fatal(err)
	}
	p, _, _ := Startup(dir, exe, "1.1.0")
	if err := Confirm(dir, exe, p); err != nil {
		t.Fatal(err)
	}
	if f := Floor(dir, "1.1.0"); f != "1.1.0" {
		t.Fatalf("floor %s", f)
	}
	if _, err := os.Stat(exe + ".prev"); err == nil {
		t.Fatal("previous binary must go once confirmed")
	}
}
