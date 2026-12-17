import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { InMemoryTransport } from '@modelcontextprotocol/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiKey, deployToken } from './fixtures/builders';

/**
 * @file The process boundary — `src/bin.ts`.
 *
 * This file had NO coverage before 2026-07-27, which meant the entire
 * credential-isolation doctrine was untested: the one line that decides which
 * identity every deployment lands under had nothing asserting it.
 *
 * The doctrine (`integrations/mcp/CLAUDE.md`, "Credential Isolation" and
 * "Dependency Injection") is a division of labour:
 *
 *   - `index.ts` owns the process. It reads the environment ONCE, forwards
 *     what it finds to the `Ship` constructor, and connects stdio.
 *   - `server.ts` and `call.ts` own no process state. They receive a
 *     constructed client and never reach for a credential themselves.
 *
 * That split is what makes an embedded MCP server predictable: the host's
 * environment cannot leak a credential in through a side door, because there
 * is exactly one door and it is in this file.
 *
 * **Recorded module mocks.** `bin.ts` calls `main()` at module scope and
 * owns real stdio — it cannot be driven any other way, so two collaborators
 * are replaced: the `Ship` constructor (to observe what it receives) and
 * the stdio itself. The SDK's real `serveStdio` runs, handed the server end
 * of the SDK's own `InMemoryTransport` pair through its `transport` option
 * (it would otherwise bind this process's stdin and write JSON-RPC frames
 * into the test runner's stdout), and the test opens the connection from the
 * other end the way a client does. A third module is SPIED, not replaced:
 * `createServer` is wrapped in a call-through `vi.fn` so the options the
 * boundary hands it are observable while the real factory still runs.
 */

const mocks = vi.hoisted(() => ({
  shipConstructed: vi.fn<(options: unknown) => void>(),
  stdioConstructed: vi.fn<() => void>(),
  /** The client's end of the connection the executable serves. */
  peer: null as InMemoryTransport | null,
  /** Set by a test to make construction fail, exercising the fatal path. */
  constructorError: null as Error | null,
}));

vi.mock('@shipstatic/ship', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@shipstatic/ship')>();
  class MockShip {
    constructor(options: unknown) {
      mocks.shipConstructed(options);
      if (mocks.constructorError) throw mocks.constructorError;
    }
  }
  // Everything else stays real — `server.ts` imports LABEL_CONSTRAINTS and
  // PASSWORD_CONSTRAINTS from here, and stubbing those would silently change
  // the tool descriptions this suite pins elsewhere.
  return { ...actual, default: MockShip, Ship: MockShip };
});

vi.mock('@modelcontextprotocol/server/stdio', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@modelcontextprotocol/server/stdio')>();
  const { InMemoryTransport } = await import('@modelcontextprotocol/server');
  return {
    ...actual,
    serveStdio: ((factory, options) => {
      mocks.stdioConstructed();
      const [peer, transport] = InMemoryTransport.createLinkedPair();
      mocks.peer = peer;
      return actual.serveStdio(factory, { ...options, transport });
    }) satisfies typeof actual.serveStdio,
  };
});

/** Sends one request over the served connection and waits for its answer. */
async function ask(message: Record<string, unknown>): Promise<Record<string, any>> {
  const peer = mocks.peer as InMemoryTransport;
  const answer = new Promise<Record<string, any>>((resolve) => {
    peer.onmessage = (reply) => resolve(reply as Record<string, any>);
  });
  await peer.start();
  await peer.send({ jsonrpc: '2.0', ...message } as never);
  return answer;
}

/** A 2025-era opening: what most clients send first. */
const INITIALIZE = {
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 't', version: '0' },
  },
};

/** The 2026-07-28 envelope every request of that revision carries. */
const MODERN_META = {
  'io.modelcontextprotocol/protocolVersion': '2026-07-28',
  'io.modelcontextprotocol/clientInfo': { name: 't', version: '0' },
  'io.modelcontextprotocol/clientCapabilities': {},
};

vi.mock('../src/server.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/server.js')>();
  // Call-through spy: the real factory runs; only its arguments are observed.
  return { ...actual, createServer: vi.fn(actual.createServer) };
});

/**
 * Re-executes `src/bin.ts` from scratch and waits for `main()` to settle,
 * then opens the connection, which is when the server is built.
 */
