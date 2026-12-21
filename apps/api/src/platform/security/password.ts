import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';

// Password hashing with Argon2id from Node's own `node:crypto`: no native package to compile
// and no install script to trust (docs/adr/0016-authentication-as-built.md).
//
// The stored value is a PHC string, the same text format other Argon2 libraries write:
//
//   $argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash>
//
// It carries its own cost settings, so raising them later needs no migration: a hash made
// with older settings still verifies, and `passwordNeedsRehash` says when to replace it.

interface Cost {
  /** Memory in KiB. */
  memory: number;
  passes: number;
  parallelism: number;
}

/** OWASP's recommended minimum for Argon2id: 19 MiB of memory, 2 passes, 1 lane. */
const CURRENT: Cost = { memory: 19_456, passes: 2, parallelism: 1 };
const SALT_BYTES = 16;
const TAG_BYTES = 32;

/**
 * The most a stored hash may ask for. A corrupted or planted row must not be able to make one
 * sign-in attempt use gigabytes of memory.
 */
const LIMIT: Cost = { memory: 262_144, passes: 10, parallelism: 4 };

const PHC_PATTERN =
  /^\$argon2id\$v=19\$m=(\d{1,7}),t=(\d{1,2}),p=(\d{1,2})\$([A-Za-z0-9+/]{11,86})\$([A-Za-z0-9+/]{22,86})$/;

function derive(password: string, salt: Buffer, cost: Cost, tagLength: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    argon2(
      'argon2id',
      {
        // NFKC, so the same password typed on two keyboards gives the same bytes.
        message: Buffer.from(password.normalize('NFKC'), 'utf8'),
        nonce: salt,
        parallelism: cost.parallelism,
        tagLength,
        memory: cost.memory,
        passes: cost.passes,
      },
      (error, derived) => {
        if (error) reject(error);
        else resolve(derived);
      },
    );
  });
}

const encode = (bytes: Buffer): string => bytes.toString('base64').replace(/=+$/, '');

interface ParsedHash {
  cost: Cost;
  salt: Buffer;
  tag: Buffer;
}

function parse(stored: string): ParsedHash | undefined {
  const match = PHC_PATTERN.exec(stored);
  if (match === null) return undefined;
  const cost: Cost = {
    memory: Number(match[1]),
    passes: Number(match[2]),
    parallelism: Number(match[3]),
  };
  const withinLimits =
    cost.memory >= 8 * cost.parallelism &&
    cost.memory <= LIMIT.memory &&
    cost.passes >= 1 &&
    cost.passes <= LIMIT.passes &&
    cost.parallelism >= 1 &&
    cost.parallelism <= LIMIT.parallelism;
  if (!withinLimits) return undefined;
  return {
    cost,
    salt: Buffer.from(match[4] ?? '', 'base64'),
    tag: Buffer.from(match[5] ?? '', 'base64'),
  };
}

/** Hashes a password for storage. Every call uses a fresh random salt. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const tag = await derive(password, salt, CURRENT, TAG_BYTES);
  const { memory, passes, parallelism } = CURRENT;
  return `$argon2id$v=19$m=${memory},t=${passes},p=${parallelism}$${encode(salt)}$${encode(tag)}`;
}

/**
 * True when the password matches the stored hash. A stored value that cannot be read is a
 * mismatch, never an error: the caller answers "wrong password" either way.
 */
export async function verifyPassword(stored: string, password: string): Promise<boolean> {
  const parsed = parse(stored);
  if (parsed === undefined || parsed.tag.length < 16) return false;
  const tag = await derive(password, parsed.salt, parsed.cost, parsed.tag.length);
  return tag.length === parsed.tag.length && timingSafeEqual(tag, parsed.tag);
}

/** True when the hash was made with settings other than the current ones. */
export function passwordNeedsRehash(stored: string): boolean {
  const parsed = parse(stored);
  if (parsed === undefined) return true;
  const { cost } = parsed;
  return (
    cost.memory !== CURRENT.memory ||
    cost.passes !== CURRENT.passes ||
    cost.parallelism !== CURRENT.parallelism ||
    parsed.tag.length !== TAG_BYTES
  );
}

let decoy: Promise<string> | undefined;

/**
 * Spends the time a real check would take, for an email address that has no account. Without
 * it, a quick "no" would tell a caller which addresses are registered.
 */
export async function verifyAgainstDecoy(password: string): Promise<false> {
  decoy ??= hashPassword(randomBytes(24).toString('base64'));
  await verifyPassword(await decoy, password);
  return false;
}
