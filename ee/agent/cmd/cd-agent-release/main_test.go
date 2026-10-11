// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

package main

import (
	"crypto/ed25519"
	"crypto/rand"
	"os"
	"path/filepath"
	"testing"

	"centraldispatch/cd-agent/internal/update"
)

func TestSignedReleaseVerifiesWithThePinnedKeyOnly(t *testing.T) {
	pub, priv, _ := ed25519.GenerateKey(rand.Reader)
	other, _, _ := ed25519.GenerateKey(rand.Reader)
	out := t.TempDir()
	dir, err := signRelease(priv, []byte("binary"), "1.2.0", "linux-amd64", "1.1.0", out)
	if err != nil {
		t.Fatal(err)
	}
	m, _ := os.ReadFile(filepath.Join(dir, "manifest.json"))
	sig, _ := os.ReadFile(filepath.Join(dir, "manifest.sig"))
	bin, _ := os.ReadFile(filepath.Join(dir, "cd-agent"))
	if _, err := update.Verify(pub, m, sig, bin, "linux-amd64", "1.0.0", "1.0.0"); err != nil {
		t.Fatalf("own key: %v", err)
	}
	if _, err := update.Verify(other, m, sig, bin, "linux-amd64", "1.0.0", "1.0.0"); err == nil {
		t.Fatal("another key must not verify")
	}
}
