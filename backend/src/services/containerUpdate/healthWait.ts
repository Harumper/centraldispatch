// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Health wait after a container swap (recreate/update): genuinely HEALTHY, not merely "running".
 * Extracted from updateOperations.ts (file size), same semantics and same Docker client wiring
 * (own Dockerode on the socket — DOCKER_HOST wins in prod — plus the exact-name lookup).
 */
import Docker from 'dockerode';
import { findContainerByName as findExact } from '../traefik/dockerClient.js';

const docker: Docker = new Docker({ socketPath: '/var/run/docker.sock' });
const findContainerByName = (name: string) => findExact(name, { client: docker });

/** Verification window for a recreated container. Override via env for slow hosts. */
const UPDATE_VERIFY_TIMEOUT_MS = Number(process.env.UPDATE_VERIFY_TIMEOUT_MS) || 60000;
const VERIFY_POLL_MS = 2000;
/** Consecutive stable polls (running + unchanged RestartCount) required for success. */
const STABLE_POLLS_REQUIRED = 3;

interface ContainerRuntimeState { id: string; status: string; restartCount: number; }

/** Inspect a container by exact name → its runtime state, or null if absent. */
export async function inspectState(name: string): Promise<ContainerRuntimeState | null> {
  const info = await findContainerByName(name);
  if (!info) return null;
  try {
    const d = await docker.getContainer(info.Id).inspect();
    // Docker inspect exposes RestartCount at the TOP level (not under State).
    return { id: info.Id, status: d.State?.Status ?? 'unknown', restartCount: d.RestartCount ?? 0 };
  } catch {
    return null;
  }
}

/**
 * Internal dispatchers expose Traefik's /ping (staticConfigGenerator). Ask Traefik
 * itself whether it is serving, from inside the container via `traefik healthcheck`
 * — no published port or shared network needed. True only on a clean exit 0.
 */
export async function pingHealthy(containerId: string): Promise<boolean> {
  try {
    const exec = await docker.getContainer(containerId).exec({
      Cmd: ['traefik', 'healthcheck', '--ping'],
      AttachStdout: false,
      AttachStderr: false
    });
    await exec.start({});
    for (let i = 0; i < 10; i++) {
      const info = await exec.inspect();
      if (!info.Running) return info.ExitCode === 0;
      await new Promise(r => setTimeout(r, 300));
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Wait for a recreated container to be genuinely HEALTHY, not merely "running".
 *
 * RestartPolicy is `unless-stopped`, so a crashing Traefik AUTO-RESTARTS: an
 * instantaneous "running" proves nothing. Success therefore requires the container
 * to stay `running` with a STABLE RestartCount (no crash-loop) across several
 * consecutive polls. A RestartCount that RISES during the window is a crash-loop →
 * failure, even while the instantaneous state is "running". For internal dispatchers
 * we additionally confirm Traefik is actually serving via /ping (running alone is
 * not enough). Returns true only on genuine health; false on timeout or crash-loop.
 */
export async function waitForHealthy(
  name: string,
  opts: { expectPing: boolean; timeoutMs?: number; pollMs?: number; /** Called every poll with the elapsed seconds (progress message during the wait). */ onTick?: (elapsedSec: number) => void }
): Promise<boolean> {
  const timeoutMs = opts.timeoutMs ?? UPDATE_VERIFY_TIMEOUT_MS;
  const pollMs = opts.pollMs ?? VERIFY_POLL_MS;
  const deadline = Date.now() + timeoutMs;
  const started = Date.now();

  let baselineRestarts: number | null = null;
  let stable = 0;

  while (Date.now() < deadline) {
    await new Promise(r => setTimeout(r, pollMs));
    opts.onTick?.(Math.round((Date.now() - started) / 1000));
    const state = await inspectState(name);
    if (!state) { stable = 0; continue; }

    // Capture the reference RestartCount on first sighting; a later increase means
    // the container crashed and was auto-restarted → crash-loop → fail immediately.
    if (baselineRestarts === null) baselineRestarts = state.restartCount;
    if (state.restartCount > baselineRestarts) return false;

    if (state.status !== 'running') { stable = 0; continue; }

    // For internal dispatchers, "running" is not enough — confirm it serves.
    if (opts.expectPing && !(await pingHealthy(state.id))) { stable = 0; continue; }

    if (++stable >= STABLE_POLLS_REQUIRED) return true;
  }
  return false;
}
