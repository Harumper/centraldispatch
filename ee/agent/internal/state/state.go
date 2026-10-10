// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

// Package state keeps the agent's identity on the backend: its private key (born here, never
// sent), its client certificate, the pinned CA of CentralDispatch and the channel URL.
package state

import (
	"crypto/ecdsa"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"os"
	"path/filepath"
)

// Identity is what `register` writes and `run` reads.
type Identity struct {
	URL        string `json:"url"`
	ConsumerID string `json:"consumerId"`
}

// Dir is the agent's state directory (0700).
type Dir string

func (d Dir) path(name string) string { return filepath.Join(string(d), name) }

// Files of the state directory.
const (
	KeyFile     = "agent.key"
	CertFile    = "agent.crt"
	CAFile      = "ca.pem"
	IdentFile   = "agent.json"
	AccountFile = "acme-account.key"
)

// Path of a state file.
func (d Dir) Path(name string) string { return d.path(name) }

// WriteFile writes atomically (temp + rename) with the given mode.
func WriteFile(path string, data []byte, mode os.FileMode) error {
	tmp, err := os.CreateTemp(filepath.Dir(path), ".tmp-"+filepath.Base(path)+"-*")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	if err := tmp.Chmod(mode); err != nil {
		tmp.Close()
		return err
	}
	if _, err := tmp.Write(data); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Sync(); err != nil {
		tmp.Close()
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmp.Name(), path)
}

// Save writes the identity files.
func (d Dir) Save(id Identity, key *ecdsa.PrivateKey, certPEM, caPEM []byte) error {
	if err := os.MkdirAll(string(d), 0o700); err != nil {
		return err
	}
	der, err := x509.MarshalECPrivateKey(key)
	if err != nil {
		return err
	}
	meta, _ := json.MarshalIndent(id, "", "  ")
	for _, f := range []struct {
		name string
		data []byte
		mode os.FileMode
	}{
		{KeyFile, pem.EncodeToMemory(&pem.Block{Type: "EC PRIVATE KEY", Bytes: der}), 0o600},
		{CertFile, certPEM, 0o644},
		{CAFile, caPEM, 0o644},
		{IdentFile, meta, 0o600},
	} {
		if err := WriteFile(d.path(f.name), f.data, f.mode); err != nil {
			return fmt.Errorf("writing %s: %w", f.name, err)
		}
	}
	return nil
}

// Load reads the identity written by Save.
func (d Dir) Load() (Identity, error) {
	var id Identity
	raw, err := os.ReadFile(d.path(IdentFile))
	if err != nil {
		return id, fmt.Errorf("not registered (%w) — run `cd-agent register` first", err)
	}
	if err := json.Unmarshal(raw, &id); err != nil {
		return id, err
	}
	if id.URL == "" || id.ConsumerID == "" {
		return id, errors.New("incomplete identity file")
	}
	return id, nil
}
