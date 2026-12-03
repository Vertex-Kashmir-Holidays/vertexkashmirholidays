// Node-only helpers that tie a session to server-verified facts, so nothing the
// browser sends to useSession().update() is ever trusted on its own.

import { createHash } from "crypto";
import { decode, encode } from "next-auth/jwt";
import { env } from "@/lib/env";

// The salt separates this token from the session cookie — one can't stand in for the other.
const MFA_PROOF_SALT = "vkh.mfa-proof";
// Long enough to save the recovery codes shown right after enrolment.
const MFA_PROOF_MAX_AGE = 10 * 60;

/** Short fingerprint of the stored password hash; changes whenever the password does. */
export function passwordFingerprint(passwordHash: string): string {
  return createHash("sha256").update(passwordHash).digest("hex").slice(0, 32);
}

/** Issued by the MFA verify/confirm routes once a code has actually been checked. */
export function createMfaProof(userId: string): Promise<string> {
  return encode({
    token: { sub: userId },
    secret: env.AUTH_SECRET,
    salt: MFA_PROOF_SALT,
    maxAge: MFA_PROOF_MAX_AGE,
  });
}

export async function isValidMfaProof(proof: unknown, userId: string): Promise<boolean> {
  if (typeof proof !== "string") return false;
  try {
    const payload = await decode({ token: proof, secret: env.AUTH_SECRET, salt: MFA_PROOF_SALT });
    return payload?.sub === userId;
  } catch {
    return false;
  }
}
