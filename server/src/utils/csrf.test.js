import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createCsrfService,
  csrfTokensMatch,
  CsrfConfigurationError,
} from './csrf.js'

const SECRET = Buffer.alloc(32, 9).toString('base64')
const JTI = '123e4567-e89b-42d3-a456-426614174000'

function createService() {
  return createCsrfService({ secret: SECRET })
}

test('creates and verifies a CSRF token bound to a JWT jti', () => {
  const service = createService()
  const token = service.createCsrfToken(JTI)

  assert.equal(token.split('.').length, 2)
  assert.equal(service.verifyCsrfToken(token, JTI), true)
})

test('issues a fresh token for each request', () => {
  const service = createService()

  assert.notEqual(service.createCsrfToken(JTI), service.createCsrfToken(JTI))
})

test('rejects a token with a tampered signature', () => {
  const service = createService()
  const [nonce, encodedSignature] = service.createCsrfToken(JTI).split('.')
  const signature = Buffer.from(encodedSignature, 'base64url')
  signature[0] ^= 0x01

  assert.equal(
    service.verifyCsrfToken(`${nonce}.${signature.toString('base64url')}`, JTI),
    false,
  )
})

test('rejects a token bound to a different JWT jti', () => {
  const service = createService()
  const token = service.createCsrfToken(JTI)

  assert.equal(
    service.verifyCsrfToken(token, '123e4567-e89b-42d3-a456-426614174001'),
    false,
  )
})

test('matches identical cookie and header tokens', () => {
  const token = createService().createCsrfToken(JTI)

  assert.equal(csrfTokensMatch(token, token), true)
})

test('rejects mismatched cookie and header tokens', () => {
  const service = createService()
  const cookieToken = service.createCsrfToken(JTI)
  const headerToken = service.createCsrfToken(JTI)

  assert.equal(csrfTokensMatch(cookieToken, headerToken), false)
})

test('safely rejects cookie and header tokens of unequal lengths', () => {
  assert.equal(csrfTokensMatch('short', 'longer'), false)
})

test('rejects malformed CSRF tokens and invalid session identifiers', () => {
  const service = createService()

  for (const token of ['', 'not-a-token', 'a.b.c', 'a.b']) {
    assert.equal(service.verifyCsrfToken(token, JTI), false)
  }
  assert.equal(service.verifyCsrfToken(service.createCsrfToken(JTI), 'invalid-jti'), false)
  assert.throws(() => service.createCsrfToken('invalid-jti'), {
    name: 'TypeError',
    message: 'jti must be a UUID.',
  })
})

test('accepts canonical secrets with at least 32 decoded bytes', () => {
  assert.doesNotThrow(() =>
    createCsrfService({ secret: Buffer.alloc(32, 1).toString('base64') }),
  )
  assert.doesNotThrow(() =>
    createCsrfService({ secret: Buffer.alloc(40, 1).toString('base64') }),
  )
})

test('rejects missing, malformed, undersized, and non-string secrets', () => {
  const originalSecret = process.env.CSRF_SECRET
  delete process.env.CSRF_SECRET
  try {
    assert.throws(() => createCsrfService(), CsrfConfigurationError)
  } finally {
    if (originalSecret === undefined) {
      delete process.env.CSRF_SECRET
    } else {
      process.env.CSRF_SECRET = originalSecret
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
    assert.throws(() => createCsrfService({ secret }), CsrfConfigurationError)
  }
})
