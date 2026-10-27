// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

// Package channel keeps the agent's outbound WebSocket to CentralDispatch over mTLS (its client
// certificate, the pinned CA): a JSON ping every 30 s answered by a pong — a channel with no pong for
// 75 s is dropped and redialed (lot agent-3: a half-open connection is not believed alive) —,
// reconnection with exponential backoff and jitter, requests correlated by id. It does not depend on the VPN.
package channel

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"math/big"
	"net/http"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/coder/websocket"
)

// Message is one JSON frame.
type Message map[string]any

// Client is the persistent channel.
type Client struct {
	URL      string // https://host:port — the WebSocket is at /ws
	HTTP     *http.Client
	Hello    Message
	OnConfig func(Message)
	// OnCertificate receives a CENTRAL certificate + key pushed by CentralDispatch (lot 6b).
	OnCertificate func(Message)
	// OnUpdate receives an update order {version} (lot 6b) — applied only if allowed locally.
	OnUpdate func(Message)
	// OnMirror receives a data-plane manifest (étape 5, standby hosts).
	OnMirror func(Message)
	// OnUp runs after each successful (re)connection.
	OnUp func()
	// PingEvery / PongWithin: the heartbeat (0 = 30 s / 75 s).
	PingEvery, PongWithin time.Duration

	mu       sync.Mutex
	conn     *websocket.Conn
	pending  map[string]chan Message
	quick    bool
	lastPong atomic.Int64 // unix nanoseconds of the last pong (or of the connection)
}

// Reconnect drops the current connection; the next one is dialed at once (e.g. with a rotated certificate).
func (c *Client) Reconnect() {
	c.mu.Lock()
	conn := c.conn
	c.quick = true
	c.mu.Unlock()
	if conn != nil {
		conn.Close(websocket.StatusNormalClosure, "reconnecting")
	}
}

// ErrOffline is returned by Request while the channel is down.
var ErrOffline = errors.New("channel offline")

func jitter(d time.Duration) time.Duration {
	n, _ := rand.Int(rand.Reader, big.NewInt(int64(d/2)+1))
	return d/2 + time.Duration(n.Int64())
}

// Run keeps the channel up until ctx ends.
func (c *Client) Run(ctx context.Context) {
	backoff := time.Second
	for ctx.Err() == nil {
		started := time.Now()
		err := c.session(ctx)
		if ctx.Err() != nil {
			return
		}
		if time.Since(started) > time.Minute {
			backoff = time.Second // it had been up: start over
		}
		c.mu.Lock()
		quick := c.quick
		c.quick = false
		c.mu.Unlock()
		wait := jitter(backoff)
		if quick {
			wait, backoff = 100*time.Millisecond, time.Second
		}
		log.Printf("[channel] down (%v) — reconnecting in %s", err, wait.Round(time.Millisecond))
		select {
		case <-ctx.Done():
			return
		case <-time.After(wait):
		}
		if backoff < time.Minute {
			backoff *= 2
		}
	}
}

func (c *Client) session(ctx context.Context) error {
	wsURL := "wss://" + strings.TrimPrefix(strings.TrimRight(c.URL, "/"), "https://") + "/ws"
	dialCtx, cancel := context.WithTimeout(ctx, 20*time.Second)
	conn, _, err := websocket.Dial(dialCtx, wsURL, &websocket.DialOptions{HTTPClient: c.HTTP})
	cancel()
	if err != nil {
		return err
	}
	conn.SetReadLimit(1 << 20)
	c.mu.Lock()
	c.conn, c.pending = conn, map[string]chan Message{}
	c.mu.Unlock()
	defer c.drop(conn)
	c.lastPong.Store(time.Now().UnixNano())
	log.Printf("[channel] up (%s)", wsURL)
	sctx, stop := context.WithCancel(ctx)
	defer stop()
	_ = c.send(sctx, c.Hello)
	go c.heartbeat(sctx, stop)
	if c.OnUp != nil {
		go c.OnUp()
	}
	for {
		_, raw, err := conn.Read(sctx)
		if err != nil {
			return err
		}
		var m Message
		if json.Unmarshal(raw, &m) != nil {
			continue
		}
		c.dispatch(m)
	}
}

func orDefault(d, def time.Duration) time.Duration {
	if d > 0 {
		return d
	}
	return def
}

// heartbeat pings; a failed write, or no pong within PongWithin, ends the session (it is redialed).
func (c *Client) heartbeat(ctx context.Context, stop context.CancelFunc) {
	every, within := orDefault(c.PingEvery, 30*time.Second), orDefault(c.PongWithin, 75*time.Second)
	t := time.NewTicker(every)
	defer t.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			if silent := time.Since(time.Unix(0, c.lastPong.Load())); silent > within {
				log.Printf("[channel] no pong for %s — dropping the connection", silent.Round(time.Second))
				stop()
				return
			}
			if c.send(ctx, Message{"type": "ping"}) != nil {
				stop()
				return
			}
		}
	}
}

func (c *Client) dispatch(m Message) {
	switch m["type"] {
	case "config":
		if c.OnConfig != nil {
			go c.OnConfig(m)
		}
	case "certificate":
		if c.OnCertificate != nil {
			go c.OnCertificate(m)
		}
	case "update":
		if c.OnUpdate != nil {
			go c.OnUpdate(m)
		}
	case "mirror":
		if c.OnMirror != nil {
			go c.OnMirror(m)
		}
	case "pong":
		c.lastPong.Store(time.Now().UnixNano())
	case "result":
		id, _ := m["id"].(string)
		c.mu.Lock()
		ch := c.pending[id]
		delete(c.pending, id)
		c.mu.Unlock()
		if ch != nil {
			ch <- m
		}
	}
}

func (c *Client) drop(conn *websocket.Conn) {
	c.mu.Lock()
	if c.conn == conn {
		c.conn = nil
		for _, ch := range c.pending {
			close(ch)
		}
		c.pending = nil
	}
	c.mu.Unlock()
	conn.CloseNow()
}

func (c *Client) send(ctx context.Context, m Message) error {
	c.mu.Lock()
	conn := c.conn
	c.mu.Unlock()
	if conn == nil {
		return ErrOffline
	}
	raw, _ := json.Marshal(m)
	wctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	return conn.Write(wctx, websocket.MessageText, raw)
}

// Request sends m with a fresh id and waits for CentralDispatch's result (returned with its data).
func (c *Client) Request(ctx context.Context, m Message) (Message, error) {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	id := hex.EncodeToString(b)
	ch := make(chan Message, 1)
	c.mu.Lock()
	if c.pending == nil {
		c.mu.Unlock()
		return nil, ErrOffline
	}
	c.pending[id] = ch
	c.mu.Unlock()
	m["id"] = id
	if err := c.send(ctx, m); err != nil {
		return nil, err
	}
	select {
	case <-ctx.Done():
		return nil, ctx.Err()
	case res, ok := <-ch:
		if !ok {
			return nil, ErrOffline
		}
		if res["ok"] == true {
			return res, nil
		}
		return res, fmt.Errorf("refused by CentralDispatch: %v", res["error"])
	}
}
