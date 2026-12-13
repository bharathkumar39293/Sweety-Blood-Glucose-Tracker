import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createReportsService,
  ReportServiceError,
} from './reports.service.js'

const USER_ID = '123e4567-e89b-42d3-a456-426614174000'

function createTestService({ now, results = [[], [], []] }) {
  const calls = []
  let resultIndex = 0
  const service = createReportsService({
    prismaClient: {
      glucoseReading: {
        async findMany(args) {
          calls.push(args)
          return results[resultIndex++] ?? []
        },
      },
    },
    now: () => new Date(now),
  })

  return { calls, service }
}

function assertRange(call, userId, start, endExclusive) {
  assert.equal(call.where.userId, userId)
  assert.equal(call.where.readingDate.gte.toISOString(), `${start}T00:00:00.000Z`)
  assert.equal(call.where.readingDate.lt.toISOString(), `${endExclusive}T00:00:00.000Z`)
}

test('uses UTC day and month boundaries and scopes every query to the user', async () => {
  const { calls, service } = createTestService({
    now: '2026-03-01T00:30:00+05:30',
  })
  const reports = await service.getReports(USER_ID, '2026-02-28')

  assert.equal(reports.daily.startDate, '2026-02-28')
  assert.equal(reports.monthToDate.startDate, '2026-02-01')
  assert.equal(reports.monthToDate.endDate, '2026-02-28')
  assert.equal(reports.previousMonth.startDate, '2026-01-01')
  assert.equal(reports.previousMonth.endDate, '2026-01-31')
  assertRange(calls[0], USER_ID, '2026-02-28', '2026-03-01')
  assertRange(calls[1], USER_ID, '2026-02-01', '2026-03-01')
  assertRange(calls[2], USER_ID, '2026-01-01', '2026-02-01')
  assert.ok(calls.every((call) => call.where.userId === USER_ID))
})

test('includes the full leap-year previous month with an exclusive next-month boundary', async () => {
  const { calls, service } = createTestService({
    now: '2024-03-01T12:00:00.000Z',
  })
  const reports = await service.getReports(USER_ID, '2024-03-01')

  assert.equal(reports.previousMonth.startDate, '2024-02-01')
  assert.equal(reports.previousMonth.endDate, '2024-02-29')
  assertRange(calls[2], USER_ID, '2024-02-01', '2024-03-01')
})

test('calculates report metrics and orders daily readings by time slot', async () => {
  const dailyReadings = [
    { id: 'dinner', readingDate: new Date('2026-06-15T00:00:00.000Z'), timeSlot: 'AFTER_DINNER', value: 300 },
    { id: 'breakfast', readingDate: new Date('2026-06-15T00:00:00.000Z'), timeSlot: 'AFTER_BREAKFAST', value: 100 },
    { id: 'morning', readingDate: new Date('2026-06-15T00:00:00.000Z'), timeSlot: 'MORNING', value: 80 },
  ]
  const { service } = createTestService({
    now: '2026-06-15T12:00:00.000Z',
    results: [
      dailyReadings,
      [{ value: 80 }, { value: 100 }, { value: 109 }],
      [{ value: 40 }, { value: 600 }],
    ],
  })

  const reports = await service.getReports(USER_ID, '2026-06-15')
  assert.deepEqual(
    {
      highest: reports.daily.highest,
      lowest: reports.daily.lowest,
      average: reports.daily.average,
      count: reports.daily.count,
    },
    { highest: 300, lowest: 80, average: 160, count: 3 },
  )
  assert.deepEqual(
    reports.daily.readings.map((reading) => reading.id),
    ['morning', 'breakfast', 'dinner'],
  )
  assert.deepEqual(
    {
      highest: reports.monthToDate.highest,
      lowest: reports.monthToDate.lowest,
      average: reports.monthToDate.average,
      count: reports.monthToDate.count,
    },
    { highest: 109, lowest: 80, average: 96.3, count: 3 },
  )
  assert.deepEqual(
    {
      highest: reports.previousMonth.highest,
      lowest: reports.previousMonth.lowest,
      average: reports.previousMonth.average,
      count: reports.previousMonth.count,
    },
    { highest: 600, lowest: 40, average: 320, count: 2 },
  )
})

test('represents empty periods with null metrics and no daily readings', async () => {
  const { service } = createTestService({ now: '2026-06-15T12:00:00.000Z' })
  const reports = await service.getReports(USER_ID, '2026-06-15')

  for (const report of [
    reports.daily,
    reports.monthToDate,
    reports.previousMonth,
  ]) {
    assert.deepEqual(
      {
        highest: report.highest,
        lowest: report.lowest,
        average: report.average,
        count: report.count,
      },
      { highest: null, lowest: null, average: null, count: 0 },
    )
  }
  assert.deepEqual(reports.daily.readings, [])
})

test('rejects invalid and future selected dates before querying readings', async () => {
  const { calls, service } = createTestService({ now: '2026-06-15T12:00:00.000Z' })

  for (const date of ['2026-02-30', '06/15/2026', '2026-06-16']) {
    await assert.rejects(
      service.getReports(USER_ID, date),
      (error) => error instanceof ReportServiceError &&
        error.code === 'INVALID_REPORT_DATE',
    )
  }
  assert.deepEqual(calls, [])
})
