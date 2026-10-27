// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

package agent

import (
	"encoding/json"
	"log"
	"os"
	"time"

	"centraldispatch/cd-agent/internal/state"
)

// PendingFile (lot agent-3): the isolated certificates already obtained whose install has not succeeded yet,
// kept in the agent's STATE directory (0700, next to agent.key and acme-account.key; written atomically, mode
// 0600, a symbolic link is never read) — a restart retries the install of that certificate instead of placing a
// NEW ACME order (Let's Encrypt allows 5 duplicate certificates a week). Removed once nothing waits.
const PendingFile = "isolated-pending.json"

type savedObtained struct {
	Names    []string  `json:"names"`
	Cert     string    `json:"certPem"`
	Key      string    `json:"keyPem"`
	NotAfter time.Time `json:"notAfter"`
}

// loadObtained reads what a previous run kept (expired entries dropped).
func (a *Agent) loadObtained() {
	if a.Opts.Dir == "" {
		return
	}
	path := a.Opts.Dir.Path(PendingFile)
	fi, err := os.Lstat(path)
	if err != nil {
		return
	}
	if fi.Mode()&os.ModeSymlink != 0 || !fi.Mode().IsRegular() {
		log.Printf("[agent] %s is not a regular file — ignored", path)
		return
	}
	raw, err := os.ReadFile(path)
	if err != nil {
		log.Printf("[agent] %s unreadable (%v) — ignored", path, err)
		return
	}
	saved := map[string]savedObtained{}
	if err := json.Unmarshal(raw, &saved); err != nil {
		log.Printf("[agent] %s malformed (%v) — ignored", path, err)
		return
	}
	for id, s := range saved {
		if time.Now().Before(s.NotAfter) {
			a.obtained[id] = obtained{names: s.Names, cert: []byte(s.Cert), key: []byte(s.Key), notAfter: s.NotAfter}
			log.Printf("[agent] %s: an obtained certificate awaits its install (kept across the restart)", id)
		}
	}
}

// saveObtained writes the obtained-but-not-installed certificates (none: the file is removed).
func (a *Agent) saveObtained() {
	if a.Opts.Dir == "" {
		return
	}
	path := a.Opts.Dir.Path(PendingFile)
	if len(a.obtained) == 0 {
		if err := os.Remove(path); err != nil && !os.IsNotExist(err) {
			log.Printf("[agent] %s not removed: %v", path, err)
		}
		return
	}
	saved := make(map[string]savedObtained, len(a.obtained))
	for id, o := range a.obtained {
		saved[id] = savedObtained{Names: o.names, Cert: string(o.cert), Key: string(o.key), NotAfter: o.notAfter}
	}
	raw, _ := json.Marshal(saved)
	if err := state.WriteFile(path, raw, 0o600); err != nil {
		log.Printf("[agent] %s not written (%v) — a restart would place a new ACME order", path, err)
	}
}
