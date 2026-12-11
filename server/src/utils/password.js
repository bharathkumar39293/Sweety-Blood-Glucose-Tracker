import bcrypt from 'bcrypt'

const BCRYPT_COST = 12
const MIN_PASSWORD_CODE_POINTS = 8
const MAX_PASSWORD_BYTES = 72
const BCRYPT_HASH_PATTERN = /^\$2[ab]\$(0[4-9]|[12]\d|3[01])\$[./A-Za-z0-9]{53}$/

function validatePassword(password) {
  if (typeof password !== 'string') {
    throw new TypeError('Password must be a string.')
  }

  if (Array.from(password).length < MIN_PASSWORD_CODE_POINTS) {
    throw new TypeError('Password must contain at least 8 characters.')
  }

  if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
    throw new TypeError('Password must not exceed 72 UTF-8 bytes.')
  }
}

export async function hashPassword(password) {
  validatePassword(password)
  return bcrypt.hash(password, BCRYPT_COST)
}

export async function verifyPassword(password, hash) {
  validatePassword(password)

  if (typeof hash !== 'string' || !BCRYPT_HASH_PATTERN.test(hash)) {
    return false
  }

  return bcrypt.compare(password, hash)
}
