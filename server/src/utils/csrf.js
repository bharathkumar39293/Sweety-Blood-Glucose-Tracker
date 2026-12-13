import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

const MIN_SECRET_BYTES = 32
const NONCE_BYTES = 32
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/

export class CsrfConfigurationError extends Error {
  constructor(message) {
    super(message)
    this.name = 'CsrfConfigurationError'
  }
}

function decodeSecret(secret) {
  if (
    typeof secret !== 'string' ||
    !BASE64_PATTERN.test(secret) ||
    Buffer.from(secret, 'base64').toString('base64') !== secret
  ) {
    throw new CsrfConfigurationError(
      'CSRF_SECRET must be canonical base64 encoding of at least 32 random bytes.',
    )
  }

  const key = Buffer.from(secret, 'base64')
  if (key.byteLength < MIN_SECRET_BYTES) {
    throw new CsrfConfigurationError(
      'CSRF_SECRET must decode to at least 32 bytes.',
    )
  }

  return key
}

function decodeBase64Url(value, expectedBytes) {
  if (typeof value !== 'string' || !BASE64URL_PATTERN.test(value)) {
    return null
  }

  const decoded = Buffer.from(value, 'base64url')
  if (
    decoded.toString('base64url') !== value ||
    decoded.byteLength !== expectedBytes
  ) {
    return null
  }

  return decoded
}

function isUuid(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value)
}

export function csrfTokensMatch(cookieToken, headerToken) {
  if (typeof cookieToken !== 'string' || typeof headerToken !== 'string') {
    return false
  }

  const cookieBytes = Buffer.from(cookieToken, 'utf8')
  const headerBytes = Buffer.from(headerToken, 'utf8')
  return (
    cookieBytes.byteLength === headerBytes.byteLength &&
    timingSafeEqual(cookieBytes, headerBytes)
  )
}

export function createCsrfService({ secret = process.env.CSRF_SECRET } = {}) {
  const key = decodeSecret(secret)

  function signNonce(jti, nonce) {
    return createHmac('sha256', key)
      .update(`sweety-csrf-v1\0${jti}\0${nonce}`, 'utf8')
      .digest()
  }

  function createCsrfToken(jti) {
    if (!isUuid(jti)) {
      throw new TypeError('jti must be a UUID.')
    }

    const nonce = randomBytes(NONCE_BYTES).toString('base64url')
    const signature = signNonce(jti, nonce).toString('base64url')
    return `${nonce}.${signature}`
  }

  function verifyCsrfToken(token, jti) {
    if (!isUuid(jti) || typeof token !== 'string') {
      return false
    }

    const parts = token.split('.')
    if (parts.length !== 2) {
      return false
    }

    const nonce = decodeBase64Url(parts[0], NONCE_BYTES)
    const submittedSignature = decodeBase64Url(parts[1], 32)
    if (!nonce || !submittedSignature) {
      return false
    }

    const expectedSignature = signNonce(jti, parts[0])
    return timingSafeEqual(expectedSignature, submittedSignature)
  }

  return { createCsrfToken, verifyCsrfToken }
}

export function createCsrfToken(jti) {
  return createCsrfService().createCsrfToken(jti)
}

export function verifyCsrfToken(token, jti) {
  return createCsrfService().verifyCsrfToken(token, jti)
}
