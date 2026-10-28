// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

package agent

import (
	"crypto"
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdh"
	"crypto/ecdsa"
	"crypto/hkdf"
	"crypto/sha256"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"

	"centraldispatch/cd-agent/internal/channel"
	"centraldispatch/cd-agent/internal/install"
)

// Sealed is a CENTRAL key sealed to this agent (lot E2 — mirrors backend/src/ee/agent/agentSeal.ts, contract v1):
// ECDH(ephemeral, the agent's mTLS client key) → HKDF-SHA256(no salt, sealInfo, 32) → AES-256-GCM over the key PEM,
// bound by its AAD to the agent, the deployment, the certificate and the moment. Std-lib only (no x/crypto).
type Sealed struct {
	V     int    `json:"v"`
	Rcpt  string `json:"rcpt"`
	Epk   string `json:"epk"`
	Nonce string `json:"nonce"`
	Ct    string `json:"ct"`
	Ts    int64  `json:"ts"`
}

const sealInfo = "centraldispatch/agent-seal/v1"

// ErrUnsealed: a pushed key in clear (or no key at all) — refused, there is no clear fallback.
var ErrUnsealed = errors.New("the pushed key is not sealed to this agent — refused (no clear fallback)")

func sealAAD(agentID, deploymentID, fingerprint string, ts int64) []byte {
	return []byte(strings.Join([]string{"cd-agent-seal-v1", agentID, deploymentID, fingerprint, strconv.FormatInt(ts, 10)}, "\n"))
}

// rcptOf names a recipient key: base64url(SHA-256(its SPKI DER)), no padding.
func rcptOf(pub *ecdsa.PublicKey) (string, error) {
	der, err := x509.MarshalPKIXPublicKey(pub)
	if err != nil {
		return "", err
	}
	sum := sha256.Sum256(der)
	return base64.RawURLEncoding.EncodeToString(sum[:]), nil
}

// sealedOf reads the `sealed` field of a pushed frame (nil when absent).
func sealedOf(v any) (*Sealed, error) {
	if v == nil {
		return nil, ErrUnsealed
	}
	raw, _ := json.Marshal(v)
	var s Sealed
	if err := json.Unmarshal(raw, &s); err != nil || s.Ct == "" {
		return nil, ErrUnsealed
	}
	return &s, nil
}

// openSealed opens s with the key it names (among keys: the current client key, then the previous one).
func openSealed(s *Sealed, keys []crypto.PrivateKey, aad []byte) ([]byte, error) {
	if s.V != 1 {
		return nil, fmt.Errorf("seal version %d unknown", s.V)
	}
	var mine *ecdsa.PrivateKey
	for _, k := range keys {
		if ek, ok := k.(*ecdsa.PrivateKey); ok {
			if r, err := rcptOf(&ek.PublicKey); err == nil && r == s.Rcpt {
				mine = ek
				break
			}
		}
	}
	if mine == nil {
		return nil, errors.New("sealed for a key this agent does not hold")
	}
	priv, err := mine.ECDH()
	if err != nil {
		return nil, err
	}
	epkDER, err := base64.StdEncoding.DecodeString(s.Epk)
	if err != nil {
		return nil, errors.New("seal: bad ephemeral key")
	}
	parsed, err := x509.ParsePKIXPublicKey(epkDER)
	ecPub, ok := parsed.(*ecdsa.PublicKey)
	if err != nil || !ok {
		return nil, errors.New("seal: bad ephemeral key")
	}
	epk, err := ecPub.ECDH()
	if err != nil || epk.Curve() != ecdh.P256() {
		return nil, errors.New("seal: the ephemeral key is not P-256")
	}
	secret, err := priv.ECDH(epk)
	if err != nil {
		return nil, err
	}
	key, err := hkdf.Key(sha256.New, secret, nil, sealInfo, 32)
	if err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	nonce, err1 := base64.StdEncoding.DecodeString(s.Nonce)
	ct, err2 := base64.StdEncoding.DecodeString(s.Ct)
	if err1 != nil || err2 != nil || len(nonce) != gcm.NonceSize() {
		return nil, errors.New("seal: malformed")
	}
	plain, err := gcm.Open(nil, nonce, ct, aad)
	if err != nil {
		return nil, errors.New("seal: does not open (another key, another context, or tampered)")
	}
	return plain, nil
}

// unseal opens the key of a pushed certificate — after checking the frame names THIS certificate and that it is not
// older than the one installed; a key in clear is refused (no fallback).
func (a *Agent) unseal(m channel.Message, d Deployment, certPEM, fp string) ([]byte, error) {
	if _, clear := m["keyPem"]; clear {
		return nil, ErrUnsealed
	}
	s, err := sealedOf(m["sealed"])
	if err != nil {
		return nil, err
	}
	leaf := leafOf([]byte(certPEM))
	if leaf == nil {
		return nil, errors.New("the pushed certificate is unreadable")
	}
	if fp == "" || install.Fingerprint(leaf) != fp {
		return nil, errors.New("the pushed fingerprint does not name the pushed certificate")
	}
	if raw, err := os.ReadFile(d.CertPath); err == nil {
		if cur := leafOf(raw); cur != nil && leaf.NotAfter.Before(cur.NotAfter) {
			return nil, fmt.Errorf("older than the installed certificate (until %s)", cur.NotAfter.Format(time.RFC3339))
		}
	}
	return openSealed(s, a.Opts.Holder.Keys(), sealAAD(a.Opts.ConsumerID, d.ID, fp, s.Ts))
}
