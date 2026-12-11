import assert from 'node:assert/strict'
import bcrypt from 'bcrypt'
import test from 'node:test'
import { hashPassword, verifyPassword } from './password.js'

test('hashes an eight-character password with bcrypt cost 12', async () => {
  const hash = await hashPassword('12345678')

  assert.match(hash, /^\$2[ab]\$12\$/)
  assert.equal(bcrypt.getRounds(hash), 12)
})

test('rejects passwords shorter than eight Unicode code points', async () => {
  await assert.rejects(hashPassword('1234567'), {
    name: 'TypeError',
    message: 'Password must contain at least 8 characters.',
  })

  await assert.rejects(hashPassword('😀'.repeat(4)), {
    name: 'TypeError',
    message: 'Password must contain at least 8 characters.',
  })
})

test('accepts eight Unicode code points even when UTF-16 length differs', async () => {
  const hash = await hashPassword('😀'.repeat(8))

  assert.match(hash, /^\$2[ab]\$12\$/)
})

test('accepts 72 UTF-8 bytes and rejects more than 72', async () => {
  const maximumLengthPassword = 'é'.repeat(36)
  const hash = await hashPassword(maximumLengthPassword)

  assert.match(hash, /^\$2[ab]\$12\$/)
  await assert.rejects(hashPassword('é'.repeat(37)), {
    name: 'TypeError',
    message: 'Password must not exceed 72 UTF-8 bytes.',
  })
})

test('verifies matching passwords and rejects mismatches', async () => {
  const hash = await hashPassword('correct-password')

  assert.equal(await verifyPassword('correct-password', hash), true)
  assert.equal(await verifyPassword('incorrect-password', hash), false)
})

test('does not trim passwords', async () => {
  const password = '  passphrase  '
  const hash = await hashPassword(password)

  assert.equal(await verifyPassword(password, hash), true)
  assert.equal(await verifyPassword(password.trim(), hash), false)
})

test('produces different salted hashes for the same password', async () => {
  const firstHash = await hashPassword('same-password')
  const secondHash = await hashPassword('same-password')

  assert.notEqual(firstHash, secondHash)
  assert.equal(await bcrypt.compare('same-password', firstHash), true)
  assert.equal(await bcrypt.compare('same-password', secondHash), true)
})

test('returns false for malformed bcrypt hashes', async () => {
  assert.equal(await verifyPassword('valid-password', 'not-a-bcrypt-hash'), false)
  assert.equal(await verifyPassword('valid-password', null), false)
})

test('rejects missing and non-string passwords in both operations', async () => {
  for (const password of [undefined, null, 123, {}]) {
    await assert.rejects(hashPassword(password), {
      name: 'TypeError',
      message: 'Password must be a string.',
    })

    await assert.rejects(verifyPassword(password, 'malformed'), {
      name: 'TypeError',
      message: 'Password must be a string.',
    })
  }
})
