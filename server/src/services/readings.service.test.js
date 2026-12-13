import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createReadingsService,
  ReadingServiceError,
} from './readings.service.js'

const USER_ID = '123e4567-e89b-42d3-a456-426614174000'
const OTHER_USER_ID = '123e4567-e89b-42d3-a456-426614174001'
const READING_ID = '123e4567-e89b-42d3-a456-426614174002'
const OTHER_READING_ID = '123e4567-e89b-42d3-a456-426614174003'
const TODAY = new Date().toISOString().slice(0, 10)

function createTestService(overrides = {}) {
  const calls = {
    count: [],
    create: [],
    deleteMany: [],
    findFirst: [],
    findMany: [],
    update: [],
  }
  const implementation = {
    async findMany(args) {
      calls.findMany.push(args)
      return overrides.findMany ? overrides.findMany(args) : []
    },
    async findFirst(args) {
      calls.findFirst.push(args)
      return overrides.findFirst ? overrides.findFirst(args) : null
    },
    async count(args) {
      calls.count.push(args)
      return overrides.count ? overrides.count(args) : 0
    },
    async create(args) {
      calls.create.push(args)
      if (overrides.create) {
        return overrides.create(args)
      }

      return {
        id: READING_ID,
        ...args.data,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      }
    },
    async update(args) {
      calls.update.push(args)
      return overrides.update
        ? overrides.update(args)
        : { id: READING_ID, ...args.data }
    },
    async deleteMany(args) {
      calls.deleteMany.push(args)
      return overrides.deleteMany ? overrides.deleteMany(args) : { count: 1 }
    },
  }
  const service = createReadingsService({
    prismaClient: { glucoseReading: implementation },
  })

  return { calls, service }
}

function assertServiceError(promise, code, message) {
  return assert.rejects(promise, (error) => {
    assert.ok(error instanceof ReadingServiceError)
    assert.equal(error.code, code)
    assert.equal(error.message, message)
    return true
  })
}

test('creates a reading for the authenticated user with a date-only UTC value', async () => {
  const { calls, service } = createTestService()
  await service.createReading(USER_ID, {
    date: TODAY,
    timeSlot: 'MORNING',
    value: 100,
  })

  assert.equal(calls.findFirst[0].where.userId, USER_ID)
  assert.equal(calls.findFirst[0].where.readingDate.toISOString(), `${TODAY}T00:00:00.000Z`)
  assert.deepEqual(calls.create[0].data, {
    userId: USER_ID,
    readingDate: new Date(`${TODAY}T00:00:00.000Z`),
    timeSlot: 'MORNING',
    value: 100,
  })
})

test('requires a value and accepts only whole numbers from 40 to 600', async () => {
  const { calls, service } = createTestService()

  await assertServiceError(
    service.createReading(USER_ID, { date: TODAY, timeSlot: 'MORNING' }),
    'VALUE_REQUIRED',
    'Please enter a glucose value.',
  )

  for (const value of [39, 601, 40.5, '100']) {
    await assertServiceError(
      service.createReading(USER_ID, { date: TODAY, timeSlot: 'MORNING', value }),
      'INVALID_VALUE',
      'Value must be between 40 and 600 mg/dl.',
    )
  }

  assert.equal(calls.create.length, 0)
})

test('rejects invalid and future dates', async () => {
  const { calls, service } = createTestService()
  const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10)

  for (const date of ['2026-02-30', '12/13/2026']) {
    await assertServiceError(
      service.createReading(USER_ID, { date, timeSlot: 'MORNING', value: 100 }),
      'INVALID_DATE',
      'Please provide a valid date.',
    )
  }

  await assertServiceError(
    service.createReading(USER_ID, { date: tomorrow, timeSlot: 'MORNING', value: 100 }),
    'FUTURE_DATE',
    'Date cannot be in the future.',
  )
  assert.equal(calls.create.length, 0)
})

test('rejects time slots outside the four supported values', async () => {
  const { service } = createTestService()

  await assertServiceError(
    service.createReading(USER_ID, { date: TODAY, timeSlot: 'BEDTIME', value: 100 }),
    'INVALID_TIME_SLOT',
    'Please select a valid time slot.',
  )
})

