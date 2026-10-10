// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

// Package acmeiso obtains a certificate in ISOLATED custody: the account key and the certificate
// key are generated HERE; the DNS-01 TXT records are written by CentralDispatch's broker (lot 4)
// on the agent's behalf, through the channel, within the agent's perimeter. Only the public chain
// ever goes back to CentralDispatch.
package acmeiso

import (
	"context"
	"crypto"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"encoding/pem"
	"errors"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"strings"
	"time"

	"golang.org/x/crypto/acme"

	"centraldispatch/cd-agent/internal/state"
)

// Broker is the part of the channel the ACME flow needs.
type Broker interface {
	Present(ctx context.Context, domain, keyAuth string) error
	Cleanup(ctx context.Context, domain, keyAuth string) error
}

// Config comes from CentralDispatch (its socle's ACME directory) and from local flags.
type Config struct {
	Directory          string
	Email              string
	CAPEM              string // private ACME CA (test bench), appended to the system roots
	Resolver           string // host:port for the propagation check; empty = system resolver
	PropagationTimeout time.Duration
}

func httpClient(caPEM string) *http.Client {
	pool, err := x509.SystemCertPool()
	if err != nil || pool == nil {
		pool = x509.NewCertPool()
	}
	if caPEM != "" {
		pool.AppendCertsFromPEM([]byte(caPEM))
	}
	return &http.Client{Timeout: 60 * time.Second, Transport: &http.Transport{TLSClientConfig: &tls.Config{RootCAs: pool, MinVersion: tls.VersionTLS12}}}
}

func accountKey(dir state.Dir) (crypto.Signer, error) {
	path := dir.Path(state.AccountFile)
	if raw, err := os.ReadFile(path); err == nil {
		if b, _ := pem.Decode(raw); b != nil {
			return x509.ParseECPrivateKey(b.Bytes)
		}
	}
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return nil, err
	}
	der, _ := x509.MarshalECPrivateKey(key)
	return key, state.WriteFile(path, pem.EncodeToMemory(&pem.Block{Type: "EC PRIVATE KEY", Bytes: der}), 0o600)
}

func client(ctx context.Context, dir state.Dir, c Config) (*acme.Client, error) {
	key, err := accountKey(dir)
	if err != nil {
		return nil, err
	}
	cl := &acme.Client{Key: key, DirectoryURL: c.Directory, HTTPClient: httpClient(c.CAPEM), UserAgent: "cd-agent"}
	acct := &acme.Account{}
	if c.Email != "" {
		acct.Contact = []string{"mailto:" + c.Email}
	}
	if _, err := cl.Register(ctx, acct, acme.AcceptTOS); err != nil && !errors.Is(err, acme.ErrAccountAlreadyExists) {
		return nil, fmt.Errorf("ACME account: %w", err)
	}
	return cl, nil
}

// waitTXT polls until value is published at _acme-challenge.<domain>.
func waitTXT(ctx context.Context, c Config, domain, value string) error {
	r := net.DefaultResolver
	if c.Resolver != "" {
		r = &net.Resolver{PreferGo: true, Dial: func(ctx context.Context, network, _ string) (net.Conn, error) {
			return (&net.Dialer{Timeout: 5 * time.Second}).DialContext(ctx, network, c.Resolver)
		}}
	}
	deadline := time.Now().Add(c.PropagationTimeout)
	for time.Now().Before(deadline) {
		txts, _ := r.LookupTXT(ctx, "_acme-challenge."+domain)
		for _, t := range txts {
			if t == value {
				return nil
			}
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(2 * time.Second):
		}
	}
	return fmt.Errorf("TXT for %s not visible after %s", domain, c.PropagationTimeout)
}

func solve(ctx context.Context, cl *acme.Client, b Broker, c Config, authzURL string) error {
	z, err := cl.GetAuthorization(ctx, authzURL)
	if err != nil || z.Status == acme.StatusValid {
		return err
	}
	var chal *acme.Challenge
	for _, ch := range z.Challenges {
		if ch.Type == "dns-01" {
			chal = ch
		}
	}
	if chal == nil {
		return fmt.Errorf("%s: no dns-01 challenge offered", z.Identifier.Value)
	}
	thumb, err := acme.JWKThumbprint(cl.Key.Public())
	if err != nil {
		return err
	}
	keyAuth := chal.Token + "." + thumb
	value, _ := cl.DNS01ChallengeRecord(chal.Token)
	domain := z.Identifier.Value
	if err := b.Present(ctx, domain, keyAuth); err != nil {
		return err
	}
	defer func() { _ = b.Cleanup(context.Background(), domain, keyAuth) }()
	if err := waitTXT(ctx, c, domain, value); err != nil {
		return err
	}
	if _, err := cl.Accept(ctx, chal); err != nil {
		return err
	}
	_, err = cl.WaitAuthorization(ctx, z.URI)
	return err
}

// Obtain returns the chain and the key (PEM) for names; the key never leaves this process but to the install.
func Obtain(ctx context.Context, dir state.Dir, b Broker, c Config, names []string) (certPEM, keyPEM []byte, err error) {
	cl, err := client(ctx, dir, c)
	if err != nil {
		return nil, nil, err
	}
	order, err := cl.AuthorizeOrder(ctx, acme.DomainIDs(names...))
	if err != nil {
		return nil, nil, err
	}
	for _, u := range order.AuthzURLs {
		if err := solve(ctx, cl, b, c, u); err != nil {
			return nil, nil, err
		}
	}
	if order, err = cl.WaitOrder(ctx, order.URI); err != nil {
		return nil, nil, err
	}
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return nil, nil, err
	}
	csr, err := x509.CreateCertificateRequest(rand.Reader, &x509.CertificateRequest{DNSNames: names}, key)
	if err != nil {
		return nil, nil, err
	}
	ders, _, err := cl.CreateOrderCert(ctx, order.FinalizeURL, csr, true)
	if err != nil {
		// RFC 8555 does not require a Location header on the finalize answer (Pebble sends none): the
		// library then loses the order. Read it back by its known URL and download from the FINALIZED order.
		final, werr := cl.WaitOrder(ctx, order.URI)
		if werr != nil || final.CertURL == "" {
			return nil, nil, err
		}
		if ders, err = cl.FetchCert(ctx, final.CertURL, true); err != nil {
			return nil, nil, err
		}
	}
	var chain strings.Builder
	for _, d := range ders {
		chain.Write(pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: d}))
	}
	kder, _ := x509.MarshalECPrivateKey(key)
	log.Printf("[acme] issued %s (%d certificate(s) in the chain)", strings.Join(names, ","), len(ders))
	return []byte(chain.String()), pem.EncodeToMemory(&pem.Block{Type: "EC PRIVATE KEY", Bytes: kder}), nil
}
