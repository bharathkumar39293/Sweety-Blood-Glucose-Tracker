import { prisma } from '../config/prisma.js'
import {
  hashPassword as defaultHashPassword,
  verifyPassword as defaultVerifyPassword,
} from '../utils/password.js'

const MAX_NAME_CODE_POINTS = 100
const MAX_EMAIL_LENGTH = 254
const EMAIL_PATTERN =
  /^[^\s@.]+(?:\.[^\s@.]+)*@(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}$/u
const PASSWORD_VALIDATION_MESSAGES = new Set([
  'Password must be a string.',
  'Password must contain at least 8 characters.',
  'Password must not exceed 72 UTF-8 bytes.',
])

export class RegistrationServiceError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'RegistrationServiceError'
    this.code = code
  }
}

export class LoginServiceError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'LoginServiceError'
    this.code = code
  }
}

function normalizeName(name) {
  if (typeof name !== 'string') {
    throw new RegistrationServiceError('INVALID_NAME', 'Name must be a non-empty string.')
  }

  const normalizedName = name.trim()
  const nameLength = Array.from(normalizedName).length

  if (nameLength === 0 || nameLength > MAX_NAME_CODE_POINTS) {
    throw new RegistrationServiceError(
      'INVALID_NAME',
      'Name must contain between 1 and 100 characters.',
    )
  }

  return normalizedName
}

function normalizeEmail(email) {
  if (typeof email !== 'string') {
    throw new RegistrationServiceError('INVALID_EMAIL', 'Please provide a valid email address.')
  }

  const normalizedEmail = email.trim().toLowerCase()

  if (
    normalizedEmail.length > MAX_EMAIL_LENGTH ||
    !EMAIL_PATTERN.test(normalizedEmail)
  ) {
    throw new RegistrationServiceError('INVALID_EMAIL', 'Please provide a valid email address.')
  }

  return normalizedEmail
}

function isEmailUniqueConstraintError(error) {
  if (error?.code !== 'P2002') {
    return false
  }

  const target = error.meta?.target
  return (
    error.meta?.modelName === 'User' ||
    target === 'email' ||
    target === 'User_email_key' ||
    (Array.isArray(target) && target.length === 1 && target[0] === 'email')
  )
}

export function createRegistrationService({
  prismaClient,
  passwordHasher = defaultHashPassword,
} = {}) {
  if (typeof prismaClient?.user?.create !== 'function') {
    throw new TypeError('A Prisma client with a user.create method is required.')
  }

  if (typeof passwordHasher !== 'function') {
    throw new TypeError('A password hashing function is required.')
  }

  async function registerUser(input) {
    if (input === null || typeof input !== 'object' || Array.isArray(input)) {
      throw new RegistrationServiceError(
        'INVALID_INPUT',
        'Registration details must be provided.',
      )
    }

    const name = normalizeName(input.name)
    const email = normalizeEmail(input.email)

    let passwordHash
    try {
      passwordHash = await passwordHasher(input.password)
    } catch (error) {
      if (error instanceof TypeError && PASSWORD_VALIDATION_MESSAGES.has(error.message)) {
        throw new RegistrationServiceError('INVALID_PASSWORD', error.message)
      }

      throw error
    }

    try {
      return await prismaClient.user.create({
        data: { name, email, passwordHash },
        select: { id: true, name: true, email: true },
      })
    } catch (error) {
      if (isEmailUniqueConstraintError(error)) {
        throw new RegistrationServiceError(
          'EMAIL_ALREADY_REGISTERED',
          'An account with this email already exists.',
        )
      }

      throw error
    }
  }

  return { registerUser }
}

export function createLoginService({
  prismaClient,
  passwordVerifier = defaultVerifyPassword,
} = {}) {
  if (typeof prismaClient?.user?.findUnique !== 'function') {
    throw new TypeError('A Prisma client with a user.findUnique method is required.')
  }

  if (typeof passwordVerifier !== 'function') {
    throw new TypeError('A password verification function is required.')
  }

  async function loginUser(input) {
    if (input === null || typeof input !== 'object' || Array.isArray(input)) {
      throw new LoginServiceError('INVALID_CREDENTIALS', 'Invalid email or password.')
    }

    let email
    try {
      email = normalizeEmail(input.email)
    } catch (error) {
      if (error instanceof RegistrationServiceError && error.code === 'INVALID_EMAIL') {
        throw new LoginServiceError('INVALID_CREDENTIALS', 'Invalid email or password.')
      }

      throw error
    }

    if (typeof input.password !== 'string') {
      throw new LoginServiceError('INVALID_CREDENTIALS', 'Invalid email or password.')
    }

    const user = await prismaClient.user.findUnique({
      where: { email },
      select: { id: true, name: true, email: true, passwordHash: true },
    })

    if (!user) {
      throw new LoginServiceError('INVALID_CREDENTIALS', 'Invalid email or password.')
    }

    let passwordMatches
    try {
      passwordMatches = await passwordVerifier(input.password, user.passwordHash)
    } catch (error) {
      if (error instanceof TypeError && PASSWORD_VALIDATION_MESSAGES.has(error.message)) {
        throw new LoginServiceError('INVALID_CREDENTIALS', 'Invalid email or password.')
      }

      throw error
    }

    if (!passwordMatches) {
      throw new LoginServiceError('INVALID_CREDENTIALS', 'Invalid email or password.')
    }

    return { id: user.id, name: user.name, email: user.email }
  }

  return { loginUser }
}

export const { registerUser } = createRegistrationService({ prismaClient: prisma })
export const { loginUser } = createLoginService({ prismaClient: prisma })
