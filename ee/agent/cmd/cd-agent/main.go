// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

// cd-agent — CentralDispatch's backend certificate agent. Mono-purpose: it registers once, keeps an
// outbound mTLS channel to CentralDispatch, obtains or receives the certificates of the services
// this backend serves, installs them atomically and reloads the services. Nothing else.
//
//	cd-agent register --url https://cd:4245 --ca <base64> --token <one-time>
//	cd-agent run --install-root /etc/nginx/certs [--docker-socket …] [--allow-command-reload]
//	cd-agent version
package main

import (
	"context"
	"crypto/tls"
	"flag"
	"fmt"
	"log"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"centraldispatch/cd-agent/internal/agent"
	"centraldispatch/cd-agent/internal/channel"
	"centraldispatch/cd-agent/internal/register"
	"centraldispatch/cd-agent/internal/reload"
	"centraldispatch/cd-agent/internal/state"
)

var version = "dev" // set at build time (-ldflags "-X main.version=…")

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
	case "version":
		fmt.Println(version)
	default:
		usage()
	}
	if err != nil {
		log.Fatalf("cd-agent: %v", err)
	}
}

func usage() {
	fmt.Fprintln(os.Stderr, "usage: cd-agent register --url URL --ca BASE64 --token TOKEN | run --install-root DIR[,DIR…] | version")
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
	fmt.Printf("registered as %s — start it with `cd-agent run --install-root <dir>`\n", id)
	return nil
}

func cmdRun(ctx context.Context, args []string) error {
	fs := flag.NewFlagSet("run", flag.ExitOnError)
	dir := fs.String("state", "/var/lib/cd-agent", "state directory")
	roots := fs.String("install-root", "", "comma-separated directories certificates may be installed under (required)")
	dockerSocket := fs.String("docker-socket", "/var/run/docker.sock", "Docker Engine socket (DOCKER_* reload strategies)")
	allowCommand := fs.Bool("allow-command-reload", false, "allow CentralDispatch's COMMAND reload strategy (an argv run on this machine)")
	resolver := fs.String("dns-resolver", "", "host:port used to check DNS-01 propagation (default: system resolver)")
	propagation := fs.Duration("propagation-timeout", 2*time.Minute, "how long to wait for the TXT record")
	interval := fs.Duration("check-interval", time.Hour, "how often certificates are checked")
	renewBefore := fs.Duration("renew-before", 30*24*time.Hour, "renew when the certificate expires within this window")
	_ = fs.Parse(args)
	if strings.TrimSpace(*roots) == "" {
		return fmt.Errorf("--install-root is required: CentralDispatch can only install certificates under it")
	}
	d := state.Dir(*dir)
	id, err := d.Load()
	if err != nil {
		return err
	}
	caPEM, err := os.ReadFile(d.Path(state.CAFile))
	if err != nil {
		return err
	}
	cert, err := tls.LoadX509KeyPair(d.Path(state.CertFile), d.Path(state.KeyFile))
	if err != nil {
		return err
	}
	client, err := register.PinnedClient(caPEM, &cert)
	if err != nil {
		return err
	}
	host, _ := os.Hostname()
	ch := &channel.Client{URL: id.URL, HTTP: client, Hello: channel.Message{"type": "hello", "version": version, "host": host}}
	a := agent.New(agent.Options{
		Dir: d, Roots: strings.Split(*roots, ","), Reload: reload.Options{DockerSocket: *dockerSocket, AllowCommand: *allowCommand},
		Resolver: *resolver, PropagationTimeout: *propagation, CheckInterval: *interval, RenewBefore: *renewBefore,
	}, ch)
	log.Printf("cd-agent %s — consumer %s, endpoint %s", version, id.ConsumerID, id.URL)
	go ch.Run(ctx)
	a.Run(ctx)
	return nil
}
