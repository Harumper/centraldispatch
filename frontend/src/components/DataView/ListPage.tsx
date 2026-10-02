// SPDX-License-Identifier: AGPL-3.0-or-later
import type { ReactNode } from 'react';

interface ListPageProps {
  /** DataView itself is unbounded (p-8); bound only when a page really needs it. */
  maxWidth?: '5xl' | '6xl' | 'none';
  children: ReactNode;
}
const MAX_WIDTH = { '5xl': 'max-w-5xl mx-auto', '6xl': 'max-w-6xl mx-auto', none: '' } as const;
const PAGE_PADDING = 'p-4 sm:p-8';

/**
 * Container of a LIST page that cannot use <DataView> as-is (custom table
 * instead of a card list/grid). Same outer padding as DataView so the header
 * (DataViewHeader) lands at the same place on every list page.
 */
export default function ListPage({ maxWidth = 'none', children }: ListPageProps) {
  return <div className={`${PAGE_PADDING} ${MAX_WIDTH[maxWidth]}`.trim()}>{children}</div>;
}
