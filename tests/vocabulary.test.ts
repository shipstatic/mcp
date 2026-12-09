import {
  IDEMPOTENCY_KEY_CONSTRAINTS,
  LABEL_CONSTRAINTS,
  PASSWORD_CONSTRAINTS,
} from '@shipstatic/ship';
import { formatDuration, PUBLIC_DEPLOYMENT_TTL_SECONDS } from '@shipstatic/types';
import { describe, expect, it } from 'vitest';
import {
  annotate,
  DESCRIPTION_BLOCKS,
  INSTRUCTION_BLOCKS,
  NO_ACCOUNT,
  PARAM_DESCRIPTIONS,
  PUBLIC_EXPIRY,
  ROOT_SENTENCE,
  SERVER_INFO,
} from '../src/vocabulary.js';

/**
 * @file The shared vocabulary — `src/vocabulary.ts`.
 *
 * These values are the reason this package is importable at all: the hosted
 * transport takes them rather than re-authoring the strings an agent reads.
 * `server.test.ts` pins how they APPEAR in the catalogue; this file pins the
 * two properties that make sharing safe — that the numbers stay derived, and
 * that `annotate` turns a contract into exactly the hints a host may trust.
 */

describe('parameter descriptions', () => {
  it.each([
    ['labels', PARAM_DESCRIPTIONS.labels, LABEL_CONSTRAINTS.MAX_LENGTH],
    ['password', PARAM_DESCRIPTIONS.password, PASSWORD_CONSTRAINTS.MAX_LENGTH],
    [
      'idempotencyKey',
      PARAM_DESCRIPTIONS.idempotencyKey,
      IDEMPOTENCY_KEY_CONSTRAINTS.WINDOW_SECONDS / 3600,
    ],
  ])('%s interpolates the platform constant rather than restating it', (_name, text, bound) => {
    // The point of sharing prose is lost if the NUMBERS inside it are typed by
    // hand: the hosted side's test mock once declared labels as 2–32 against a
    // real 3–25, so its suite rendered a describe production never emitted and
    // nothing could tell. Asserting the live constant appears keeps the string
    // shared AND the number derived.
    expect(text).toContain(String(bound));
  });

  it('teaches the label count cap, which the API enforces', () => {
    expect(PARAM_DESCRIPTIONS.labels).toContain(`Up to ${LABEL_CONSTRAINTS.MAX_COUNT}`);
  });

  it('keys the ATTEMPT and says so in the direction that is correct', () => {
    // The rule inverts under one word, and it has already inverted once: the
    // `idempotencyKey` JSDoc in `@shipstatic/types` reads "never one that
    // varies per attempt", which names the try an attempt and so states the
    // opposite rule. An agent following the inverted form mints a fresh key on
    // every retry, which makes the option do nothing at all. Pin the direction,
    // not just the number.
    expect(PARAM_DESCRIPTIONS.idempotencyKey).toContain('Key the ATTEMPT');
    expect(PARAM_DESCRIPTIONS.idempotencyKey).toContain('never one minted fresh on each retry');
  });

  it('says a key replays only within the account that sent it, and is ignored without one', () => {
    // The API keeps one rule for every caller, so every door says it whole.
    // An agent deploying anonymously that believes its key protects a retry
    // will retry, and make a second site it did not expect.
    expect(PARAM_DESCRIPTIONS.idempotencyKey).toContain(
      'A key works only within the account that sent it: without an account it is ignored, and a retry deploys again.',
    );
    expect(PARAM_DESCRIPTIONS.idempotencyKey).toContain('if it went live');
  });

  it('ttl teaches both refusals — either one omitted is a deploy an agent will attempt and lose', () => {
    // The platform refuses a ttl twice, and the two are unrelated: an anonymous
    // deploy has no deployer to hold a lease, and a domain is a commitment
    // whose opposite is a deadline. An agent that learns neither discovers them
    // as errors; the one that learns them sequences correctly the first time.
    // `server.test.ts` pins the sentence, this pins the two rules inside it.
    expect(PARAM_DESCRIPTIONS.ttl).toContain('Only for authenticated deploys');
    expect(PARAM_DESCRIPTIONS.ttl).toContain('cannot be linked to any domain');
  });

  it('ttl states no number at all — the range has an owner, and this is not it', () => {
    // `TTL_CONSTRAINTS` bounds the value and `validateTtl` enforces it in the
    // same process, before a byte is uploaded, in the constitution's own words.
    // A digit here would be either a bound (a second owner) or an example
    // duration (a lease the platform did not choose). If a future author wants
    // one anyway, that is a decision — made here, deliberately, not discovered
    // later as prose disagreeing with a validator.
    expect(PARAM_DESCRIPTIONS.ttl).not.toMatch(/\d/);
  });
});

