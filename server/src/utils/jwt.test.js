import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { SignJWT, decodeJwt, decodeProtectedHeader } from 'jose'
import test from 'node:test'
import {
  createJwtService,
  InvalidAccessTokenError,
  JwtConfigurationError,
} from './jwt.js'

const SECRET = Buffer.alloc(32, 7).toString('base64')
const KEY = Buffer.from(SECRET, 'base64')
const USER_ID = '123e4567-e89b-42d3-a456-426614174000'
const ISSUER = 'sweety-api'
const AUDIENCE = 'sweety-client'

function createService() {
  return createJwtService({ secret: SECRET })
}

async function signToken({
  subject = USER_ID,
  jti = randomUUID(),
  issuer = ISSUER,
  audience = AUDIENCE,
  issuedAt = Math.floor(Date.now() / 1000),
  expiresAt = issuedAt + 3600,
  algorithm = 'HS256',
  omitClaims = [],
  additionalClaims = {},
} = {}) {
  const claims = {
    sub: subject,
    jti,
    iss: issuer,
    aud: audience,
    iat: issuedAt,
    exp: expiresAt,
    ...additionalClaims,
  }
  for (const claim of omitClaims) {
    delete claims[claim]
  }

  return new SignJWT(claims)
    .setProtectedHeader({ alg: algorithm, typ: 'JWT' })
    .sign(KEY)
}

test('issues and verifies an HS256 token with expected claims', async () => {
  const service = createService()
  const { token, jti } = await service.issueAccessToken(USER_ID)
  const claims = await service.verifyAccessToken(token)

  assert.equal(decodeProtectedHeader(token).alg, 'HS256')
  assert.equal(claims.sub, USER_ID)
  assert.equal(claims.jti, jti)
  assert.equal(claims.iss, ISSUER)
  assert.equal(claims.aud, AUDIENCE)
})

test('uses a fresh UUID jti for each token', async () => {
  const service = createService()
  const first = await service.issueAccessToken(USER_ID)
  const second = await service.issueAccessToken(USER_ID)

  assert.match(first.jti, /^[0-9a-f-]{36}$/i)
  assert.match(second.jti, /^[0-9a-f-]{36}$/i)
  assert.notEqual(first.jti, second.jti)
})

test('sets expiration exactly one hour after issuance', async () => {
  const { token } = await createService().issueAccessToken(USER_ID)
  const claims = decodeJwt(token)

  assert.equal(claims.exp - claims.iat, 3600)
})

test('rejects expired tokens with a generic error', async () => {
  const now = Math.floor(Date.now() / 1000)
  const expiredToken = await signToken({
    issuedAt: now - 7200,
    expiresAt: now - 3600,
  })

  await assert.rejects(createService().verifyAccessToken(expiredToken), {
    name: 'InvalidAccessTokenError',
    message: 'Invalid or expired access token.',
  })
})

test('rejects tokens with a tampered signature', async () => {
  const { token } = await createService().issueAccessToken(USER_ID)
  const parts = token.split('.')
  const signature = Buffer.from(parts[2], 'base64url')
  signature[signature.length - 1] ^= 0x01
  parts[2] = signature.toString('base64url')

  await assert.rejects(createService().verifyAccessToken(parts.join('.')), {
    name: 'InvalidAccessTokenError',
  })
})

test('rejects tokens with an unexpected issuer or audience', async () => {
  for (const token of [
    await signToken({ issuer: 'other-api' }),
    await signToken({ audience: 'other-client' }),
  ]) {
    await assert.rejects(createService().verifyAccessToken(token), {
      name: 'InvalidAccessTokenError',
    })
  }
})

test('rejects invalid subject, jti, and non-hour expiry claims', async () => {
  const now = Math.floor(Date.now() / 1000)
  const invalidTokens = [
    await signToken({ subject: 'not-a-uuid' }),
    await signToken({ jti: 'not-a-uuid' }),
    await signToken({ expiresAt: now + 1800 }),
    await signToken({ issuedAt: now + 60, expiresAt: now + 3660 }),
  ]

  for (const token of invalidTokens) {
    await assert.rejects(createService().verifyAccessToken(token), {
      name: 'InvalidAccessTokenError',
    })
  }
})

test('rejects tokens missing required claims', async () => {
  for (const claim of ['sub', 'jti', 'iat', 'exp']) {
    const token = await signToken({ omitClaims: [claim] })
    await assert.rejects(createService().verifyAccessToken(token), {
      name: 'InvalidAccessTokenError',
    })
  }
})

test('rejects tokens containing unexpected claims', async () => {
  const token = await signToken({ additionalClaims: { role: 'admin' } })

  await assert.rejects(createService().verifyAccessToken(token), {
    name: 'InvalidAccessTokenError',
  })
})

test('rejects malformed tokens and unsupported signing algorithms', async () => {
  const { token } = await createService().issueAccessToken(USER_ID)
  const unsupportedAlgorithmToken = await signToken({ algorithm: 'HS384' })

  for (const invalidToken of ['not-a-jwt', token.slice(0, -1), unsupportedAlgorithmToken]) {
    await assert.rejects(createService().verifyAccessToken(invalidToken), {
      name: 'InvalidAccessTokenError',
      message: 'Invalid or expired access token.',
    })
  }
})

test('accepts canonical secrets decoding to at least 32 bytes', () => {
  assert.doesNotThrow(() =>
    createJwtService({ secret: Buffer.alloc(32, 1).toString('base64') }),
  )
  assert.doesNotThrow(() =>
    createJwtService({ secret: Buffer.alloc(40, 1).toString('base64') }),
  )
})

test('rejects missing, malformed, and undersized JWT secrets', () => {
  const originalSecret = process.env.JWT_SECRET
  delete process.env.JWT_SECRET
  try {
    assert.throws(() => createJwtService(), JwtConfigurationError)
  } finally {
    if (originalSecret === undefined) {
      delete process.env.JWT_SECRET
    } else {
      process.env.JWT_SECRET = originalSecret
    }
  }

  for (const secret of [
    '',
    'not-base64!',
    `${SECRET}=`,
    `${SECRET}\n`,
    Buffer.alloc(31, 1).toString('base64'),
    null,
    32,
    {},
  ]) {
    assert.throws(() => createJwtService({ secret }), JwtConfigurationError)
  }
})

test('rejects non-UUID user identifiers when issuing tokens', async () => {
  await assert.rejects(createService().issueAccessToken('not-a-uuid'), {
    name: 'TypeError',
    message: 'userId must be a UUID.',
  })
})
