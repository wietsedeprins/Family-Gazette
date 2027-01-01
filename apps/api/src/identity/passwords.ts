import { hash, verify } from '@node-rs/argon2';

// OWASP minimum for Argon2id: 19 MiB, two passes, one lane.
// Argon2id is the library's default algorithm; a test checks the stored format.
const options = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export function hashPassword(password: string): Promise<string> {
  return hash(password, options);
}

let decoy: Promise<string> | undefined;

/** Does the same work without a stored hash, so timing does not reveal which accounts exist. */
export async function verifyPassword(stored: string | null, password: string): Promise<boolean> {
  decoy ??= hashPassword('no account has this password');
  const matches = await verify(stored ?? (await decoy), password);
  return stored !== null && matches;
}
