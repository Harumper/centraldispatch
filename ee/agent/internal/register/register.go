// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

// Package register enrolls the agent: it generates its ECDSA P-256 key ON the backend, sends only
// a CSR with the one-time token to CentralDispatch (pinned CA, TLS 1.3), and keeps the returned
// client certificate. The private key never leaves the machine.
package register

import (
	"bytes"
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"centraldispatch/cd-agent/internal/state"
)

// Options of a registration.
type Options struct {
	URL      string // https://host:port of the agent endpoint
	CABase64 string // the CA pinned by the registration command
	Token    string
	Hostname string
}

type response struct {
	ConsumerID string `json:"consumerId"`
	CertPEM    string `json:"certPem"`
	CAPEM      string `json:"caPem"`
}

// PinnedClient is an HTTPS client trusting ONLY the given CA, optionally presenting a client certificate.
func PinnedClient(caPEM []byte, cert *tls.Certificate) (*http.Client, error) {
	if cert == nil {
		return PinnedClientWith(caPEM, nil)
	}
	return PinnedClientWith(caPEM, func(*tls.CertificateRequestInfo) (*tls.Certificate, error) { return cert, nil })
}

// PinnedClientWith takes the client certificate from get at each handshake (rotation swaps it live).
func PinnedClientWith(caPEM []byte, get func(*tls.CertificateRequestInfo) (*tls.Certificate, error)) (*http.Client, error) {
	pool := x509.NewCertPool()
	if !pool.AppendCertsFromPEM(caPEM) {
		return nil, errors.New("invalid CA")
	}
	cfg := &tls.Config{RootCAs: pool, MinVersion: tls.VersionTLS13, GetClientCertificate: get}
	return &http.Client{Timeout: 5 * time.Minute, Transport: &http.Transport{TLSClientConfig: cfg}}, nil
}

// NewCSR generates the key and its CSR (the subject is informative: CentralDispatch sets the identity).
func NewCSR(hostname string) (*ecdsa.PrivateKey, []byte, error) {
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return nil, nil, err
	}
	der, err := x509.CreateCertificateRequest(rand.Reader, &x509.CertificateRequest{Subject: pkix.Name{CommonName: hostname}}, key)
	if err != nil {
		return nil, nil, err
	}
	return key, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE REQUEST", Bytes: der}), nil
}

// Verify that a returned certificate chains to the pinned CA and carries OUR public key.
func Verify(certPEM, caPEM []byte, key *ecdsa.PrivateKey) error {
	block, _ := pem.Decode(certPEM)
	if block == nil {
		return errors.New("no certificate returned")
	}
	cert, err := x509.ParseCertificate(block.Bytes)
	if err != nil {
		return err
	}
	pool := x509.NewCertPool()
	pool.AppendCertsFromPEM(caPEM)
	if _, err := cert.Verify(x509.VerifyOptions{Roots: pool, KeyUsages: []x509.ExtKeyUsage{x509.ExtKeyUsageClientAuth}}); err != nil {
		return fmt.Errorf("certificate does not chain to the pinned CA: %w", err)
	}
	pub, ok := cert.PublicKey.(*ecdsa.PublicKey)
	if !ok || !pub.Equal(&key.PublicKey) {
		return errors.New("certificate is not for our key")
	}
	return nil
}

// Run performs the registration and saves the identity into dir.
func Run(ctx context.Context, dir state.Dir, o Options) (string, error) {
	caPEM, err := base64.StdEncoding.DecodeString(o.CABase64)
	if err != nil {
		return "", fmt.Errorf("--ca: %w", err)
	}
	client, err := PinnedClient(caPEM, nil)
	if err != nil {
		return "", err
	}
	key, csr, err := NewCSR(o.Hostname)
	if err != nil {
		return "", err
	}
	body, _ := json.Marshal(map[string]string{"token": o.Token, "csr": string(csr)})
	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(o.URL, "/")+"/register", bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	res, err := client.Do(req)
	if err != nil {
		return "", err
	}
	defer res.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(res.Body, 64<<10))
	if res.StatusCode != http.StatusOK {
		return "", fmt.Errorf("registration refused (HTTP %d) — the token is single-use and expires after 15 minutes", res.StatusCode)
	}
	var out response
	if err := json.Unmarshal(raw, &out); err != nil {
		return "", err
	}
	if !bytes.Equal(bytes.TrimSpace([]byte(out.CAPEM)), bytes.TrimSpace(caPEM)) {
		return "", errors.New("CentralDispatch answered with another CA than the pinned one")
	}
	if err := Verify([]byte(out.CertPEM), caPEM, key); err != nil {
		return "", err
	}
	if err := dir.Save(state.Identity{URL: o.URL, ConsumerID: out.ConsumerID}, key, []byte(out.CertPEM), caPEM); err != nil {
		return "", err
	}
	return out.ConsumerID, nil
}