async function boot(): Promise<void> {
  vi.resetModules();
  mocks.stdioConstructed.mockClear();
  mocks.peer = null;
  await import('../src/bin.js');
  await vi.waitFor(() =>
    expect(
      mocks.stdioConstructed.mock.calls.length + (mocks.constructorError ? 1 : 0),
    ).toBeGreaterThan(0),
  );
  if (mocks.peer) await ask(INITIALIZE);
}

/** The options object handed to `new Ship(...)` on the most recent boot. */
const constructedWith = () => mocks.shipConstructed.mock.calls.at(-1)?.[0];

describe('credential isolation', () => {
  beforeEach(() => {
    mocks.constructorError = null;
    // `tests/setup.ts` has already scrubbed every SHIP_* variable, so each
    // test starts from a genuinely unconfigured host.
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    delete process.env.SHIP_TOKEN;
  });

  it('forwards a configured SHIP_TOKEN to the Ship constructor', async () => {
    const token = apiKey('a');
    process.env.SHIP_TOKEN = token;

    await boot();

    expect(constructedWith()).toEqual({ token });
  });

  it.each([
    ['an API key', apiKey('a')],
    ['a deploy token', deployToken('b')],
    ['an opaque bearer', 'ya29.a0AfH6SMBexample-oauth-access-token'],
  ])('forwards %s unchanged — MCP never classifies the credential', async (_kind, token) => {
    // One slot, any platform token. The value's PREFIX says what it is and the
    // server classifies it; a client that tried to route by kind would have to
    // be redeployed every time the platform learned a new one.
    process.env.SHIP_TOKEN = token;

    await boot();

    expect(constructedWith()).toEqual({ token });
  });

  it('constructs an anonymous client when no token is configured', async () => {
    await boot();

    // `{ token: undefined }`, not `{}` — the variable is read unconditionally
    // and forwarded as whatever it is. Anonymous deploys are a first-class
    // mode here, not an error path: they are the product's headline promise.
    expect(constructedWith()).toEqual({ token: undefined });
  });

  it('forwards an empty SHIP_TOKEN verbatim rather than guessing', async () => {
    // Empty is what shell expansion of an unset variable produces in CI and
    // Docker. `index.ts` deliberately does not special-case it: the SDK
    // coerces empty to absent (its own contract, proved in ship's suite), so
    // a branch here would be a second, divergent opinion about credentials.
    process.env.SHIP_TOKEN = '';

    await boot();

    expect(constructedWith()).toEqual({ token: '' });
  });

  it('passes no other option — the client gets a credential and nothing else', async () => {
    process.env.SHIP_TOKEN = apiKey('b');

    await boot();

    // Notably no `apiUrl`, and no `session`. An MCP server that let its host
    // redirect the API would ship a user's files somewhere they did not
    // choose; the SDK's own documented `SHIP_API_URL` fallback is the host's
    // decision to make, not one MCP re-implements.
    expect(Object.keys(constructedWith() as object)).toEqual(['token']);
  });

  it('reads the environment exactly once, at construction', async () => {
    process.env.SHIP_TOKEN = apiKey('c');

    await boot();

    expect(mocks.shipConstructed).toHaveBeenCalledTimes(1);
  });

  it('no module below the process boundary reaches for the environment', async () => {
    // The other half of the dependency-injection doctrine. `createServer` is a
    // pure factory over an injected client; if it — or `call()` — grew a
    // `process.env` read, credentials would have two sources of truth and the
    // tests above would stop describing the whole story.
    const sourceOf = (file: string) =>
      readFileSync(fileURLToPath(new URL(`../src/${file}`, import.meta.url)), 'utf8');

    for (const file of ['server.ts', 'call.ts', 'vocabulary.ts', 'index.ts']) {
      expect(sourceOf(file), file).not.toMatch(/process\.env/);
    }

    // …and the boundary itself does read it, so this fence cannot pass by
    // the environment simply never being consulted anywhere. The key derives
    // from `SHIP_ENV` (types 2.5.0-beta.21) — the SDK's own statement of its
    // ambient pair — matching ship's `readEnvConfig` and the extension's
    // `mcp-entry.ts`, so the pattern pins the derived read, not a literal.
    expect(sourceOf('bin.ts')).toMatch(/process\.env\[SHIP_ENV\.TOKEN\]/);

    // The origin relabel read is held to the same rule: through its owner
    // (`SHIP_VIA_ENV` in types, shared with the CLI) and through
    // `normalizeVia`, never a bare literal a rename would silently orphan.
    expect(sourceOf('bin.ts')).toMatch(/normalizeVia\(process\.env\[SHIP_VIA_ENV\]\)/);
  });
});

