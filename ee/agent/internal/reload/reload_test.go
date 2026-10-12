// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

package reload

import (
	"context"
	"errors"
	"net"
	"net/http"
	"path/filepath"
	"testing"
)

func fakeDocker(t *testing.T, status int) (string, *[]string) {
	sock := filepath.Join(t.TempDir(), "docker.sock")
	ln, err := net.Listen("unix", sock)
	if err != nil {
		t.Fatal(err)
	}
	var seen []string
	srv := &http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seen = append(seen, r.Method+" "+r.URL.RequestURI())
		w.WriteHeader(status)
	})}
	go srv.Serve(ln)
	t.Cleanup(func() { srv.Close() })
	return sock, &seen
}

func TestDockerStrategies(t *testing.T) {
	sock, seen := fakeDocker(t, http.StatusNoContent)
	o := Options{DockerSocket: sock, AllowContainers: []string{"nginx"}}
	if err := Do(context.Background(), Spec{Kind: "DOCKER_SIGNAL", Target: "nginx"}, o); err != nil {
		t.Fatal(err)
	}
	if err := Do(context.Background(), Spec{Kind: "DOCKER_RESTART", Target: "nginx"}, o); err != nil {
		t.Fatal(err)
	}
	want := []string{"POST /containers/nginx/kill?signal=HUP", "POST /containers/nginx/restart?t=10"}
	if len(*seen) != 2 || (*seen)[0] != want[0] || (*seen)[1] != want[1] {
		t.Fatalf("calls %v", *seen)
	}
}

func TestDockerErrorIsReported(t *testing.T) {
	sock, _ := fakeDocker(t, http.StatusNotFound)
	if err := Do(context.Background(), Spec{Kind: "DOCKER_SIGNAL", Target: "gone"}, Options{DockerSocket: sock, AllowContainers: []string{"gone"}}); err == nil {
		t.Fatal("a missing container must fail the reload (→ rollback)")
	}
}

func TestNoShellNoInjection(t *testing.T) {
	for _, s := range []Spec{{Kind: "DOCKER_SIGNAL", Target: "x; rm -rf /"}, {Kind: "SYSTEMD_RELOAD", Target: "nginx && reboot"}, {Kind: "WHATEVER"}} {
		if err := Do(context.Background(), s, Options{}); err == nil {
			t.Errorf("%+v accepted", s)
		}
	}
}

func TestCommandNeedsLocalOptIn(t *testing.T) {
	s := Spec{Kind: "COMMAND", Args: []string{"/bin/true"}}
	if err := Do(context.Background(), s, Options{}); !errors.Is(err, ErrCommandNotAllowed) {
		t.Fatalf("want ErrCommandNotAllowed, got %v", err)
	}
	if err := Do(context.Background(), s, Options{AllowCommand: true}); err != nil {
		t.Fatal(err)
	}
	if err := Do(context.Background(), Spec{Kind: "COMMAND", Args: []string{"/bin/false"}}, Options{AllowCommand: true}); err == nil {
		t.Fatal("a failing command must fail the reload")
	}
}

// Lot C3: the target is consented locally — an unlisted container or unit is refused before any call,
// and a systemd *.target never, even listed.
func TestTargetsNeedLocalConsent(t *testing.T) {
	sock, seen := fakeDocker(t, http.StatusNoContent)
	o := Options{DockerSocket: sock, AllowContainers: []string{"nginx"}, AllowUnits: []string{"nginx.service", "reboot.target"}}
	for _, s := range []Spec{{Kind: "DOCKER_RESTART", Target: "postgres"}, {Kind: "DOCKER_SIGNAL", Target: "traefik"}, {Kind: "SYSTEMD_RESTART", Target: "sshd.service"}, {Kind: "SYSTEMD_RESTART", Target: "reboot.target"}, {Kind: "SYSTEMD_RELOAD", Target: "multi-user.target"}} {
		if err := Do(context.Background(), s, o); !errors.Is(err, ErrTargetNotAllowed) {
			t.Errorf("%+v: want ErrTargetNotAllowed, got %v", s, err)
		}
	}
	if len(*seen) != 0 {
		t.Fatalf("no Docker call may happen for a refused target: %v", *seen)
	}
	if err := Do(context.Background(), Spec{Kind: "DOCKER_SIGNAL", Target: "nginx"}, Options{DockerSocket: sock}); !errors.Is(err, ErrTargetNotAllowed) {
		t.Fatal("no list = nothing allowed")
	}
}
