import { prisma } from '../config/prisma.js'

const MAX_READINGS_PER_DAY = 4
const READING_SELECT = {
  id: true,
  readingDate: true,
  timeSlot: true,
  value: true,
  createdAt: true,
  updatedAt: true,
}
const TIME_SLOT_LABELS = new Map([
  ['MORNING', 'Morning (fasting)'],
  ['AFTER_BREAKFAST', 'After breakfast'],
  ['AFTER_LUNCH', 'After lunch'],
  ['AFTER_DINNER', 'After dinner'],
])
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export class ReadingServiceError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'ReadingServiceError'
    this.code = code
  }
}

function isUuid(value) {
  return typeof value === 'string' && UUID_PATTERN.test(value)
}

function assertUserId(userId) {
  if (!isUuid(userId)) {
    throw new TypeError('userId must be a UUID.')
  }
}

function parseReadingDate(date) {
  if (typeof date !== 'string' || !DATE_PATTERN.test(date)) {
    throw new ReadingServiceError('INVALID_DATE', 'Please provide a valid date.')
  }

  const parsedDate = new Date(`${date}T00:00:00.000Z`)
  if (
    Number.isNaN(parsedDate.getTime()) ||
    parsedDate.toISOString().slice(0, 10) !== date
  ) {
    throw new ReadingServiceError('INVALID_DATE', 'Please provide a valid date.')
  }

  if (date > new Date().toISOString().slice(0, 10)) {
    throw new ReadingServiceError('FUTURE_DATE', 'Date cannot be in the future.')
  }

  return parsedDate
}

function validateTimeSlot(timeSlot) {
  if (!TIME_SLOT_LABELS.has(timeSlot)) {
    throw new ReadingServiceError('INVALID_TIME_SLOT', 'Please select a valid time slot.')
  }

  return timeSlot
}

function validateValue(value) {
  if (value === undefined || value === null) {
    throw new ReadingServiceError('VALUE_REQUIRED', 'Please enter a glucose value.')
  }

  if (!Number.isInteger(value) || value < 40 || value > 600) {
    throw new ReadingServiceError(
      'INVALID_VALUE',
      'Value must be between 40 and 600 mg/dl.',
    )
  }

  return value
}

function assertObjectInput(input) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    throw new ReadingServiceError('INVALID_INPUT', 'Reading details must be provided.')
  }
}

function isTimeSlotUniqueConstraintError(error) {
  if (error?.code !== 'P2002') {
    return false
  }

  const target = error.meta?.target
  const fields = Array.isArray(target) ? target.join(' ') : target
  return (
    typeof fields === 'string' &&
    /userId/i.test(fields) &&
    /readingDate/i.test(fields) &&
    /timeSlot/i.test(fields)
  )
}

function throwDuplicateTimeSlot(timeSlot) {
  const label = TIME_SLOT_LABELS.get(timeSlot)
  const article = /^[aeiou]/i.test(label) ? 'an' : 'a'
  throw new ReadingServiceError(
    'SLOT_ALREADY_EXISTS',
    `You already have ${article} ${label} reading for this date.`,
  )
}

function handleUniqueConstraint(error, timeSlot) {
  if (isTimeSlotUniqueConstraintError(error)) {
    throwDuplicateTimeSlot(timeSlot)
  }

  throw error
}

function assertReadingId(readingId) {
  if (!isUuid(readingId)) {
    throw new ReadingServiceError('READING_NOT_FOUND', 'Reading not found.')
  }
}

