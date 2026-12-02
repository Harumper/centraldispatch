// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * GHSA-27r3-jxmh-p828 (body-parser < 2.4.0) — a compressed request body followed by trailing bytes could reach the
 * finished decompression stream left piped with no error listener: an uncaught exception, the process down, before any
 * route or authentication. Fixed upstream in 2.4.0 (the decoder is unpiped, given an error listener and destroyed once
 * read). Guard: the installed body-parser is at least 2.4.0, and the app's JSON parser still reads a gzip body.
 */
import { describe, it, expect } from '@jest/globals';
import { createRequire } from 'module';
import express from 'express';
import http from 'http';
import type { AddressInfo } from 'net';
import { gzipSync } from 'zlib';

const require = createRequire(import.meta.url);

describe('body-parser — GHSA-27r3-jxmh-p828', () => {
  it('the installed body-parser (express\'s) is 2.4.0 or later', () => {
    const { version } = require(require.resolve('body-parser/package.json', { paths: [require.resolve('express')] })) as { version: string };
    const [maj, min] = version.split('.').map(Number);
    expect(maj > 2 || (maj === 2 && min >= 4)).toBe(true);
  });
  it('the API\'s JSON parser (10 MB, as in index.ts) still reads a gzip body (raw HTTP: supertest re-encodes a body)', async () => {
    const app = express().use(express.json({ limit: '10mb' })).post('/x', (req, res) => { res.json(req.body); });
    const srv = app.listen(0);
    try {
      const body = gzipSync(JSON.stringify({ a: 1 }));
      const r = await new Promise<{ status?: number; text: string }>((resolve, reject) => {
        const req = http.request({ port: (srv.address() as AddressInfo).port, path: '/x', method: 'POST', headers: { 'content-type': 'application/json', 'content-encoding': 'gzip', 'content-length': body.length } }, (res) => {
          let text = ''; res.on('data', (c) => { text += c; }); res.on('end', () => resolve({ status: res.statusCode, text }));
        });
        req.on('error', reject); req.end(body);
      });
      expect([r.status, JSON.parse(r.text)]).toEqual([200, { a: 1 }]);
    } finally { srv.close(); }
  });
});
