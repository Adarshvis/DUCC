import { createHmac, randomInt, randomUUID, timingSafeEqual } from 'crypto'
import { SignJWT, jwtVerify } from 'jose'

/**
 * Stateless email OTP for the grievance form.
 *
 * send   -> returns an "otp" token holding HMAC(email, code); the code itself goes by email.
 * verify -> checks the code against the token and returns a short-lived "verified" token.
 * submit -> requires a "verified" token for the same email.
 *
 * Attempt counters and resend cooldowns are kept in memory (per server instance).
 */

const rawSecret = process.env.PAYLOAD_SECRET || process.env.JWT_SECRET || ''
const secret = new TextEncoder().encode(`grievance-otp:${rawSecret}`)

const MAX_ATTEMPTS = 5
const VERIFIED_TTL_SECONDS = 60 * 60

const attempts = new Map<string, number>()
const consumed = new Set<string>()
const lastSent = new Map<string, number>()

export const normalizeEmail = (email: string) => email.trim().toLowerCase()

function hashCode(email: string, code: string): string {
  return createHmac('sha256', rawSecret || 'grievance').update(`${email}:${code}`).digest('hex')
}

/** Seconds left before this email may request another OTP (0 = allowed). */
export function cooldownRemaining(email: string, cooldownSeconds: number): number {
  const last = lastSent.get(normalizeEmail(email))
  if (!last) return 0
  const left = Math.ceil((last + cooldownSeconds * 1000 - Date.now()) / 1000)
  return left > 0 ? left : 0
}

export async function issueOtp(
  email: string,
  expiryMinutes: number,
): Promise<{ code: string; token: string }> {
  const normalized = normalizeEmail(email)
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
  const token = await new SignJWT({ email: normalized, h: hashCode(normalized, code), p: 'otp' })
    .setProtectedHeader({ alg: 'HS256' })
    .setJti(randomUUID())
    .setIssuedAt()
    .setExpirationTime(`${Math.max(1, expiryMinutes)}m`)
    .sign(secret)

  lastSent.set(normalized, Date.now())
  pruneMaps()
  return { code, token }
}

export type VerifyResult =
  | { ok: true; email: string; verifiedToken: string }
  | { ok: false; error: string }

export async function verifyOtp(token: string, code: string): Promise<VerifyResult> {
  let claims: { email?: string; h?: string; p?: string; jti?: string }
  try {
    claims = (await jwtVerify(token, secret)).payload as typeof claims
  } catch {
    return { ok: false, error: 'OTP has expired. Please request a new one.' }
  }
  if (claims.p !== 'otp' || !claims.email || !claims.h || !claims.jti) {
    return { ok: false, error: 'Invalid verification request.' }
  }

  if (consumed.has(claims.jti)) {
    return { ok: false, error: 'This OTP has already been used. Please request a new one.' }
  }
  const used = attempts.get(claims.jti) || 0
  if (used >= MAX_ATTEMPTS) {
    return { ok: false, error: 'Too many incorrect attempts. Please request a new OTP.' }
  }
  attempts.set(claims.jti, used + 1)

  const expected = Buffer.from(claims.h, 'hex')
  const actual = Buffer.from(hashCode(claims.email, String(code).trim()), 'hex')
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return { ok: false, error: 'Incorrect OTP. Please try again.' }
  }

  consumed.add(claims.jti) // a code can only be used once
  attempts.delete(claims.jti)
  const verifiedToken = await new SignJWT({ email: claims.email, p: 'verified' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${VERIFIED_TTL_SECONDS}s`)
    .sign(secret)

  return { ok: true, email: claims.email, verifiedToken }
}

/** Returns the verified email address, or null when the token is missing/invalid/expired. */
export async function readVerifiedEmail(token: string | null | undefined): Promise<string | null> {
  if (!token) return null
  try {
    const { payload } = await jwtVerify(token, secret)
    return payload.p === 'verified' && typeof payload.email === 'string' ? payload.email : null
  } catch {
    return null
  }
}

/** OTP may be shown on screen only outside production, or when explicitly enabled. */
export function otpTestModeAllowed(): boolean {
  return process.env.NODE_ENV !== 'production' || process.env.GRIEVANCE_OTP_TEST_MODE === 'true'
}

function pruneMaps() {
  if (lastSent.size > 5000) {
    const cutoff = Date.now() - 60 * 60 * 1000
    for (const [k, t] of lastSent) if (t < cutoff) lastSent.delete(k)
  }
  if (attempts.size > 5000) attempts.clear()
  if (consumed.size > 5000) consumed.clear() // tokens expire within minutes anyway
}