export function createReadingsService({ prismaClient } = {}) {
  const readings = prismaClient?.glucoseReading
  if (
    typeof readings?.findMany !== 'function' ||
    typeof readings?.findFirst !== 'function' ||
    typeof readings?.count !== 'function' ||
    typeof readings?.create !== 'function' ||
    typeof readings?.update !== 'function' ||
    typeof readings?.deleteMany !== 'function'
  ) {
    throw new TypeError('A Prisma client with glucoseReading methods is required.')
  }

  async function listReadings(userId) {
    assertUserId(userId)
    return readings.findMany({
      where: { userId },
      orderBy: [{ readingDate: 'desc' }, { timeSlot: 'asc' }],
      select: READING_SELECT,
    })
  }

  async function getReading(userId, readingId) {
    assertUserId(userId)
    assertReadingId(readingId)

    const reading = await readings.findFirst({
      where: { id: readingId, userId },
      select: READING_SELECT,
    })
    if (!reading) {
      throw new ReadingServiceError('READING_NOT_FOUND', 'Reading not found.')
    }

    return reading
  }

  async function createReading(userId, input) {
    assertUserId(userId)
    assertObjectInput(input)

    const value = validateValue(input.value)
    const readingDate = parseReadingDate(input.date)
    const timeSlot = validateTimeSlot(input.timeSlot)

    const dailyCount = await readings.count({ where: { userId, readingDate } })
    if (dailyCount >= MAX_READINGS_PER_DAY) {
      throw new ReadingServiceError(
        'DAILY_LIMIT',
        'You can add only 4 readings per day.',
      )
    }

    const existing = await readings.findFirst({
      where: { userId, readingDate, timeSlot },
      select: { id: true },
    })
    if (existing) {
      throwDuplicateTimeSlot(timeSlot)
    }

    try {
      return await readings.create({
        data: { userId, readingDate, timeSlot, value },
        select: READING_SELECT,
      })
    } catch (error) {
      handleUniqueConstraint(error, timeSlot)
    }
  }

  async function updateReading(userId, readingId, input) {
    assertUserId(userId)
    assertReadingId(readingId)
    assertObjectInput(input)

    const allowedFields = new Set(['date', 'timeSlot', 'value'])
    const inputFields = Object.keys(input)
    if (
      inputFields.length === 0 ||
      inputFields.some((field) => !allowedFields.has(field))
    ) {
      throw new ReadingServiceError('INVALID_INPUT', 'Provide valid reading details to update.')
    }

    const current = await readings.findFirst({
      where: { id: readingId, userId },
      select: READING_SELECT,
    })
    if (!current) {
      throw new ReadingServiceError('READING_NOT_FOUND', 'Reading not found.')
    }

    const data = {}
    if (Object.hasOwn(input, 'date')) {
      data.readingDate = parseReadingDate(input.date)
    }
    if (Object.hasOwn(input, 'timeSlot')) {
      data.timeSlot = validateTimeSlot(input.timeSlot)
    }
    if (Object.hasOwn(input, 'value')) {
      data.value = validateValue(input.value)
    }

    const readingDate = data.readingDate ?? current.readingDate
    const timeSlot = data.timeSlot ?? current.timeSlot
    const otherReadingsCount = await readings.count({
      where: { id: { not: readingId }, userId, readingDate },
    })
    if (otherReadingsCount >= MAX_READINGS_PER_DAY) {
      throw new ReadingServiceError(
        'DAILY_LIMIT',
        'You can add only 4 readings per day.',
      )
    }

    const conflictingReading = await readings.findFirst({
      where: {
        id: { not: readingId },
        userId,
        readingDate,
        timeSlot,
      },
      select: { id: true },
    })
    if (conflictingReading) {
      throwDuplicateTimeSlot(timeSlot)
    }

    try {
      return await readings.update({
        where: { id: readingId, userId },
        data,
        select: READING_SELECT,
      })
    } catch (error) {
      handleUniqueConstraint(error, timeSlot)
    }
  }

  async function deleteReading(userId, readingId) {
    assertUserId(userId)
    assertReadingId(readingId)

    const result = await readings.deleteMany({
      where: { id: readingId, userId },
    })
    if (result.count === 0) {
      throw new ReadingServiceError('READING_NOT_FOUND', 'Reading not found.')
    }
  }

  return { createReading, deleteReading, getReading, listReadings, updateReading }
}

export const readingsService = createReadingsService({ prismaClient: prisma })