test('rejects duplicate slots with the slot-specific message', async () => {
  const { service } = createTestService({
    async findFirst() {
      return { id: OTHER_READING_ID }
    },
  })

  await assertServiceError(
    service.createReading(USER_ID, { date: TODAY, timeSlot: 'AFTER_LUNCH', value: 100 }),
    'SLOT_ALREADY_EXISTS',
    'You already have an After lunch reading for this date.',
  )
})

test('rejects creation after four readings for the same user and date', async () => {
  const { calls, service } = createTestService({
    async count() {
      return 4
    },
  })

  await assertServiceError(
    service.createReading(USER_ID, { date: TODAY, timeSlot: 'AFTER_DINNER', value: 100 }),
    'DAILY_LIMIT',
    'You can add only 4 readings per day.',
  )
  assert.equal(calls.findFirst.length, 0)
  assert.equal(calls.create.length, 0)
})

test('maps the database unique-slot constraint to a conflict error', async () => {
  const uniqueError = Object.assign(new Error('Unique constraint failed'), {
    code: 'P2002',
    meta: { target: ['userId', 'readingDate', 'timeSlot'] },
  })
  const { service } = createTestService({
    async create() {
      throw uniqueError
    },
  })

  await assertServiceError(
    service.createReading(USER_ID, { date: TODAY, timeSlot: 'MORNING', value: 100 }),
    'SLOT_ALREADY_EXISTS',
    'You already have a Morning (fasting) reading for this date.',
  )
})

test('lists and retrieves readings scoped to the authenticated user', async () => {
  const { calls, service } = createTestService({
    async findFirst() {
      return { id: READING_ID, readingDate: new Date(`${TODAY}T00:00:00.000Z`) }
    },
  })

  await service.listReadings(USER_ID)
  await service.getReading(USER_ID, READING_ID)

  assert.deepEqual(calls.findMany[0].where, { userId: USER_ID })
  assert.deepEqual(calls.findFirst[0].where, {
    id: READING_ID,
    userId: USER_ID,
  })
})

test('returns not found for a reading not owned by the authenticated user', async () => {
  const { calls, service } = createTestService()

  await assertServiceError(
    service.getReading(USER_ID, OTHER_READING_ID),
    'READING_NOT_FOUND',
    'Reading not found.',
  )
  assert.deepEqual(calls.findFirst[0].where, {
    id: OTHER_READING_ID,
    userId: USER_ID,
  })
})

test('updates only allowed fields and scopes the update to its owner', async () => {
  let lookupCount = 0
  const { calls, service } = createTestService({
    async findFirst() {
      lookupCount += 1
      return lookupCount === 1
        ? {
            id: READING_ID,
            readingDate: new Date(`${TODAY}T00:00:00.000Z`),
            timeSlot: 'MORNING',
          }
        : null
    },
  })

  await service.updateReading(USER_ID, READING_ID, { value: 145 })

  assert.deepEqual(calls.update[0], {
    where: { id: READING_ID, userId: USER_ID },
    data: { value: 145 },
    select: {
      id: true,
      readingDate: true,
      timeSlot: true,
      value: true,
      createdAt: true,
      updatedAt: true,
    },
  })
  assert.equal(calls.count[0].where.userId, USER_ID)
})

test('deletes only the authenticated user’s reading', async () => {
  const { calls, service } = createTestService()

  await service.deleteReading(USER_ID, READING_ID)
  assert.deepEqual(calls.deleteMany[0].where, {
    id: READING_ID,
    userId: USER_ID,
  })
})

test('does not allow a user to update or delete another user’s reading', async () => {
  const { calls, service } = createTestService({
    async deleteMany({ where }) {
      return {
        count: where.userId === USER_ID && where.id === READING_ID ? 1 : 0,
      }
    },
  })

  await assertServiceError(
    service.updateReading(USER_ID, OTHER_READING_ID, { value: 150 }),
    'READING_NOT_FOUND',
    'Reading not found.',
  )
  await assertServiceError(
    service.deleteReading(USER_ID, OTHER_READING_ID),
    'READING_NOT_FOUND',
    'Reading not found.',
  )

  assert.equal(calls.update.length, 0)
  assert.deepEqual(calls.deleteMany[0].where, {
    id: OTHER_READING_ID,
    userId: USER_ID,
  })
})
