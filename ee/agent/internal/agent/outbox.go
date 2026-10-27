// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

package agent

import (
	"context"
	"log"
	"sync"

	"centraldispatch/cd-agent/internal/channel"
)

// outbox (lot agent-3): the status / report requests that never reached CentralDispatch — the channel was
// down, or cut while the answer was awaited — kept, the LATEST per key, and re-sent at the next connection.
// An answer, even a refusal, is a delivery: never re-sent. Both are idempotent on CentralDispatch's side (a
// status overwrites its deployment's row, a report upserts the certificate by names + owner): a request that
// did arrive but whose answer was lost is harmless to send twice.
type outbox struct {
	mu    sync.Mutex
	seq   uint64
	order []string
	items map[string]outItem
}

type outItem struct {
	seq uint64
	msg channel.Message
}

// keep stores m under key (replacing an older one, in place); it returns its sequence number.
func (o *outbox) keep(key string, m channel.Message) {
	o.mu.Lock()
	defer o.mu.Unlock()
	if o.items == nil {
		o.items = map[string]outItem{}
	}
	o.seq++
	if _, ok := o.items[key]; !ok {
		o.order = append(o.order, key)
	}
	o.items[key] = outItem{seq: o.seq, msg: m}
}

// delivered drops key — unless a NEWER message was kept for it meanwhile (seq > upTo).
func (o *outbox) delivered(key string, upTo uint64) {
	o.mu.Lock()
	defer o.mu.Unlock()
	if it, ok := o.items[key]; ok && it.seq <= upTo {
		delete(o.items, key)
		for i, k := range o.order {
			if k == key {
				o.order = append(o.order[:i], o.order[i+1:]...)
				break
			}
		}
	}
}

func (o *outbox) current() uint64 { o.mu.Lock(); defer o.mu.Unlock(); return o.seq }

// snapshot: the kept messages, in the order they were first kept.
func (o *outbox) snapshot() []struct {
	key  string
	item outItem
} {
	o.mu.Lock()
	defer o.mu.Unlock()
	out := make([]struct {
		key  string
		item outItem
	}, 0, len(o.order))
	for _, k := range o.order {
		out = append(out, struct {
			key  string
			item outItem
		}{k, o.items[k]})
	}
	return out
}

// Pending reports how many requests wait for the channel.
func (a *Agent) Pending() int { a.out.mu.Lock(); defer a.out.mu.Unlock(); return len(a.out.items) }

func (a *Agent) request(ctx context.Context, m channel.Message) (channel.Message, error) {
	if a.send != nil {
		return a.send(ctx, m)
	}
	return a.Channel.Request(ctx, m)
}

// deliver sends a status / report request; if it does not reach CentralDispatch it is kept for the next
// connection (an answer — ok or refused — means it arrived).
func (a *Agent) deliver(ctx context.Context, key string, m channel.Message) {
	seq := a.out.current()
	res, err := a.request(ctx, cloneMsg(m))
	if err == nil || res != nil {
		a.out.delivered(key, seq) // this one (or an older) arrived: what was waiting for key is superseded
		return
	}
	a.out.keep(key, m)
	log.Printf("[agent] %s not delivered (%v) — re-sent at the next connection", key, err)
}

// flush re-sends what is waiting (onUp); it stops at the first one the channel cannot carry.
func (a *Agent) flush(ctx context.Context) {
	for _, e := range a.out.snapshot() {
		res, err := a.request(ctx, cloneMsg(e.item.msg))
		if err != nil && res == nil {
			return // down again: the rest waits for the next connection
		}
		a.out.delivered(e.key, e.item.seq)
		log.Printf("[agent] %s delivered after reconnection", e.key)
	}
}

// cloneMsg: Request writes its id into the message — every send gets its own.
func cloneMsg(m channel.Message) channel.Message {
	c := make(channel.Message, len(m))
	for k, v := range m {
		c[k] = v
	}
	return c
}