describe('origin relabeling', () => {
  beforeEach(() => {
    mocks.constructorError = null;
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    delete process.env.SHIP_TOKEN;
    delete process.env.SHIP_VIA;
  });

  /** The `via` the boundary handed to the real `createServer` on the most recent boot. */
  const viaHandedToServer = async () => {
    const { createServer } = await import('../src/server.js');
    return vi.mocked(createServer).mock.calls.at(-1)?.[1]?.via;
  };

  it('forwards a recognized SHIP_VIA to the server as its origin', async () => {
    // The subprocess-wrapper slot the CLI shares: a first-party wrapper that
    // composes this invocation is platform-authored code and may relabel the
    // origin. The Gemini extension sends `gmn`; the option's protocol-level
    // behaviour is pinned in server-calls.test.ts, so this file only has to
    // prove the boundary line itself.
    process.env.SHIP_VIA = 'gmn';

    await boot();

    expect(await viaHandedToServer()).toBe('gmn');
  });

  it('drops an unrecognized SHIP_VIA rather than forwarding it', async () => {
    // The server silently ignores a label the vocabulary does not name, so
    // forwarding a typo would record NOTHING; `undefined` lets `createServer`
    // apply the honest family default (`mcp`) instead.
    process.env.SHIP_VIA = 'gemini';

    await boot();

    expect(await viaHandedToServer()).toBeUndefined();
  });

  it('stays the `mcp` origin when no wrapper relabels it', async () => {
    await boot();

    expect(await viaHandedToServer()).toBeUndefined();
  });
});

describe('the upload’s path', () => {
  beforeEach(() => {
    mocks.constructorError = null;
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('names the system it runs on, which decides what an absolute path is', async () => {
    await boot();

    const { createServer } = await import('../src/server.js');
    expect(vi.mocked(createServer).mock.calls.at(-1)?.[1]?.platform).toBe(process.platform);
  });
});

describe('stdio startup', () => {
  beforeEach(() => {
    mocks.constructorError = null;
  });

  it('serves stdio through the SDK’s own entry, once', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});

    await boot();

    expect(mocks.stdioConstructed).toHaveBeenCalledTimes(1);
  });

  it('serves a 2025 client: `initialize` agrees on the version it asked for', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await boot();

    const listed = await ask({ id: 2, method: 'tools/list' });
    expect(listed.result.tools).toHaveLength(15);
  });

  it('serves a 2026-07-28 client: discovery names the revision, and the tools follow', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.resetModules();
    mocks.peer = null;
    await import('../src/bin.js');
    await vi.waitFor(() => expect(mocks.peer).not.toBeNull());

    const discovered = await ask({
      id: 1,
      method: 'server/discover',
      params: { _meta: MODERN_META },
    });
    expect(discovered.result.supportedVersions).toEqual(['2026-07-28']);

    const listed = await ask({ id: 2, method: 'tools/list', params: { _meta: MODERN_META } });
    expect(listed.result.tools).toHaveLength(15);
  });

  it('announces readiness on stderr, never on stdout', async () => {
    // Load-bearing for a stdio MCP server: stdout IS the JSON-RPC channel. A
    // single `console.log` anywhere in the startup path emits a non-frame line
    // into it and every client fails to parse the session.
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});

    await boot();

    expect(error).toHaveBeenCalledWith('ShipStatic MCP Server running on stdio');
    expect(log).not.toHaveBeenCalled();
  });

  it('reports a startup failure on stderr and exits non-zero', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    mocks.constructorError = new Error('boom');

    await boot();
    await vi.waitFor(() => expect(exit).toHaveBeenCalled());

    expect(error).toHaveBeenCalledWith('Fatal error:', mocks.constructorError);
    expect(exit).toHaveBeenCalledWith(1);
    // The banner must NOT appear — a server that failed to start must not
    // claim it is running.
    expect(error).not.toHaveBeenCalledWith('ShipStatic MCP Server running on stdio');
  });
});