describe('the one-fact-one-owner rule, mechanized', () => {
  // Everything exported here is read by BOTH transports, so a shared string
  // that names how a caller authenticates puts one door's fact in the other's
  // mouth. That is not hypothetical: both hosted strings named this package's
  // env var, stdio 0.7.0 renamed it, and nothing failed — the Worker simply
  // began giving advice that silently lands a user's deploy in the wrong
  // account (`cloudflare/mcp/CLAUDE.md`, "The one-fact-one-owner rule").
  //
  // The hosted side fences its own error hints the same way. This is the half
  // that lives with the shared vocabulary, so a describe added here can never
  // become the next copy — and it is derived from the exports rather than a
  // list, so a member nobody has written yet is covered already.
  const SHARED_STRINGS = Object.entries({
    ...PARAM_DESCRIPTIONS,
    ...INSTRUCTION_BLOCKS,
    ...DESCRIPTION_BLOCKS,
  });

  it.each(SHARED_STRINGS)('%s names no SHIP_* environment variable', (_name, text) => {
    // stdio owns `SHIP_TOKEN` and says it in `server.ts`, where the sentence is
    // genuinely its own; the hosted door owns "connect an account". Neither
    // belongs in a string both of them read.
    expect(text).not.toMatch(/SHIP_[A-Z_]+/);
  });

  it('sees a variable name when there is one to see, so the sweep above cannot pass vacuously', () => {
    // A fence over derived input must be shown capable of failing: an empty
    // export map, a renamed member, or a regex typo would otherwise report a
    // clean surface it never actually read.
    expect(SHARED_STRINGS.length).toBeGreaterThan(0);
    expect('Set a free SHIP_TOKEN environment variable.').toMatch(/SHIP_[A-Z_]+/);
  });
});

describe('the public-deploy expiry', () => {
  it('is derived from the platform constant, not written out', () => {
    // The whole point of the export it reads. Every agent-facing "3 days" on
    // both transports resolves through this one value, so a TTL change reaches
    // the prose without anyone editing prose. What is asserted is the
    // DERIVATION (the constant, through the platform's one duration speller),
    // so pinning the string would put the literal back in a second place.
    expect(PUBLIC_EXPIRY).toBe(formatDuration(PUBLIC_DEPLOYMENT_TTL_SECONDS));
  });

  it('reads as a duration a sentence can contain', () => {
    // It is interpolated mid-sentence on both doors ("expire in …", "the site
    // expires in … unless claimed"), so it must carry its unit and nothing
    // else — no leading article, no trailing period.
    expect(PUBLIC_EXPIRY).toMatch(/^\d+ (days|hours|minutes?)$/);
  });
});

describe('annotate', () => {
  // Planted rows, literal hints. The expected side is written out rather
  // than computed, so a rule that inverts in `annotate` (a replace read as
  // additive, a read promised idempotent) fails against a value the subject
  // never evaluated. `server.test.ts` pins what each REAL tool's row yields
  // on the wire; this pins the mapping itself, one arm per cell.
  it.each([
    [
      'a read, account-scoped',
      { auth: 'required', mutation: 'none', reach: 'account' },
      { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    ],
    [
      'an add that reaches the public internet',
      { auth: 'optional', mutation: 'add', reach: 'public' },
      { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    ],
    [
      'a replace, account-scoped',
      { auth: 'required', mutation: 'replace', reach: 'account' },
      { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    ],
    [
      'a remove that reaches the public internet',
      { auth: 'required', mutation: 'remove', reach: 'public' },
      { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: true },
    ],
  ] as const)('%s', (_kind, contract, hints) => {
    // `toEqual`, not `toMatchObject`: the ABSENCE of `idempotentHint` on
    // every row but the remove is the assertion. A retry is promised free
    // only where the platform measured a repeat to have no further effect;
    // an add creates on every call, a replace writes an activity row per
    // call, and the spec defines the hint only for tools that mutate.
    expect(annotate(contract)).toEqual(hints);
  });

  it('reads nothing from the auth axis, which is the securitySchemes column, not a hint', () => {
    const required = annotate({ auth: 'required', mutation: 'none', reach: 'account' });
    const optional = annotate({ auth: 'optional', mutation: 'none', reach: 'account' });
    expect(required).toEqual(optional);
  });
});

describe('the description, sentence by sentence', () => {
  it('is the anchor, then the no-account promise', () => {
    // Literals on purpose: a door that requires sign-in says the first
    // without the second, so each must be exactly one sentence.
    expect(ROOT_SENTENCE).toBe('Upload your HTML and get a link to share.');
    expect(NO_ACCOUNT).toBe('Free, no account needed.');
    expect(SERVER_INFO.description).toBe(
      'Upload your HTML and get a link to share. Free, no account needed.',
    );
  });

  it('opens the instructions the same way: what ShipStatic does, then the promise', () => {
    expect(INSTRUCTION_BLOCKS.intro).toBe(
      'ShipStatic puts your HTML online and gives you a link to share.',
    );
    expect(INSTRUCTION_BLOCKS.opening).toBe(
      'ShipStatic puts your HTML online and gives you a link to share. Free, no account needed.',
    );
  });
});
