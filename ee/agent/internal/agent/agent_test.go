// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

package agent

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"centraldispatch/cd-agent/internal/testpki"
)

func TestDue(t *testing.T) {
	ca := testpki.NewCA()
	dir := t.TempDir()
	d := Deployment{ID: "d1", Names: []string{"app.example.net"}, CertPath: filepath.Join(dir, "tls.crt")}
	now := time.Now()
	if !Due(d, 30*24*time.Hour, now) {
		t.Error("missing certificate → due")
	}
	write := func(names []string, notAfter time.Time) {
		c, _ := ca.Pair(names, notAfter)
		_ = os.WriteFile(d.CertPath, c, 0o644)
	}
	write(d.Names, now.Add(80*24*time.Hour))
	if Due(d, 30*24*time.Hour, now) {
		t.Error("80 days left, 30-day window (+ ≤12 h jitter) → not due")
	}
	write(d.Names, now.Add(29*24*time.Hour))
	if !Due(d, 30*24*time.Hour, now) {
		t.Error("inside the window → due")
	}
	write([]string{"old.example.net"}, now.Add(80*24*time.Hour))
	if !Due(d, 30*24*time.Hour, now) {
		t.Error("names changed in CentralDispatch → due")
	}
}

func TestJitterIsStablePerDeploymentAndBounded(t *testing.T) {
	if spread("a", 12*time.Hour) != spread("a", 12*time.Hour) || spread("a", 12*time.Hour) >= 12*time.Hour {
		t.Fatal("jitter must be deterministic and < max")
	}
}
