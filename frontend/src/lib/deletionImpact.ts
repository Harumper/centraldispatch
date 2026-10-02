// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * U2 — one wording for every dependency-aware deletion.
 *
 * `deletionMessage` builds the confirm text: what is deleted, what is deleted
 * or detached IN CASCADE (with counts), what is kept, and the final warning.
 * `describeDependencyError` turns the API's standard 409 body
 * ({ code: 'HAS_DEPENDENCIES', dependencies: [{ kind, count, items?, hint? }] })
 * into a readable message — the same shape for backends, instances,
 * credentials and presets.
 */
export interface Impact {
  count: number;
  /** Label for count === 1, e.g. 'route'. */
  singular: string;
  /** Label for count > 1 (default: singular + 's'). */
  plural?: string;
  /** What happens to them, e.g. 'will be deleted' / 'will be detached'. */
  effect: string;
}

export function impactLine(i: Impact): string | null {
  if (i.count <= 0) return null;
  const label = i.count === 1 ? i.singular : (i.plural ?? `${i.singular}s`);
  return `• ${i.count} ${label} ${i.effect}`;
}

export function deletionMessage(opts: { intro: string; impacts?: Impact[]; notes?: string[]; footer?: string }): string {
  const lines = (opts.impacts ?? []).map(impactLine).filter((l): l is string => l !== null);
  const notes = (opts.notes ?? []).map(n => `• ${n}`);
  const blocks = [opts.intro];
  if (lines.length > 0 || notes.length > 0) blocks.push([...lines, ...notes].join('\n'));
  blocks.push(opts.footer ?? 'This cannot be undone.');
  return blocks.join('\n\n');
}

export interface ApiDependency { kind: string; count: number; items?: Array<{ id?: string; name: string }>; hint?: string }

/** Standard 409 dependency body → message; null when the error is something else. */
export function describeDependencyError(e: unknown): string | null {
  const data = (e as { response?: { data?: unknown } } | null)?.response?.data as { code?: string; error?: string; dependencies?: ApiDependency[] } | undefined;
  if (!data || data.code !== 'HAS_DEPENDENCIES' || !Array.isArray(data.dependencies)) return null;
  const details = data.dependencies.map(d => {
    const names = (d.items ?? []).slice(0, 5).map(i => i.name).join(', ');
    const more = (d.items?.length ?? 0) > 5 ? `, +${d.items!.length - 5}` : '';
    return `${d.count} ${d.kind}${names ? ` (${names}${more})` : ''}${d.hint ? ` — ${d.hint}` : ''}`;
  });
  return `${data.error ?? 'Cannot delete: still referenced'}\n${details.join('\n')}`;
}
