import assert from 'node:assert/strict'
import test from 'node:test'
import { hashPassword } from '../utils/password.js'
import {
  createLoginService,
  createRegistrationService,
  LoginServiceError,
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

function createTestLoginService({
  user = {
    id: 'user-id',
    name: 'Sam Patient',
    email: 'sam@example.com',
    passwordHash: 'stored-hash',
  },
  findUser = async () => user,
  passwordVerifier = async () => true,
} = {}) {
  const calls = []
  const service = createLoginService({
    prismaClient: {
      user: {
        async findUnique(args) {
          calls.push(args)
          return findUser(args)
        },
      },
    },
    passwordVerifier,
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

test('maps Prisma PostgreSQL adapter user P2002 errors to EMAIL_ALREADY_REGISTERED', async () => {
  const duplicateError = Object.assign(new Error('Unique constraint failed'), {
    code: 'P2002',
    meta: {
      driverAdapterError: { cause: { constraint: 'User_email_key' } },
      modelName: 'User',
    },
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

test('logs in with a normalized email and returns only public user fields', async () => {
  const { service, calls } = createTestLoginService()
  const result = await service.loginUser({
    email: '  Sam@Example.com ',
    password: 'valid-password',
  })

  assert.deepEqual(result, {
    id: 'user-id',
    name: 'Sam Patient',
    email: 'sam@example.com',
  })
  assert.deepEqual(calls, [{
    where: { email: 'sam@example.com' },
    select: { id: true, name: true, email: true, passwordHash: true },
  }])
  assert.equal('passwordHash' in result, false)
})

test('rejects unknown users and incorrect passwords with the same error', async () => {
  const unknownUser = createTestLoginService({ user: null })
  const wrongPassword = createTestLoginService({
    passwordVerifier: async () => false,
  })

  for (const service of [unknownUser.service, wrongPassword.service]) {
    await assert.rejects(
      service.loginUser({ email: 'sam@example.com', password: 'valid-password' }),
      (error) => {
        assert.ok(error instanceof LoginServiceError)
        assert.equal(error.code, 'INVALID_CREDENTIALS')
        assert.equal(error.message, 'Invalid email or password.')
        return true
      },
    )
  }
})

test('maps malformed login emails to the same generic invalid-credentials error', async () => {
  const malformedEmail = createTestLoginService()
  const incorrectPassword = createTestLoginService({
    passwordVerifier: async () => false,
  })
  const errors = []

  for (const [service, input] of [
    [malformedEmail.service, { email: 'not-an-email', password: 'valid-password' }],
    [incorrectPassword.service, { email: 'sam@example.com', password: 'wrong-password' }],
  ]) {
    await assert.rejects(service.loginUser(input), (error) => {
      errors.push({ code: error.code, message: error.message })
      return error instanceof LoginServiceError
    })
  }

  assert.deepEqual(errors, [
    { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' },
    { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password.' },
  ])
  assert.equal(malformedEmail.calls.length, 0)
})

test('maps invalid password input to generic invalid credentials', async () => {
  const { service } = createTestLoginService({
    passwordVerifier: async () => {
      throw new TypeError('Password must contain at least 8 characters.')
    },
  })

  await assert.rejects(
    service.loginUser({ email: 'sam@example.com', password: 'short' }),
    (error) => {
      assert.ok(error instanceof LoginServiceError)
      assert.equal(error.code, 'INVALID_CREDENTIALS')
      return true
    },
  )
})

test('propagates login database errors unchanged', async () => {
  const prismaError = new Error('Database unavailable')
  const { service } = createTestLoginService({
    findUser: async () => {
      throw prismaError
    },
  })

  await assert.rejects(
    service.loginUser({ email: 'sam@example.com', password: 'valid-password' }),
    (error) => error === prismaError,
  )
})
