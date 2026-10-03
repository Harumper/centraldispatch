// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest';
import { passwordProblem, MIN_PASSWORD_LENGTH } from './passwordStrength';

describe('passwordProblem (front echo of the server rules)', () => {
  it('short, repeated, sequential and dictionary-plus-digits are refused; passphrases pass', () => {
    expect(MIN_PASSWORD_LENGTH).toBe(12);
    expect(passwordProblem('Tr0ub4dor&3')).toBe('short');
    expect(passwordProblem('aaaaaaaaaaaa')).toBe('weak');
    expect(passwordProblem('123456789012')).toBe('weak');
    expect(passwordProblem('Password2026!')).toBe('weak');
    expect(passwordProblem('correct horse battery staple')).toBeNull();
    expect(passwordProblem('mauve-teapot-orbit-47')).toBeNull();
  });
});
