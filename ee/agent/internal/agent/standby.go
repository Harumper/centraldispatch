// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

package agent

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"log"
	"time"

	"centraldispatch/cd-agent/internal/channel"
	"centraldispatch/cd-agent/internal/mirror"
)

// onMirror mirrors a Master's data plane (étape 5) — only with --mirror-root.
func (a *Agent) onMirror(m channel.Message) {
	if !a.mirroring.CompareAndSwap(false, true) {
		return // a pass is running; CentralDispatch re-sends while the digest differs
	}
	defer a.mirroring.Store(false)
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	root, _ := m["root"].(string)
	raw, _ := json.Marshal(m["files"])
	var files []mirror.File
	_ = json.Unmarshal(raw, &files)
	status := func(digest string, err error) {
		msg := channel.Message{"type": "mirror-status", "root": root, "ok": err == nil, "digest": digest}
		if err != nil {
			msg["error"] = err.Error()
			log.Printf("[mirror] %s: %v", root, err)
		}
		_, _ = a.Channel.Request(ctx, msg)
	}
	need, err := a.Opts.Mirror.Missing(root, files)
	if err != nil {
		status("", err)
		return
	}
	contents := map[string][]byte{}
	if len(need) > 0 {
		res, err := a.Channel.Request(ctx, channel.Message{"type": "mirror-fetch", "root": root, "paths": need})
		if err != nil {
			status("", err)
			return
		}
		got, _ := json.Marshal(res["files"])
		var fetched []struct{ Path, Content string }
		_ = json.Unmarshal(got, &fetched)
		for _, f := range fetched {
			data, err := base64.StdEncoding.DecodeString(f.Content)
			if err != nil {
				status("", err)
				return
			}
			contents[f.Path] = data
		}
	}
	digest, err := a.Opts.Mirror.Apply(root, files, contents)
	if err == nil {
		log.Printf("[mirror] %s: %d file(s) updated, %d held", root, len(need), len(files))
	}
	status(digest, err)
}
