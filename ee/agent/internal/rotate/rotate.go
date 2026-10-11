// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

// Package rotate renews the agent's own client certificate before it expires — the agent would
// otherwise lock itself out of its channel. A new key and CSR are made HERE (the key never leaves),
// CentralDispatch signs over the channel and keeps accepting the certificate of the requesting
// connection until the new one is used: the agent switches, proves a NEW connection with the new
// certificate, and only then drops the old files; if that connection does not come up, it goes back
// to the old certificate (still accepted). A revoked agent cannot rotate (its channel is refused).
package rotate

import (
	"context"
	"crypto/ecdsa"
	"crypto/tls"
	"crypto/x509"
	"encoding/pem"
	"errors"
	"fmt"
	"log"
	"os"
	"sync"
	"time"

	"centraldispatch/cd-agent/internal/register"
	"centraldispatch/cd-agent/internal/state"
)

// Holder is the client certificate presented at each handshake.
type Holder struct {
	mu   sync.RWMutex
	cert *tls.Certificate
}

// NewHolder starts with cert.
func NewHolder(cert *tls.Certificate) *Holder { return &Holder{cert: cert} }

// Get is a tls.Config.GetClientCertificate.
func (h *Holder) Get(*tls.CertificateRequestInfo) (*tls.Certificate, error) {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return h.cert, nil
}

// Set swaps the certificate.
func (h *Holder) Set(c *tls.Certificate) {
	h.mu.Lock()
	h.cert = c
	h.mu.Unlock()
}

// Due reports whether the certificate at path expires within before.
func Due(path string, before time.Duration, now time.Time) bool {
	raw, err := os.ReadFile(path)
	if err != nil {
		return false
	}
	b, _ := pem.Decode(raw)
	if b == nil {
		return false
	}
	c, err := x509.ParseCertificate(b.Bytes)
	return err == nil && !now.Before(c.NotAfter.Add(-before))
}

// Ops are what the rotation needs from the running agent.
type Ops struct {
	Sign      func(ctx context.Context, csrPEM []byte) ([]byte, error) // the rotate request on the channel
	Reconnect func()                                                   // drop the channel (and idle connections)
	Ups       func() int64                                             // number of successful connections so far
	Timeout   time.Duration
}

func keyPEM(k *ecdsa.PrivateKey) []byte {
	der, _ := x509.MarshalECPrivateKey(k)
	return pem.EncodeToMemory(&pem.Block{Type: "EC PRIVATE KEY", Bytes: der})
}

// Run rotates the certificate of dir (hostname = CSR subject, informative).
func Run(ctx context.Context, dir state.Dir, h *Holder, hostname string, o Ops) error {
	caPEM, err := os.ReadFile(dir.Path(state.CAFile))
	if err != nil {
		return err
	}
	key, csr, err := register.NewCSR(hostname)
	if err != nil {
		return err
	}
	certPEM, err := o.Sign(ctx, csr)
	if err != nil {
		return fmt.Errorf("signing refused: %w", err)
	}
	if err := register.Verify(certPEM, caPEM, key); err != nil {
		return err
	}
	pair, err := tls.X509KeyPair(certPEM, keyPEM(key))
	if err != nil {
		return err
	}
	oldKey, _ := os.ReadFile(dir.Path(state.KeyFile))
	oldCert, _ := os.ReadFile(dir.Path(state.CertFile))
	oldPair, err := tls.X509KeyPair(oldCert, oldKey)
	if err != nil {
		return err
	}
	if err := state.WriteFile(dir.Path(state.KeyFile), keyPEM(key), 0o600); err != nil {
		return err
	}
	if err := state.WriteFile(dir.Path(state.CertFile), certPEM, 0o644); err != nil {
		_ = state.WriteFile(dir.Path(state.KeyFile), oldKey, 0o600)
		return err
	}
	before := o.Ups()
	h.Set(&pair)
	o.Reconnect()
	deadline := time.Now().Add(o.Timeout)
	for time.Now().Before(deadline) {
		if o.Ups() > before {
			log.Printf("[rotate] client certificate rotated; the new one opened the channel")
			return nil
		}
		time.Sleep(200 * time.Millisecond)
	}
	// the new certificate did not open the channel: back to the old one, still accepted by CentralDispatch
	_ = state.WriteFile(dir.Path(state.KeyFile), oldKey, 0o600)
	_ = state.WriteFile(dir.Path(state.CertFile), oldCert, 0o644)
	h.Set(&oldPair)
	o.Reconnect()
	return errors.New("the rotated certificate did not open the channel — kept the previous one")
}
