// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

// cd-agent-release — the OFFLINE release step of cd-agent. The release key is not CentralDispatch's
// agent CA nor its ENCRYPTION_KEY: it is generated and kept off-line by the maintainer; its public
// half is pinned in the agent build (-ldflags "-X main.releaseKey=<pub>") and given to CentralDispatch
// (AGENT_RELEASE_PUBKEY) so it only serves releases that verify.
//
//	cd-agent-release keygen -out DIR                 → DIR/release.key (0600), DIR/release.pub
//	cd-agent-release sign -key release.key -binary cd-agent -version X.Y.Z -platform linux-amd64 \
//	    [-min-version X.Y.Z] -out RELEASES_DIR       → RELEASES_DIR/X.Y.Z/linux-amd64/{cd-agent,manifest.json,manifest.sig}
package main

import (
	"crypto/ed25519"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"strings"

	"centraldispatch/cd-agent/internal/state"
	"centraldispatch/cd-agent/internal/update"
)

func main() {
	if len(os.Args) < 2 {
		fmt.Fprintln(os.Stderr, "usage: cd-agent-release keygen -out DIR | sign -key FILE -binary FILE -version X.Y.Z -platform OS-ARCH [-min-version X.Y.Z] -out DIR")
		os.Exit(2)
	}
	var err error
	switch os.Args[1] {
	case "keygen":
		err = keygen(os.Args[2:])
	case "sign":
		err = sign(os.Args[2:])
	default:
		err = errors.New("unknown command")
	}
	if err != nil {
		log.Fatalf("cd-agent-release: %v", err)
	}
}

func keygen(args []string) error {
	fs := flag.NewFlagSet("keygen", flag.ExitOnError)
	out := fs.String("out", ".", "output directory")
	_ = fs.Parse(args)
	pub, priv, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(*out, 0o700); err != nil {
		return err
	}
	if err := state.WriteFile(filepath.Join(*out, "release.key"), []byte(base64.StdEncoding.EncodeToString(priv.Seed())+"\n"), 0o600); err != nil {
		return err
	}
	p := base64.StdEncoding.EncodeToString(pub)
	if err := state.WriteFile(filepath.Join(*out, "release.pub"), []byte(p+"\n"), 0o644); err != nil {
		return err
	}
	fmt.Println(p)
	return nil
}

// Sign writes a release directory; exported for the tests through signRelease.
func sign(args []string) error {
	fs := flag.NewFlagSet("sign", flag.ExitOnError)
	keyFile := fs.String("key", "", "release.key (base64 Ed25519 seed)")
	binary := fs.String("binary", "", "the cd-agent binary")
	version := fs.String("version", "", "X.Y.Z")
	platform := fs.String("platform", "", "os-arch, e.g. linux-amd64")
	minVersion := fs.String("min-version", "", "optional floor: agents never go back below it")
	out := fs.String("out", "", "releases directory (AGENT_RELEASES_DIR)")
	_ = fs.Parse(args)
	raw, err := os.ReadFile(*keyFile)
	if err != nil {
		return err
	}
	seed, err := base64.StdEncoding.DecodeString(strings.TrimSpace(string(raw)))
	if err != nil || len(seed) != ed25519.SeedSize {
		return errors.New("invalid release key")
	}
	bin, err := os.ReadFile(*binary)
	if err != nil {
		return err
	}
	dir, err := signRelease(ed25519.NewKeyFromSeed(seed), bin, *version, *platform, *minVersion, *out)
	if err == nil {
		fmt.Println(dir)
	}
	return err
}

func signRelease(priv ed25519.PrivateKey, bin []byte, version, platform, minVersion, out string) (string, error) {
	if !update.ValidVersion(version) || (minVersion != "" && !update.ValidVersion(minVersion)) || !strings.Contains(platform, "-") || out == "" {
		return "", errors.New("-version, -platform and -out are required (versions as X.Y.Z)")
	}
	sum := sha256.Sum256(bin)
	manifest, _ := json.Marshal(update.Manifest{Version: version, Platform: platform, SHA256: hex.EncodeToString(sum[:]), MinVersion: minVersion})
	dir := filepath.Join(out, version, platform)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	files := map[string][]byte{"cd-agent": bin, "manifest.json": manifest, "manifest.sig": []byte(base64.StdEncoding.EncodeToString(ed25519.Sign(priv, manifest)) + "\n")}
	for name, data := range files {
		mode := os.FileMode(0o644)
		if name == "cd-agent" {
			mode = 0o755
		}
		if err := state.WriteFile(filepath.Join(dir, name), data, mode); err != nil {
			return "", err
		}
	}
	return dir, nil
}
