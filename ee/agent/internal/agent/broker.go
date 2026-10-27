// SPDX-License-Identifier: LicenseRef-CentralDispatch-Commercial

package agent

import (
	"context"

	"centraldispatch/cd-agent/internal/channel"
)

// broker: the DNS-01 challenge of an isolated order, answered by CentralDispatch's cert broker over the channel
// (only {domain, keyAuth} travel — never a key).
type broker struct{ ch *channel.Client }

func (b broker) Present(ctx context.Context, domain, keyAuth string) error {
	_, err := b.ch.Request(ctx, channel.Message{"type": "present", "domain": domain, "keyAuth": keyAuth})
	return err
}

func (b broker) Cleanup(ctx context.Context, domain, keyAuth string) error {
	_, err := b.ch.Request(ctx, channel.Message{"type": "cleanup", "domain": domain, "keyAuth": keyAuth})
	return err
}
