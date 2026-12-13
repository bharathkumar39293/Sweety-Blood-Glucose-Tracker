import { prisma } from '../config/prisma.js'

const REPORT_SELECT = {
  id: true,
  readingDate: true,
  timeSlot: true,
  value: true,
}
const TIME_SLOT_ORDER = new Map([
  ['MORNING', 0],
  ['AFTER_BREAKFAST', 1],
  ['AFTER_LUNCH', 2],
  ['AFTER_DINNER', 3],
])
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const MILLISECONDS_PER_DAY = 24 * 60 * 60 * 1000

export class ReportServiceError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'ReportServiceError'
    this.code = code
  }
}

function assertUserId(userId) {
  if (typeof userId !== 'string' || !UUID_PATTERN.test(userId)) {
    throw new TypeError('userId must be a UUID.')
  }
}

function dateToUtc(date) {
  if (typeof date !== 'string' || !DATE_PATTERN.test(date)) {
    throw new ReportServiceError('INVALID_REPORT_DATE', 'Please select a valid report date.')
  }

  const parsedDate = new Date(`${date}T00:00:00.000Z`)
  if (
    Number.isNaN(parsedDate.getTime()) ||
    parsedDate.toISOString().slice(0, 10) !== date
  ) {
    throw new ReportServiceError('INVALID_REPORT_DATE', 'Please select a valid report date.')
  }

  return parsedDate
}

function toDateString(date) {
  return date.toISOString().slice(0, 10)
}

function summarize(readings) {
  if (readings.length === 0) {
    return { highest: null, lowest: null, average: null, count: 0 }
  }

  const values = readings.map((reading) => reading.value)
  const total = values.reduce((sum, value) => sum + value, 0)
  return {
    highest: Math.max(...values),
    lowest: Math.min(...values),
    average: Number((total / values.length).toFixed(1)),
    count: values.length,
  }
}

function sortDailyReadings(readings) {
  return [...readings].sort((first, second) =>
    (TIME_SLOT_ORDER.get(first.timeSlot) ?? -1) -
    (TIME_SLOT_ORDER.get(second.timeSlot) ?? -1),
  )
}

function reportBounds(startDate, endDateInclusive) {
  const start = dateToUtc(startDate)
  const end = dateToUtc(endDateInclusive)
  return {
    gte: start,
    lt: new Date(end.getTime() + MILLISECONDS_PER_DAY),
  }
}

export function createReportsService({ prismaClient, now = () => new Date() } = {}) {
  const readings = prismaClient?.glucoseReading
  if (typeof readings?.findMany !== 'function') {
    throw new TypeError('A Prisma client with glucoseReading.findMany is required.')
  }
  if (typeof now !== 'function') {
    throw new TypeError('A current-time function is required.')
  }

  async function getReports(userId, requestedDate) {
    assertUserId(userId)

    const currentDate = toDateString(now())
    const dailyDate = requestedDate ?? currentDate
    const selectedDay = dateToUtc(dailyDate)
    if (dailyDate > currentDate) {
      throw new ReportServiceError(
        'INVALID_REPORT_DATE',
        'Report date cannot be in the future.',
      )
    }

    const currentDay = dateToUtc(currentDate)
    const monthStart = new Date(Date.UTC(
      currentDay.getUTCFullYear(),
      currentDay.getUTCMonth(),
      1,
    ))
    const previousMonthStart = new Date(Date.UTC(
      currentDay.getUTCFullYear(),
      currentDay.getUTCMonth() - 1,
      1,
    ))
    const previousMonthEnd = new Date(monthStart.getTime() - MILLISECONDS_PER_DAY)

    const dailyStartDate = toDateString(selectedDay)
    const dailyEndDate = dailyStartDate
    const monthToDateStart = toDateString(monthStart)
    const monthToDateEnd = currentDate
    const previousMonthStartDate = toDateString(previousMonthStart)
    const previousMonthEndDate = toDateString(previousMonthEnd)

    async function findRange(startDate, endDate) {
      return readings.findMany({
        where: {
          userId,
          readingDate: reportBounds(startDate, endDate),
        },
        orderBy: [{ readingDate: 'asc' }, { timeSlot: 'asc' }],
        select: REPORT_SELECT,
      })
    }

    const [dailyReadings, monthToDateReadings, previousMonthReadings] =
      await Promise.all([
        findRange(dailyStartDate, dailyEndDate),
        findRange(monthToDateStart, monthToDateEnd),
        findRange(previousMonthStartDate, previousMonthEndDate),
      ])

    return {
      daily: {
        startDate: dailyStartDate,
        endDate: dailyEndDate,
        ...summarize(dailyReadings),
        readings: sortDailyReadings(dailyReadings),
      },
      monthToDate: {
        startDate: monthToDateStart,
        endDate: monthToDateEnd,
        ...summarize(monthToDateReadings),
      },
      previousMonth: {
        startDate: previousMonthStartDate,
        endDate: previousMonthEndDate,
        ...summarize(previousMonthReadings),
      },
    }
  }

  return { getReports }
}

export const reportsService = createReportsService({ prismaClient: prisma })
