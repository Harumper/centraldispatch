// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * V-fix — group the API's event list by its own `category`. The UI used to iterate a
 * hard-coded front constant and drop any event the API list lacked (or vice-versa),
 * which is how the S4 LOCAL_DNS_* events ended up in an EMPTY category. The API list
 * is derived from the Prisma enum, so grouping it here keeps the UI complete.
 */
export interface NotificationEventOption { value: string; label: string; category: string }

export function groupEventsByCategory<T extends { category: string }>(events: T[]): Array<[string, T[]]> {
  const groups = new Map<string, T[]>();
  for (const e of events) {
    const list = groups.get(e.category) ?? [];
    list.push(e);
    groups.set(e.category, list);
  }
  return [...groups.entries()];
}
