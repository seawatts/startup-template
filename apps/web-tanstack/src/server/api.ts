import { productName } from '@seawatts/api/http/product';
import { defineHandler } from 'nitro';
import { createApp } from '../../../server/src/app';

// Every /api path, short link and OAuth document, answered in this process
// by the same function the standalone API server runs (apps/server).
export default defineHandler((event) =>
  createApp({
    later: (task) => event.req.waitUntil?.(task()),
    productName,
  })(event.req as Request),
);
