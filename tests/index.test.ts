import { describe, expect, it } from 'vitest';
import * as library from '../src/index.js';

/**
 * @file The PUBLIC SURFACE — `src/index.ts`.
 *
 * This package is consumed two ways, and they have opposite requirements. As
 * an executable (`npx @shipstatic/mcp`) nothing here matters. As a library it
 * is a semver commitment: the hosted transport imports the vocabulary below
 * so that the strings an agent reads exist once rather than twice.
 *
 * The fence runs BOTH directions on purpose. Missing an export breaks the
 * consumer at build time, which is loud and cheap. Adding one is the quiet
 * failure: `export *` would publish `toErrorResult`, `safeStringify`, the
 * INSTRUCTIONS template and every internal, and each of those would then be a
 * breaking change to delete. A package with one known consumer is exactly when
 * that is easy to get wrong and free to fix.
 */

/**
 * Every name `src/index.ts` is meant to expose — which is exactly what a
 * SECOND CONSUMER needs to speak this product, and nothing else. Runtime
 * values only; types erase.
 */
const PUBLIC_API = [
  // The registry and the one function that turns a row into MCP annotations.
  // Exported because the hosted worker authors its own upload registration
  // and reads what each tool needs off the same rows, so one tool's facts
  // have one owner.
  'TOOLS',
  'annotate',
  // What an agent reads: the deploy-param descriptions, the INSTRUCTIONS
  // sentences and the tool-description fragments both transports say, and
  // the one duration all of them quote.
  // The title projection every registration runs: one top-level title, echoed
  // into `annotations.title` (the slot the connectors portal reads). Exported
  // because the hosted worker authors its own upload tool and must project
  // identically; the catalogue fences hold both slots equal on the wire.
  'titled',
  'PARAM_DESCRIPTIONS',
  'INSTRUCTION_BLOCKS',
  'DESCRIPTION_BLOCKS',
  'PUBLIC_EXPIRY',
  // The three identifiers a transport cannot invent for itself: the name a
  // host correlates the widget against, and the name and human-readable title
  // of the tool each transport authors on its own. The title is shared and the
  // description is not, because a title names the OPERATION — identical on
  // both doors — while the description addresses the caller, which is exactly
  // what differs.
  'SERVER_NAME',
  // Who the server is beyond its name (title, description, website, icon):
  // what a client shows a person at connect, reported identically by both
  // transports, and the facts the registry entry states too.
  'SERVER_INFO',
  // The description's two sentences apart: the hosted door that requires
  // sign-in says the anchor without the no-account promise.
  'ROOT_SENTENCE',
  'NO_ACCOUNT',
  'UPLOAD_TOOL_NAME',
  'UPLOAD_TOOL_TITLE',
  // The fourteen account-tied tools, identical on every transport. Exported
  // so the hosted transport registers them and names them, where a copy
  // would start the drift.
  'registerAccountTools',
  'ACCOUNT_TOOL_NAMES',
  // The catalogue is static on every transport: one declaration, so neither
  // server can say its list changes.
  'TOOLS_CAPABILITY',
  // The result envelope, so both transports answer in one shape. A consumer
  // configures its own hints; `call` (stdio's instance) stays internal.
  'createCall',
  // Where an error result carries the wire's `ErrorResponse`: the hosted
  // deploy card reads its failed notice from it.
  'ERROR_META_KEY',
  // The forbidden hint, worded once for both transports around the console
  // address each supplies. It deletes a second wording of one fact.
  'forbiddenHint',
  // Who the server is before a client connects: the card, the catalog that
  // points at it, and the media type the two share. The hosted server
  // serves them; this repo's registry entry is held to the same card.
  'serverCard',
  'aiCatalog',
  'SERVER_CARD_TYPE',
  // Stdio's whole composition, for a consumer that wants it verbatim: the VS
  // Code extension bundles a stdio server into its `.vsix`. Safe to publish
  // because `version` is an argument: no `node:module` enters the graph the
  // hosted transport loads.
  'createServer',
] as const;

describe('public surface', () => {
  it('exports exactly the curated API — nothing missing, nothing extra', () => {
    expect(Object.keys(library).sort()).toEqual([...PUBLIC_API].sort());
  });

  it('importing the library has no side effects', () => {
    // The reason this file can exist at all. Before the bin/library split,
    // `main` and `bin` were the same module: importing the package started a
    // stdio server and could `process.exit` in its consumer. If that ever
    // returns, this suite hangs or dies rather than failing politely — so the
    // assertion is simply that we got here, having imported at module scope.
    expect(typeof library.registerAccountTools).toBe('function');
  });

  it('states the bin/library split to bundlers, exactly', async () => {
    // `sideEffects` is the machine-readable form of this package's founding
    // claim — the library is inert, the executable is not — and it is
    // LOAD-BEARING for consumers that bundle: without it, esbuild must assume
    // every re-exported module might matter, so a host importing one
    // vocabulary string drags the whole MCP SDK into a bundle that never
    // starts a server (measured in the VS Code extension: +142KB on its
    // extension-host bundle). Exactly one entry, because exactly one module
    // runs on import; a bare `false` would claim the same of `bin.js`, which
    // is one refactor away from a bundler dropping the executable's body.
    const { default: manifest } = await import('../package.json', { with: { type: 'json' } });

    expect(manifest.sideEffects).toEqual(['./dist/bin.js']);
  });

  it('createCall builds an independent wrapper, so a consumer configures its own hints', async () => {
    // The hosted transport's whole use of this package: same envelope, its own
    // hints. Proving it here means the shared implementation is genuinely
    // parameterised rather than stdio's behaviour with a seam drawn around it.
    const custom = library.createCall({
      hints: { authentication: 'AUTH-HINT', forbidden: 'FORBIDDEN-HINT' },
    });

    const result = await custom(async () => ({ ok: true }));

    expect(result.content).toEqual([{ type: 'text', text: JSON.stringify({ ok: true }, null, 2) }]);
    // And the same object as structuredContent, on every transport: every
    // tool declares an outputSchema, and the SDK refuses a result without it.
    expect(result.structuredContent).toEqual({ ok: true });
  });

  describe('structuredContent, on every transport', () => {
    const call = library.createCall({ hints: { authentication: 'a', forbidden: 'f' } });

    it('attaches a plain object beside the text, unchanged', async () => {
      const wire = { deployment: 'happy-cat-abc1234.shipstatic.com', files: 1 };

      const result = await call(async () => wire);

      expect(result.structuredContent).toEqual(wire);
      // The text block is unchanged — a client that ignores structuredContent
      // sees exactly what it always saw.
      expect(result.content).toEqual([{ type: 'text', text: JSON.stringify(wire, null, 2) }]);
    });

    it('withholds it for a non-object result, which no schema could describe', async () => {
      // `structuredContent` is spec'd as an object. An array or a scalar would
      // be a shape no `outputSchema` can validate, so it rides the text channel
      // alone rather than being coerced into one.
      const result = await call(async () => [1, 2, 3]);

      expect(result).not.toHaveProperty('structuredContent');
      expect(result.content).toEqual([{ type: 'text', text: JSON.stringify([1, 2, 3], null, 2) }]);
    });

    it('still answers the void sentinel, with nothing structured to carry', async () => {
      const result = await call(async () => undefined);

      expect(result.content).toEqual([{ type: 'text', text: 'Done.' }]);
      expect(result).not.toHaveProperty('structuredContent');
    });
  });
});
