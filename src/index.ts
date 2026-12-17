/**
 * The library entry. Importing this file has no side effects.
 *
 * `bin.ts` is the executable; this is what a consumer imports. Two consumers
 * exist: the hosted Streamable-HTTP server, which serves the same fifteen
 * tools, and the VS Code extension, which bundles a stdio server by composing
 * `createServer` in its own entry point.
 *
 * **The surface is exactly what a second consumer needs.** Each name answers
 * a question a consumer would otherwise answer for itself, with a copy:
 *
 * - `SERVER_NAME`, `SERVER_INFO`: who the server says it is; `ROOT_SENTENCE` and
 *   `NO_ACCOUNT`, the two sentences of its description, so a door that
 *   requires sign-in can say the first without the second.
 * - `UPLOAD_TOOL_NAME`, `UPLOAD_TOOL_TITLE`: the one tool each transport
 *   authors, under one name and one title.
 * - `TOOLS`, `annotate`, `titled`, `ACCOUNT_TOOL_NAMES`,
 *   `registerAccountTools`: the registry, what derives from it, and the
 *   fourteen shared tools.
 * - `INSTRUCTION_BLOCKS`, `DESCRIPTION_BLOCKS`, `PARAM_DESCRIPTIONS`,
 *   `PUBLIC_EXPIRY`: the sentences both transports say.
 * - `createCall`, `ERROR_META_KEY`, `forbiddenHint` and their types: the
 *   result envelope, and the one hint both transports word alike.
 * - `createServer`: stdio's whole composition, for a host that bundles it.
 * - `serverCard`, `aiCatalog`, `SERVER_CARD_TYPE`: who the server is, as the
 *   documents a client reads before it connects. The hosted server serves
 *   them, and the registry entry here is held to the same card.
 *
 * `createServer` takes the host's own facts as arguments: the version it
 * reports and the origin its uploads carry. That keeps `node:module` out of
 * this graph, which the hosted server loads on a runtime with no Node
 * builtins (`tests/architecture/worker-safety.test.ts`). Its upload tool
 * takes a filesystem path, so a host with no filesystem authors its own
 * upload and registers the shared fourteen.
 *
 * `tests/index.test.ts` holds the list in both directions: an export added
 * here is a breaking change to remove.
 */

export {
  type AuthFailure,
  type CallFn,
  type CallOptions,
  createCall,
  ERROR_META_KEY,
  type ErrorHints,
  forbiddenHint,
} from './call.js';
export { createServer } from './server.js';
export { aiCatalog, SERVER_CARD_TYPE, type ServerCardOptions, serverCard } from './server-card.js';
export {
  ACCOUNT_TOOL_NAMES,
  type AccountToolName,
  registerAccountTools,
  TOOLS,
  TOOLS_CAPABILITY,
  type ToolName,
} from './tools.js';
export {
  annotate,
  DESCRIPTION_BLOCKS,
  INSTRUCTION_BLOCKS,
  NO_ACCOUNT,
  PARAM_DESCRIPTIONS,
  PUBLIC_EXPIRY,
  ROOT_SENTENCE,
  SERVER_INFO,
  SERVER_NAME,
  type ToolContract,
  titled,
  UPLOAD_TOOL_NAME,
  UPLOAD_TOOL_TITLE,
} from './vocabulary.js';
