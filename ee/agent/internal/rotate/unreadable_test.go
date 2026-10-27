// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

package rotate

import (
	"context"
	"crypto/tls"
	"os"
	"sync/atomic"
	"testing"
	"time"

	"centraldispatch/cd-agent/internal/state"
)

// Lot agent-3: an unreadable agent.crt no longer means « never rotate » in silence — the certificate in use
// decides (and the reason is returned for the log); rotating from it works, its fallback included.
func TestUnreadableCertFileDecidesOnTheCertificateInUse(t *testing.T) {
	dir, ca, _ := setup(t) // 10 days left
	pair, _ := tls.LoadX509KeyPair(dir.Path(state.CertFile), dir.Path(state.KeyFile))
	h := NewHolder(&pair)
	if err := os.WriteFile(dir.Path(state.CertFile), []byte("garbage"), 0o644); err != nil {
		t.Fatal(err)
	}
	if Due(dir.Path(state.CertFile), 30*24*time.Hour, time.Now()) {
		t.Fatal("Due alone cannot read the file (the old silent case)")
	}
	due, why := Check(dir.Path(state.CertFile), h, 30*24*time.Hour, time.Now())
	if !due || why == nil {
		t.Fatalf("the certificate in use expires within the window: due=%v, reason=%v", due, why)
	}
	if due, why := Check(dir.Path(state.CertFile), h, 24*time.Hour, time.Now()); due || why == nil {
		t.Fatalf("outside the window: not due, the reason still reported (due=%v, reason=%v)", due, why)
	}
	if due, why := Check(dir.Path(state.CertFile), nil, 30*24*time.Hour, time.Now()); due || why == nil {
		t.Fatal("nothing in use either: not due, with the reason")
	}
	if due, why := Check(dir.Path(state.CertFile)+".absent", h, 30*24*time.Hour, time.Now()); !due || why == nil {
		t.Fatal("a missing file: the certificate in use decides too")
	}

	// rotating from the certificate in use; the new one fails to connect → back to the one in use, rewritten
	var ups atomic.Int64
	if err := Run(context.Background(), dir, h, "web-1", Ops{Sign: sign(ca), Reconnect: func() {}, Ups: ups.Load, Timeout: 300 * time.Millisecond}); err == nil {
		t.Fatal("expected the no-connection fallback")
	}
	back, err := tls.LoadX509KeyPair(dir.Path(state.CertFile), dir.Path(state.KeyFile))
	if err != nil || string(back.Certificate[0]) != string(pair.Certificate[0]) {
		t.Fatalf("the files must hold the certificate in use again (readable now): %v", err)
	}
	if err := Run(context.Background(), dir, h, "web-1", Ops{Sign: sign(ca), Reconnect: func() { ups.Add(1) }, Ups: ups.Load, Timeout: time.Second}); err != nil {
		t.Fatal(err)
	}
	if Due(dir.Path(state.CertFile), 30*24*time.Hour, time.Now()) {
		t.Fatal("rotated: the new certificate is valid a year")
	}
}
