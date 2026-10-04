// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest';
import { classifyTraefikImage } from './traefikImagePolicy';

const policy = { minVersion: 'v3.3.0', belowMajor: 4 };

describe('classifyTraefikImage (mirror of the backend policy)', () => {
  it.each([
    ['', 'default'], ['  ', 'default'],
    ['traefik:v3.7.13', 'supported'], ['traefik:3.3.0', 'supported'], ['library/traefik:v3.6.25', 'supported'],
    ['traefik:v3.2.5', 'outOfRange'], ['traefik:v2.11.57', 'outOfRange'], ['traefik:v4.0.0', 'outOfRange'],
    ['traefik:latest', 'outOfRange'], ['traefik', 'outOfRange'], ['traefik:v3.7.13-rc1', 'outOfRange'],
    ['registry.corp.example/mirror/traefik:v3.7.13', 'custom'],
  ])('%j → %s', (ref, verdict) => { expect(classifyTraefikImage(ref, policy)).toBe(verdict); });
});
