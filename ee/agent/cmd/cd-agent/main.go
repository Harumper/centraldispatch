// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

// cd-agent — CentralDispatch's backend certificate agent. Mono-purpose: it registers once, keeps an
// outbound mTLS channel to CentralDispatch, obtains or receives the certificates of the services
// this backend serves, installs them atomically and reloads the services. Nothing else.
//
//	cd-agent register --url https://cd:4245 --ca <base64> --token <one-time>
//	cd-agent run --install-root /etc/nginx/certs [--allow-container nginx] [--allow-unit nginx.service] [--docker-socket …] [--allow-command-reload] [--allow-remote-update]
//	cd-agent update --version X.Y.Z    (local, by the operator: verify + swap, then restart the service)
//	cd-agent version | selftest
package main

import (
	"context"
	"crypto/tls"
	"flag"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"runtime"
	"strings"
	"syscall"
	"time"

	"centraldispatch/cd-agent/internal/agent"
	"centraldispatch/cd-agent/internal/channel"
	"centraldispatch/cd-agent/internal/mirror"
	"centraldispatch/cd-agent/internal/register"
	"centraldispatch/cd-agent/internal/reload"
	"centraldispatch/cd-agent/internal/rotate"
	"centraldispatch/cd-agent/internal/state"
	"centraldispatch/cd-agent/internal/update"
)

var (
	version    = "0.0.0-dev" // set at build time (-ldflags "-X main.version=…")
	releaseKey = ""          // base64 Ed25519 public key of the RELEASE signing key, pinned at build time
)

func platform() string { return runtime.GOOS + "-" + runtime.GOARCH }

