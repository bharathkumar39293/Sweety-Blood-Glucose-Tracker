import { randomUUID } from 'node:crypto'
import { SignJWT, jwtVerify } from 'jose'

const JWT_ISSUER = 'sweety-api'
const JWT_AUDIENCE = 'sweety-client'
const JWT_ALGORITHM = 'HS256'
const JWT_LIFETIME_SECONDS = 60 * 60
const MIN_SECRET_BYTES = 32
const EXPECTED_CLAIMS = new Set(['sub', 'jti', 'iss', 'aud', 'iat', 'exp'])
const BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export class JwtConfigurationError extends Error {
  constructor(message) {
    super(message)
    this.name = 'JwtConfigurationError'
  }
}

export class InvalidAccessTokenError extends Error {
  constructor() {
    super('Invalid or expired access token.')
    this.name = 'InvalidAccessTokenError'
  }
}

function decodeSecret(secret) {
  if (
    typeof secret !== 'string' ||
    !BASE64_PATTERN.test(secret) ||
    Buffer.from(secret, 'base64').toString('base64') !== secret
  ) {
    throw new JwtConfigurationError(
      'JWT_SECRET must be canonical base64 encoding of at least 32 random bytes.',
    )
  }

  const key = Buffer.from(secret, 'base64')
  if (key.byteLength < MIN_SECRET_BYTES) {
    throw new JwtConfigurationError(
      'JWT_SECRET must decode to at least 32 bytes.',
    )
  }

  return key
}

function hasExpectedClaims(payload, nowSeconds) {
  return (
    payload !== null &&
    typeof payload === 'object' &&
    !Array.isArray(payload) &&
    Object.keys(payload).length === EXPECTED_CLAIMS.size &&
    Object.keys(payload).every((claim) => EXPECTED_CLAIMS.has(claim)) &&
    typeof payload.sub === 'string' &&
    UUID_PATTERN.test(payload.sub) &&
    typeof payload.jti === 'string' &&
    UUID_PATTERN.test(payload.jti) &&
    payload.iss === JWT_ISSUER &&
    payload.aud === JWT_AUDIENCE &&
    Number.isSafeInteger(payload.iat) &&
    Number.isSafeInteger(payload.exp) &&
    payload.iat <= nowSeconds &&
    payload.exp - payload.iat === JWT_LIFETIME_SECONDS
  )
}

export function createJwtService({ secret = process.env.JWT_SECRET } = {}) {
  const key = decodeSecret(secret)

  async function issueAccessToken(userId) {
    if (typeof userId !== 'string' || !UUID_PATTERN.test(userId)) {
      throw new TypeError('userId must be a UUID.')
    }

    const jti = randomUUID()
    const issuedAt = Math.floor(Date.now() / 1000)
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: JWT_ALGORITHM, typ: 'JWT' })
      .setSubject(userId)
      .setJti(jti)
      .setIssuer(JWT_ISSUER)
      .setAudience(JWT_AUDIENCE)
      .setIssuedAt(issuedAt)
      .setExpirationTime(issuedAt + JWT_LIFETIME_SECONDS)
      .sign(key)

    return { token, jti }
  }

  async function verifyAccessToken(token) {
    let verified
    try {
      verified = await jwtVerify(token, key, {
        algorithms: [JWT_ALGORITHM],
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
        requiredClaims: ['sub', 'jti', 'iat', 'exp'],
      })
    } catch {
      throw new InvalidAccessTokenError()
    }

    const nowSeconds = Math.floor(Date.now() / 1000)
    if (
      verified.protectedHeader.alg !== JWT_ALGORITHM ||
      verified.protectedHeader.typ !== 'JWT' ||
      !hasExpectedClaims(verified.payload, nowSeconds)
    ) {
      throw new InvalidAccessTokenError()
    }

    return verified.payload
  }

  return { issueAccessToken, verifyAccessToken }
}

export async function issueAccessToken(userId) {
  return createJwtService().issueAccessToken(userId)
}

export async function verifyAccessToken(token) {
  return createJwtService().verifyAccessToken(token)
}
