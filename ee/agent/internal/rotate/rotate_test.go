// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

package rotate

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"encoding/pem"
	"errors"
	"os"
	"sync/atomic"
	"testing"
	"time"

	"centraldispatch/cd-agent/internal/state"
	"centraldispatch/cd-agent/internal/testpki"
)

func setup(t *testing.T) (state.Dir, *testpki.CA, []byte) {
	ca := testpki.NewCA()
	dir := state.Dir(t.TempDir())
	key, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	cert := ca.Leaf(&key.PublicKey, nil, time.Now().Add(10*24*time.Hour), x509.ExtKeyUsageClientAuth)
	if err := dir.Save(state.Identity{URL: "https://cd", ConsumerID: "c"}, key, cert, ca.PEM); err != nil {
		t.Fatal(err)
	}
	return dir, ca, cert
}

func sign(ca *testpki.CA) func(context.Context, []byte) ([]byte, error) {
	return func(_ context.Context, csrPEM []byte) ([]byte, error) {
		b, _ := pem.Decode(csrPEM)
		csr, err := x509.ParseCertificateRequest(b.Bytes)
		if err != nil {
			return nil, err
		}
		return ca.Leaf(csr.PublicKey.(*ecdsa.PublicKey), nil, time.Now().Add(365*24*time.Hour), x509.ExtKeyUsageClientAuth), nil
	}
}

func TestRotationSwitchesOnlyOnceTheNewCertificateConnects(t *testing.T) {
	dir, ca, oldCert := setup(t)
	if !Due(dir.Path(state.CertFile), 30*24*time.Hour, time.Now()) {
		t.Fatal("10 days left inside a 30-day window → due")
	}
	pair, _ := tls.LoadX509KeyPair(dir.Path(state.CertFile), dir.Path(state.KeyFile))
	h := NewHolder(&pair)
	var ups atomic.Int64
	err := Run(context.Background(), dir, h, "web-1", Ops{Sign: sign(ca), Reconnect: func() { ups.Add(1) }, Ups: ups.Load, Timeout: time.Second})
	if err != nil {
		t.Fatal(err)
	}
	if b, _ := os.ReadFile(dir.Path(state.CertFile)); string(b) == string(oldCert) {
		t.Fatal("certificate not rotated")
	}
	if Due(dir.Path(state.CertFile), 30*24*time.Hour, time.Now()) {
		t.Fatal("the new certificate is valid a year")
	}
}

func TestNoLockoutWhenTheNewCertificateDoesNotConnect(t *testing.T) {
	dir, ca, oldCert := setup(t)
	pair, _ := tls.LoadX509KeyPair(dir.Path(state.CertFile), dir.Path(state.KeyFile))
	h := NewHolder(&pair)
	var ups atomic.Int64 // never increases: the new certificate is refused
	if err := Run(context.Background(), dir, h, "web-1", Ops{Sign: sign(ca), Reconnect: func() {}, Ups: ups.Load, Timeout: 500 * time.Millisecond}); err == nil {
		t.Fatal("expected a failure")
	}
	if b, _ := os.ReadFile(dir.Path(state.CertFile)); string(b) != string(oldCert) {
		t.Fatal("the previous certificate must be restored (still accepted by CentralDispatch)")
	}
	if c, _ := h.Get(nil); c.Leaf != nil && string(c.Certificate[0]) != string(pair.Certificate[0]) {
		t.Fatal("holder not restored")
	}
}

func TestRevokedAgentCannotRotate(t *testing.T) {
	dir, _, oldCert := setup(t)
	pair, _ := tls.LoadX509KeyPair(dir.Path(state.CertFile), dir.Path(state.KeyFile))
	refused := func(context.Context, []byte) ([]byte, error) { return nil, errors.New("channel offline") }
	if err := Run(context.Background(), dir, NewHolder(&pair), "web-1", Ops{Sign: refused, Reconnect: func() {}, Ups: func() int64 { return 0 }, Timeout: time.Second}); err == nil {
		t.Fatal("expected a refusal")
	}
	if b, _ := os.ReadFile(dir.Path(state.CertFile)); string(b) != string(oldCert) {
		t.Fatal("nothing must change when signing is refused")
	}
}
