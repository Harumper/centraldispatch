// SPDX-License-Identifier: AGPL-3.0-or-later
/** Settings refonte lot 5 — `/ovh`, `/ovh/new`, `/ovh/<id>` (bookmarks, old links) → their page under Settings → Certificates. */
import { Navigate, useLocation, useParams } from 'react-router-dom';
import { legacyOvhTarget } from '../../lib/dnsCredentialsPaths';

export default function LegacyOvhRedirect() {
  const { '*': rest } = useParams();
  const { search, hash } = useLocation();
  return <Navigate to={legacyOvhTarget(rest, search, hash)} replace />;
}
