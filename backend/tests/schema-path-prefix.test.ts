// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * PathPrefix allowlist regex — pinned after the lint cleanup moved the `-` to
 * the end of the character class (`[A-Za-z0-9/_.~%-]`). Unescaping `\-` in place
 * would have turned `_\-.` into an invalid `_`–`.` range; this test proves the
 * accepted / rejected sets are unchanged.
 */
import { describe, it, expect } from '@jest/globals';
import { PathPrefix } from '../src/schemas/common.js';

const ok = (v: string) => PathPrefix.safeParse(v).success;

describe('PathPrefix', () => {
  it('accepts every allowed character class member, the dash included', () => {
    for (const v of ['/', '/api', '/api/v1', '/my-app', '/a_b', '/x.y', '/~user', '/p%20q', '/a-b_c.d~e%f/g', '/-']) {
      expect(ok(v)).toBe(true);
    }
  });
  it('still rejects what it rejected before', () => {
    for (const v of ['api', '', '/a b', '/a?b', '/a#b', '/a`b', '/a|b', '/..', '/a/../b', '/é', '/a\\b']) {
      expect(ok(v)).toBe(false);
    }
  });
});
