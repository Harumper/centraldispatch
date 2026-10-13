// SPDX-License-Identifier: AGPL-3.0-or-later
/** Test helper — shows where the router ended (path + query + hash). */
import { useLocation } from 'react-router-dom';

export default function RouteProbe() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search + l.hash}</div>;
}
