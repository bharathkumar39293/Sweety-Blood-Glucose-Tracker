import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getDashboardMetrics,
  getTrendData,
  sortReadings,
  validateReadingDraft,
} from './dashboard.js'

const readings = [
  { id: 'a', readingDate: '2026-10-14T00:00:00.000Z', timeSlot: 'MORNING', value: 100 },
  { id: 'b', readingDate: '2026-10-15T00:00:00.000Z', timeSlot: 'MORNING', value: 120 },
  { id: 'c', readingDate: '2026-10-15T00:00:00.000Z', timeSlot: 'AFTER_DINNER', value: 160 },
]

test('sorts readings by date and within-day slot order', () => {
  assert.deepEqual(sortReadings(readings).map(({ id }) => id), ['c', 'b', 'a'])
})

test('summarizes the latest reading and average without mutating input', () => {
  const originalOrder = readings.map(({ id }) => id)
  const metrics = getDashboardMetrics(readings)

  assert.equal(metrics.latest.id, 'c')
  assert.equal(metrics.average, 380 / 3)
  assert.equal(metrics.count, 3)
  assert.deepEqual(readings.map(({ id }) => id), originalOrder)
})

test('builds daily averages and limits the trend to the most recent dates', () => {
  const trend = getTrendData([
    ...readings,
    { id: 'd', readingDate: '2026-10-15T00:00:00.000Z', timeSlot: 'AFTER_LUNCH', value: 140 },
    { id: 'e', readingDate: '2026-10-16T00:00:00.000Z', timeSlot: 'MORNING', value: 110 },
  ], 2)

  assert.deepEqual(trend, [
    { date: '2026-10-15', average: 140 },
    { date: '2026-10-16', average: 110 },
  ])
})

test('validates required, bounded glucose values and future dates', () => {
  const base = { date: '2026-10-15', timeSlot: 'MORNING', value: '100' }
  assert.equal(
    validateReadingDraft({ ...base, value: '' }, [], null, '2026-10-15'),
    'Please enter a glucose value.',
  )
  assert.equal(
    validateReadingDraft({ ...base, value: '601' }, [], null, '2026-10-15'),
    'Value must be between 40 and 600 mg/dl.',
  )
  assert.equal(
    validateReadingDraft({ ...base, date: '2026-10-16' }, [], null, '2026-10-15'),
    'Date cannot be in the future.',
  )
})

test('validates duplicate slots and the four-reading daily limit', () => {
  const base = { date: '2026-10-15', timeSlot: 'AFTER_LUNCH', value: '100' }
  const withDuplicate = [
    ...readings,
    {
      id: 'd',
      readingDate: '2026-10-15T00:00:00.000Z',
      timeSlot: 'AFTER_LUNCH',
      value: 140,
    },
  ]
  assert.equal(
    validateReadingDraft(base, withDuplicate, null, '2026-10-15'),
    'You already have an After lunch reading for this date.',
  )
  const fullDay = [
    'MORNING',
    'AFTER_BREAKFAST',
    'AFTER_LUNCH',
    'AFTER_DINNER',
  ].map((timeSlot, index) => ({
    id: String(index),
    readingDate: '2026-10-15T00:00:00.000Z',
    timeSlot,
    value: 100,
  }))
  assert.equal(
    validateReadingDraft({ ...base, timeSlot: 'MORNING' }, fullDay, null, '2026-10-15'),
    'You can add only 4 readings per day.',
  )
  assert.equal(
    validateReadingDraft({ ...base, timeSlot: 'MORNING' }, fullDay, '0', '2026-10-15'),
    null,
  )
})
