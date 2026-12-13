import assert from 'node:assert/strict'
import test from 'node:test'
import { hashPassword } from '../utils/password.js'
import {
  createRegistrationService,
  RegistrationServiceError,
} from './auth.service.js'

function createTestService(createUser = async ({ data }) => ({
  id: 'user-id',
  name: data.name,
  email: data.email,
}), passwordHasher = async (password) => `test-hash:${password}`) {
  const calls = []
  const service = createRegistrationService({
    prismaClient: {
      user: {
        async create(args) {
          calls.push(args)
          return createUser(args)
        },
      },
    },
    passwordHasher,
  })

  return { service, calls }
}

test('registers a user with trimmed name and normalized email', async () => {
  const { service, calls } = createTestService()
  const result = await service.registerUser({
    name: '  Sam Patient  ',
    email: '  Sam.Patient@Sub.Example.com ',
    password: 'valid-password',
  })

  assert.deepEqual(result, {
    id: 'user-id',
    name: 'Sam Patient',
    email: 'sam.patient@sub.example.com',
  })
  assert.deepEqual(Object.keys(result).sort(), ['email', 'id', 'name'])

  const [createArgs] = calls
  assert.equal(createArgs.data.name, 'Sam Patient')
  assert.equal(createArgs.data.email, 'sam.patient@sub.example.com')
  assert.equal(createArgs.data.passwordHash, 'test-hash:valid-password')
  assert.deepEqual(createArgs.select, { id: true, name: true, email: true })
  assert.equal('password' in result, false)
  assert.equal('passwordHash' in result, false)
})

test('accepts a syntactically valid 254-character email address', async () => {
  const { service, calls } = createTestService()
  const email = `${'a'.repeat(64)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(61)}`

  assert.equal(email.length, 254)
  const result = await service.registerUser({
    name: 'Sam',
    email,
    password: 'valid-password',
  })

  assert.equal(result.email, email)
  assert.equal(calls.length, 1)
})

test('rejects invalid top-level registration input with INVALID_INPUT', async () => {
  const { service, calls } = createTestService()

  for (const input of [null, [], 'not-an-object', 42]) {
    await assert.rejects(service.registerUser(input), (error) => {
      assert.ok(error instanceof RegistrationServiceError)
      assert.equal(error.code, 'INVALID_INPUT')
      return true
    })
  }

  assert.equal(calls.length, 0)
})

test('rejects missing, blank, non-string, and overlong names with INVALID_NAME', async () => {
  const { service, calls } = createTestService()

  for (const name of [undefined, '', '   ', 42, 'a'.repeat(101)]) {
    await assert.rejects(
      service.registerUser({ name, email: 'sam@example.com', password: 'valid-password' }),
      (error) => {
        assert.ok(error instanceof RegistrationServiceError)
        assert.equal(error.code, 'INVALID_NAME')
        return true
      },
    )
  }

  assert.equal(calls.length, 0)
})

test('rejects malformed or overlong email addresses with INVALID_EMAIL', async () => {
  const { service, calls } = createTestService()
  const invalidEmails = [
    undefined,
    42,
    'plain-address',
    'sam@example',
    'sam..patient@example.com',
    '.sam@example.com',
    'sam.@example.com',
    'sam@example..com',
    'sam@.example.com',
    'sam@-example.com',
    'sam@example-.com',
    `${'a'.repeat(65)}@${'b'.repeat(63)}.${'c'.repeat(63)}.${'d'.repeat(61)}`,
  ]

  for (const email of invalidEmails) {
    await assert.rejects(
      service.registerUser({ name: 'Sam', email, password: 'valid-password' }),
      (error) => {
        assert.ok(error instanceof RegistrationServiceError)
        assert.equal(error.code, 'INVALID_EMAIL')
        return true
      },
    )
  }

  assert.equal(calls.length, 0)
})

test('maps password utility validation failures to INVALID_PASSWORD', async () => {
  const { service, calls } = createTestService(undefined, hashPassword)

  await assert.rejects(
    service.registerUser({
      name: 'Sam',
      email: 'sam@example.com',
      password: 'short',
    }),
    (error) => {
      assert.ok(error instanceof RegistrationServiceError)
      assert.equal(error.code, 'INVALID_PASSWORD')
      return true
    },
  )

  assert.equal(calls.length, 0)
})

test('maps an email-specific Prisma P2002 to EMAIL_ALREADY_REGISTERED', async () => {
  const duplicateError = Object.assign(new Error('Unique constraint failed'), {
    code: 'P2002',
    meta: { target: ['email'] },
  })
  const { service } = createTestService(async () => {
    throw duplicateError
  })

  await assert.rejects(
    service.registerUser({
      name: 'Sam',
      email: 'sam@example.com',
      password: 'valid-password',
    }),
    (error) => {
      assert.ok(error instanceof RegistrationServiceError)
      assert.equal(error.code, 'EMAIL_ALREADY_REGISTERED')
      return true
    },
  )
})

test('propagates unrelated Prisma unique-constraint errors unchanged', async () => {
  const prismaError = Object.assign(new Error('Another unique constraint failed'), {
    code: 'P2002',
    meta: { target: ['name'] },
  })
  const { service } = createTestService(async () => {
    throw prismaError
  })

  await assert.rejects(
    service.registerUser({
      name: 'Sam',
      email: 'sam@example.com',
      password: 'valid-password',
    }),
    (error) => error === prismaError,
  )
})

test('propagates other Prisma errors unchanged', async () => {
  const prismaError = new Error('Database unavailable')
  const { service } = createTestService(async () => {
    throw prismaError
  })

  await assert.rejects(
    service.registerUser({
      name: 'Sam',
      email: 'sam@example.com',
      password: 'valid-password',
    }),
    (error) => error === prismaError,
  )
})
