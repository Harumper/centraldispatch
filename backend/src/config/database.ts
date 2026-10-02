// SPDX-License-Identifier: AGPL-3.0-or-later
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { isTopologyWrite, topologyEvents } from '../services/topologyEvents.js';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);

const base = new PrismaClient({
  adapter,
  log: process.env.NODE_ENV === 'development'
    ? ['warn', 'error']
    : ['error']
});

/**
 * Every substantive write on a topology model (see topologyEvents.TOPOLOGY_MODELS) notifies the
 * topology bus once it has succeeded — one hook for the ~90 write sites across routes, sweeps
 * and workers, interactive transactions included (the extension carries over to the tx client).
 */
const prisma = base.$extends({
  name: 'topologyEvents',
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        const result = await query(args);
        if (isTopologyWrite(model, operation, args)) topologyEvents.touch(model);
        return result;
      },
    },
  },
});

// Graceful shutdown
process.on('beforeExit', async () => {
  await base.$disconnect();
  await pool.end();
});

export default prisma;