func main() {
	if len(os.Args) < 2 {
		usage()
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	var err error
	switch os.Args[1] {
	case "register":
		err = cmdRegister(ctx, os.Args[2:])
	case "run":
		err = cmdRun(ctx, os.Args[2:])
	case "update":
		err = cmdUpdate(ctx, os.Args[2:])
	case "version", "selftest":
		fmt.Println(version)
	default:
		usage()
	}
	if err != nil {
		log.Fatalf("cd-agent: %v", err)
	}
}

func usage() {
	fmt.Fprintln(os.Stderr, "usage: cd-agent register --url URL --ca BASE64 --token TOKEN | run --install-root DIR[,DIR…] | update --version X.Y.Z | version")
	os.Exit(2)
}

func cmdRegister(ctx context.Context, args []string) error {
	fs := flag.NewFlagSet("register", flag.ExitOnError)
	dir := fs.String("state", "/var/lib/cd-agent", "state directory")
	url := fs.String("url", "", "agent endpoint of CentralDispatch (https://host:port)")
	ca := fs.String("ca", "", "pinned CA (base64 PEM, from the registration command)")
	token := fs.String("token", "", "one-time registration token")
	_ = fs.Parse(args)
	if *url == "" || *ca == "" || *token == "" {
		return fmt.Errorf("--url, --ca and --token are required")
	}
	host, _ := os.Hostname()
	id, err := register.Run(ctx, state.Dir(*dir), register.Options{URL: *url, CABase64: *ca, Token: *token, Hostname: host})
	if err != nil {
		return err
	}
	fmt.Printf("registered as %s — start it with `cd-agent run --install-root <dir>` (a backend) or `cd-agent run --mirror-root <dir>` (a Master standby host)\n", id)
	return nil
}

// identity loads the state and builds the channel's mTLS client around a swappable certificate.
func identity(dir state.Dir) (state.Identity, *rotate.Holder, *http.Client, error) {
	id, err := dir.Load()
	if err != nil {
		return id, nil, nil, err
	}
	caPEM, err := os.ReadFile(dir.Path(state.CAFile))
	if err != nil {
		return id, nil, nil, err
	}
	cert, err := tls.LoadX509KeyPair(dir.Path(state.CertFile), dir.Path(state.KeyFile))
	if err != nil {
		return id, nil, nil, err
	}
	holder := rotate.NewHolder(&cert)
	client, err := register.PinnedClientWith(caPEM, holder.Get)
	return id, holder, client, err
}

func cmdRun(ctx context.Context, args []string) error {
	fs := flag.NewFlagSet("run", flag.ExitOnError)
	dir := fs.String("state", "/var/lib/cd-agent", "state directory")
	roots := fs.String("install-root", "", "comma-separated directories certificates may be installed under (required)")
	dockerSocket := fs.String("docker-socket", "/var/run/docker.sock", "Docker Engine socket (DOCKER_* reload strategies)")
	allowCommand := fs.Bool("allow-command-reload", false, "allow CentralDispatch's COMMAND reload strategy (an argv run on this machine)")
	allowContainers := fs.String("allow-container", "", "comma-separated containers CentralDispatch may signal or restart (none by default)")
	allowUnits := fs.String("allow-unit", "", "comma-separated systemd units CentralDispatch may reload or restart (none by default; never a *.target)")
	allowUpdate := fs.Bool("allow-remote-update", false, "let CentralDispatch order updates of this agent (signed releases only)")
	resolver := fs.String("dns-resolver", "", "host:port used to check DNS-01 propagation (default: system resolver)")
	propagation := fs.Duration("propagation-timeout", 2*time.Minute, "how long to wait for the TXT record")
	interval := fs.Duration("check-interval", time.Hour, "how often certificates are checked")
	renewBefore := fs.Duration("renew-before", 30*24*time.Hour, "renew when a certificate expires within this window (isolated custody)")
	rotateBefore := fs.Duration("rotate-before", 30*24*time.Hour, "rotate the agent's own client certificate within this window")
	mirrorRoot := fs.String("mirror-root", "", "standby host: mirror the Master's data plane under this directory (étape 5)")
	mirrorOwner := fs.String("mirror-owner", "2000:2000", "uid:gid of the mirrored files (the standby Traefik replicas' user)")
	_ = fs.Parse(args)
	if strings.TrimSpace(*roots) == "" && *mirrorRoot == "" {
		return fmt.Errorf("--install-root (certificates) or --mirror-root (standby host) is required: CentralDispatch can only write under them")
	}
	var uid, gid int
	if _, err := fmt.Sscanf(*mirrorOwner, "%d:%d", &uid, &gid); err != nil {
		return fmt.Errorf("--mirror-owner: uid:gid expected")
	}
	d := state.Dir(*dir)
	exe, err := update.Executable()
	if err != nil {
		return err
	}
	pending, rollback, err := update.Startup(d, exe, version)
	if err != nil {
		return err
	}
	if rollback {
		return update.Exec(exe)
	}
	id, holder, client, err := identity(d)
	if err != nil {
		return err
	}
	pub, _ := update.ParseKey(releaseKey) // nil = updates disabled
	host, _ := os.Hostname()
	ch := &channel.Client{URL: id.URL, HTTP: client, Hello: channel.Message{"type": "hello", "version": version, "host": host, "platform": platform()}}
	a := agent.New(agent.Options{
		Dir: d, Roots: strings.Split(*roots, ","), Reload: reload.Options{DockerSocket: *dockerSocket, AllowCommand: *allowCommand, AllowContainers: list(*allowContainers), AllowUnits: list(*allowUnits)},
		Resolver: *resolver, PropagationTimeout: *propagation, CheckInterval: *interval, RenewBefore: *renewBefore,
		RotateBefore: *rotateBefore, AllowRemoteUpdate: *allowUpdate, Version: version, Platform: platform(), Hostname: host,
		ReleaseKey: pub, HTTP: client, Holder: holder, Exe: exe, Pending: pending,
		Mirror: mirror.Options{Root: *mirrorRoot, UID: uid, GID: gid},
	}, ch)
	if pending != nil {
		log.Printf("[update] running %s, to be confirmed by the channel (attempt %d/%d)", pending.To, pending.Attempts, update.MaxAttempts)
		update.Watchdog(d, exe, pending, 2*time.Minute, a.Confirmed)
	}
	log.Printf("cd-agent %s (%s) — consumer %s, endpoint %s, remote updates %s", version, platform(), id.ConsumerID, id.URL, map[bool]string{true: "allowed", false: "refused"}[*allowUpdate])
	go ch.Run(ctx)
	a.Run(ctx)
	return nil
}

// cmdUpdate: the operator updates THIS machine (always allowed locally); the service restarts on it.
func cmdUpdate(ctx context.Context, args []string) error {
	fs := flag.NewFlagSet("update", flag.ExitOnError)
	dir := fs.String("state", "/var/lib/cd-agent", "state directory")
	target := fs.String("version", "", "the precise signed version to install")
	_ = fs.Parse(args)
	pub, err := update.ParseKey(releaseKey)
	if err != nil {
		return err
	}
	d := state.Dir(*dir)
	id, _, client, err := identity(d)
	if err != nil {
		return err
	}
	manifest, sig, bin, err := update.Download(ctx, client, id.URL, *target, platform())
	if err != nil {
		return err
	}
	m, err := update.Verify(pub, manifest, sig, bin, platform(), version, update.Floor(d, version))
	if err != nil {
		return err
	}
	exe, err := update.Executable()
	if err != nil {
		return err
	}
	if err := update.Swap(ctx, d, exe, m, bin, version); err != nil {
		return err
	}
	fmt.Printf("%s verified and installed — restart the cd-agent service to run it (it rolls back if it cannot reach CentralDispatch)\n", m.Version)
	return nil
}

// list splits a comma-separated flag value, dropping blanks.
func list(v string) []string {
	var out []string
	for _, x := range strings.Split(v, ",") {
		if x = strings.TrimSpace(x); x != "" {
			out = append(out, x)
		}
	}
	return out
}
