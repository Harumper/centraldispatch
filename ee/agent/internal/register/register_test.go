// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

package register

import (
	"context"
	"crypto/ecdsa"
	"crypto/tls"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"encoding/pem"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"centraldispatch/cd-agent/internal/state"
	"centraldispatch/cd-agent/internal/testpki"
)

// fakeCD signs the CSR with ca (as CentralDispatch does) and answers with answerCA.
func fakeCD(t *testing.T, ca, answerCA *testpki.CA, sawKey *bool) *httptest.Server {
	srv := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, _ := io.ReadAll(r.Body)
		*sawKey = *sawKey || strings.Contains(string(raw), "PRIVATE KEY")
		var body struct{ Token, Csr string }
		_ = json.Unmarshal(raw, &body)
		if body.Token != "good-token" {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		b, _ := pem.Decode([]byte(body.Csr))
		csr, err := x509.ParseCertificateRequest(b.Bytes)
		if err != nil || csr.CheckSignature() != nil {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		cert := ca.Leaf(csr.PublicKey.(*ecdsa.PublicKey), nil, time.Now().Add(time.Hour), x509.ExtKeyUsageClientAuth)
		_ = json.NewEncoder(w).Encode(map[string]string{"consumerId": "c-1", "certPem": string(cert), "caPem": string(answerCA.PEM)})
	}))
	server, key := ca.Pair([]string{"127.0.0.1"}, time.Now().Add(time.Hour))
	pair, _ := tls.X509KeyPair(server, key)
	srv.TLS = &tls.Config{Certificates: []tls.Certificate{pair}}
	srv.StartTLS()
	t.Cleanup(srv.Close)
	return srv
}

func TestRegisterKeepsTheKeyLocalAndPinsTheCA(t *testing.T) {
	ca := testpki.NewCA()
	sawKey := false
	srv := fakeCD(t, ca, ca, &sawKey)
	dir := state.Dir(t.TempDir())
	id, err := Run(context.Background(), dir, Options{URL: srv.URL, CABase64: base64.StdEncoding.EncodeToString(ca.PEM), Token: "good-token", Hostname: "web-1"})
	if err != nil || id != "c-1" {
		t.Fatalf("register: %v", err)
	}
	if sawKey {
		t.Fatal("a private key was sent to CentralDispatch")
	}
	if info, _ := os.Stat(dir.Path(state.KeyFile)); info.Mode().Perm() != 0o600 {
		t.Fatal("agent key must be 0600")
	}
	if _, err := tls.LoadX509KeyPair(dir.Path(state.CertFile), dir.Path(state.KeyFile)); err != nil {
		t.Fatalf("saved pair unusable: %v", err)
	}
	if got, _ := dir.Load(); got.ConsumerID != "c-1" || got.URL != srv.URL {
		t.Fatalf("identity %+v", got)
	}
}

func TestRegisterRefusals(t *testing.T) {
	ca, other := testpki.NewCA(), testpki.NewCA()
	sawKey := false
	srv := fakeCD(t, ca, ca, &sawKey)
	pin := base64.StdEncoding.EncodeToString(ca.PEM)
	if _, err := Run(context.Background(), state.Dir(t.TempDir()), Options{URL: srv.URL, CABase64: pin, Token: "bad"}); err == nil {
		t.Error("a refused token must fail")
	}
	if _, err := Run(context.Background(), state.Dir(t.TempDir()), Options{URL: srv.URL, CABase64: base64.StdEncoding.EncodeToString(other.PEM), Token: "good-token"}); err == nil {
		t.Error("a server outside the pinned CA must be refused (TLS)")
	}
	swapped := fakeCD(t, ca, other, &sawKey)
	if _, err := Run(context.Background(), state.Dir(t.TempDir()), Options{URL: swapped.URL, CABase64: pin, Token: "good-token"}); err == nil {
		t.Error("an answer carrying another CA must be refused")
	}
}
