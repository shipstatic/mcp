#!/usr/bin/env node
/**
 * The executable: `dist/bin.js`, the file `npx @shipstatic/mcp` runs, and the
 * only module here with side effects on import. `index.ts` beside it is the
 * library and stays inert.
 */
import { createRequire } from 'node:module';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import Ship from '@shipstatic/ship';
import { normalizeVia, SHIP_ENV, SHIP_VIA_ENV } from '@shipstatic/types';
import { createServer } from './server.js';

// The executable knows its own manifest; the library takes the version as an
// argument, so nothing it exports needs `node:module`.
const { version } = createRequire(import.meta.url)('../package.json') as { version: string };

function main(): void {
  // `SHIP_TOKEN` is optional: without it, deployments are public and expire.
  // One slot, any platform token. The value's prefix says what it is (`ship-`
  // API key, `deploy-` deploy token, `oauth-` access token, anything else an
  // opaque bearer) and the API classifies it; this server never looks.
  const ship = new Ship({ token: process.env[SHIP_ENV.TOKEN] });
  // Unset, this executable is the `mcp` origin. A wrapper that composes this
  // invocation names its own surface through `SHIP_VIA_ENV`, the slot the CLI
  // shares. An unrecognized label is dropped, so a typo records `mcp`.
  const via = normalizeVia(process.env[SHIP_VIA_ENV]);
  // The SDK's stdio entry: the connection's first message picks the protocol
  // revision (2025 or 2026-07-28), and the factory builds its one server.
  serveStdio(() => createServer(ship, { version, via, platform: process.platform }));
  console.error('ShipStatic MCP Server running on stdio');
}

// A startup failure (a malformed `SHIP_TOKEN`, which the SDK refuses at
// construction) is reported on stderr, and the server never claims to be
// running.
try {
  main();
} catch (error) {
  console.error('Fatal error:', error);
  process.exit(1);
}
