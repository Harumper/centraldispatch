// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

// Package reload makes a service pick up a new certificate — by strategy, never through a shell:
// a Docker signal or restart (Engine API over its unix socket), a systemd reload or restart, or an
// argv the operator explicitly allowed on this machine (--allow-command-reload).
// Lot C3: the TARGET is consented locally too — only the containers and units the operator listed
// (--allow-container / --allow-unit; none by default), and never a systemd *.target (reboot.target…).
package reload

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os/exec"
	"regexp"
	"strings"
	"time"
)

// Spec is the strategy CentralDispatch configured for a deployment.
type Spec struct {
	Kind   string   `json:"kind"`
	Target string   `json:"target"`
	Args   []string `json:"args"`
}

// Options are the local limits of this agent.
type Options struct {
	DockerSocket    string
	AllowCommand    bool
	AllowContainers []string // lot C3: the containers CentralDispatch may signal / restart here
	AllowUnits      []string // lot C3: the systemd units it may reload / restart here (never a *.target)
	Timeout         time.Duration
}

var (
	containerRE = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$`)
	unitRE      = regexp.MustCompile(`^[A-Za-z0-9@_.:-]{1,128}$`)
)

// ErrCommandNotAllowed: CentralDispatch asked for an argv this machine did not allow.
var ErrCommandNotAllowed = errors.New("COMMAND reload refused: start the agent with --allow-command-reload to permit it")

// ErrTargetNotAllowed: CentralDispatch named a container / unit this machine did not list.
var ErrTargetNotAllowed = errors.New("reload target not allowed on this machine")

func allowed(list []string, target string) bool {
	for _, t := range list {
		if t == target {
			return true
		}
	}
	return false
}

func docker(ctx context.Context, socket, path string) error {
	client := &http.Client{Transport: &http.Transport{DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, "unix", socket)
	}}}
	req, _ := http.NewRequestWithContext(ctx, http.MethodPost, "http://docker"+path, nil)
	res, err := client.Do(req)
	if err != nil {
		return fmt.Errorf("docker: %w", err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusNoContent && res.StatusCode != http.StatusOK {
		msg, _ := io.ReadAll(io.LimitReader(res.Body, 512))
		return fmt.Errorf("docker: HTTP %d %s", res.StatusCode, msg)
	}
	return nil
}

func run(ctx context.Context, name string, args ...string) error {
	out, err := exec.CommandContext(ctx, name, args...).CombinedOutput()
	if err != nil {
		return fmt.Errorf("%s: %w: %s", name, err, truncate(out))
	}
	return nil
}

func truncate(b []byte) string {
	if len(b) > 300 {
		b = b[:300]
	}
	return string(b)
}

// Do applies the strategy.
func Do(ctx context.Context, s Spec, o Options) error {
	timeout := o.Timeout
	if timeout == 0 {
		timeout = 60 * time.Second
	}
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	switch s.Kind {
	case "", "NONE":
		return nil
	case "DOCKER_SIGNAL", "DOCKER_RESTART":
		if !containerRE.MatchString(s.Target) {
			return fmt.Errorf("invalid container name %q", s.Target)
		}
		if !allowed(o.AllowContainers, s.Target) {
			return fmt.Errorf("%w: container %q (start the agent with --allow-container %s to permit it)", ErrTargetNotAllowed, s.Target, s.Target)
		}
		path := "/containers/" + url.PathEscape(s.Target) + "/kill?signal=HUP"
		if s.Kind == "DOCKER_RESTART" {
			path = "/containers/" + url.PathEscape(s.Target) + "/restart?t=10"
		}
		return docker(ctx, o.DockerSocket, path)
	case "SYSTEMD_RELOAD", "SYSTEMD_RESTART":
		if !unitRE.MatchString(s.Target) {
			return fmt.Errorf("invalid unit %q", s.Target)
		}
		if strings.HasSuffix(s.Target, ".target") {
			return fmt.Errorf("%w: %q is a systemd target (never reloaded by CentralDispatch)", ErrTargetNotAllowed, s.Target)
		}
		if !allowed(o.AllowUnits, s.Target) {
			return fmt.Errorf("%w: unit %q (start the agent with --allow-unit %s to permit it)", ErrTargetNotAllowed, s.Target, s.Target)
		}
		verb := map[string]string{"SYSTEMD_RELOAD": "reload", "SYSTEMD_RESTART": "restart"}[s.Kind]
		return run(ctx, "systemctl", verb, "--", s.Target)
	case "COMMAND":
		if !o.AllowCommand {
			return ErrCommandNotAllowed
		}
		if len(s.Args) == 0 {
			return errors.New("empty argv")
		}
		return run(ctx, s.Args[0], s.Args[1:]...)
	}
	return fmt.Errorf("unknown reload strategy %q", s.Kind)
}
