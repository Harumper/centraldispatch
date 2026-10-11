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

// cd is a fake CentralDispatch: mTLS required, it pushes a config, answers requests, and drops the first connection.
func cd(t *testing.T, ca *testpki.CA, connections *atomic.Int32) *httptest.Server {
	srv := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if len(r.TLS.PeerCertificates) == 0 {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		conn, err := websocket.Accept(w, r, nil)
		if err != nil {
			return
		}
		n := connections.Add(1)
		ctx := r.Context()
		cfg, _ := json.Marshal(Message{"type": "config", "deployments": []any{}})
		_ = conn.Write(ctx, websocket.MessageText, cfg)
		if n == 1 {
			conn.Close(websocket.StatusGoingAway, "restart")
			return
		}
		for {
			_, raw, err := conn.Read(ctx)
			if err != nil {
				return
			}
			var m Message
			_ = json.Unmarshal(raw, &m)
			if m["id"] != nil {
				res, _ := json.Marshal(Message{"type": "result", "id": m["id"], "ok": m["domain"] == "mine.example.net", "error": "out of perimeter"})
				_ = conn.Write(ctx, websocket.MessageText, res)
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

func TestChannelReconnectsAndCorrelatesRequests(t *testing.T) {
	ca := testpki.NewCA()
	var connections atomic.Int32
	srv := cd(t, ca, &connections)
	key, _ := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	der, _ := x509.MarshalECPrivateKey(key)
	pair, _ := tls.X509KeyPair(ca.Leaf(&key.PublicKey, nil, time.Now().Add(time.Hour), x509.ExtKeyUsageClientAuth), pem.EncodeToMemory(&pem.Block{Type: "EC PRIVATE KEY", Bytes: der}))
	pool := x509.NewCertPool()
	pool.AddCert(ca.Cert)
	configs := make(chan struct{}, 4)
	c := &Client{URL: srv.URL, HTTP: &http.Client{Transport: &http.Transport{TLSClientConfig: &tls.Config{RootCAs: pool, Certificates: []tls.Certificate{pair}}}},
		Hello: Message{"type": "hello"}, OnConfig: func(Message) { configs <- struct{}{} }}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Second)
	defer cancel()
	go c.Run(ctx)
	for i := 0; i < 2; i++ { // one config per connection: the dropped one, then the reconnected one
		select {
		case <-configs:
		case <-ctx.Done():
			t.Fatalf("no config after %d connection(s)", connections.Load())
		}
	}
	time.Sleep(200 * time.Millisecond)
	if _, err := c.Request(ctx, Message{"type": "present", "domain": "mine.example.net"}); err != nil {
		t.Fatalf("own domain refused: %v", err)
	}
	if _, err := c.Request(ctx, Message{"type": "present", "domain": "other.example.net"}); err == nil {
		t.Fatal("a refusal from CentralDispatch must surface as an error")
	}
}
