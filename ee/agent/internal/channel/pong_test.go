// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

package channel

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"encoding/pem"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/coder/websocket"

	"centraldispatch/cd-agent/internal/testpki"
)

// silentOrNot is a fake CentralDispatch that reads the agent's frames and answers its pings — or not.
func silentOrNot(t *testing.T, ca *testpki.CA, pong bool, connections *atomic.Int32) *httptest.Server {
	srv := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		conn, err := websocket.Accept(w, r, nil)
		if err != nil {
			return
		}
		connections.Add(1)
		for {
			_, raw, err := conn.Read(r.Context())
			if err != nil {
				return
			}
			var m Message
			_ = json.Unmarshal(raw, &m)
			if pong && m["type"] == "ping" {
				out, _ := json.Marshal(Message{"type": "pong"})
				_ = conn.Write(r.Context(), websocket.MessageText, out)
			}
		}
	}))
	server, key := ca.Pair([]string{"127.0.0.1"}, time.Now().Add(time.Hour))
	pair, _ := tls.X509KeyPair(server, key)
	pool := x509.NewCertPool()
	pool.AddCert(ca.Cert)
	srv.TLS = &tls.Config{Certificates: []tls.Certificate{pair}, ClientCAs: pool, ClientAuth: tls.RequireAndVerifyClientCert}
	srv.StartTLS()
	t.Cleanup(srv.Close)
	return srv
}

func heartbeatClient(ca *testpki.CA, url string) *Client {
	key, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	der, _ := x509.MarshalECPrivateKey(key)
	pair, _ := tls.X509KeyPair(ca.Leaf(&key.PublicKey, nil, time.Now().Add(time.Hour), x509.ExtKeyUsageClientAuth), pem.EncodeToMemory(&pem.Block{Type: "EC PRIVATE KEY", Bytes: der}))
	pool := x509.NewCertPool()
	pool.AddCert(ca.Cert)
	return &Client{URL: url, HTTP: &http.Client{Transport: &http.Transport{TLSClientConfig: &tls.Config{RootCAs: pool, Certificates: []tls.Certificate{pair}}}},
		Hello: Message{"type": "hello"}, PingEvery: 50 * time.Millisecond, PongWithin: 250 * time.Millisecond}
}

// Lot agent-3: a channel whose pings get no pong is not believed alive — it is dropped and redialed; a channel
// that answers stays up.
func TestNoPongDropsTheChannel(t *testing.T) {
	for _, tc := range []struct {
		name string
		pong bool
		run  time.Duration
	}{{"silent", false, 3 * time.Second}, {"answering", true, 1500 * time.Millisecond}} { // silent: drop at ~0.3 s + a 0.5-1 s jittered redial
		t.Run(tc.name, func(t *testing.T) {
			ca := testpki.NewCA()
			var connections atomic.Int32
			srv := silentOrNot(t, ca, tc.pong, &connections)
			ctx, cancel := context.WithTimeout(context.Background(), tc.run)
			defer cancel()
			heartbeatClient(ca, srv.URL).Run(ctx)
			n := connections.Load()
			if !tc.pong && n < 2 {
				t.Fatalf("no pong: the channel must be dropped and redialed (connections = %d)", n)
			}
			if tc.pong && n != 1 {
				t.Fatalf("pongs answered: one connection kept (connections = %d)", n)
			}
		})
	}
}
