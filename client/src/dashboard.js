export const SUPPORTED_TIME_SLOTS = [
  'MORNING',
  'AFTER_BREAKFAST',
  'AFTER_LUNCH',
  'AFTER_DINNER',
]

const SLOT_ORDER = new Map(SUPPORTED_TIME_SLOTS.map((slot, index) => [slot, index]))
const SLOT_LABELS = new Map([
  ['MORNING', 'Morning (fasting)'],
  ['AFTER_BREAKFAST', 'After breakfast'],
  ['AFTER_LUNCH', 'After lunch'],
  ['AFTER_DINNER', 'After dinner'],
])

function dateOnly(reading) {
  return String(reading.readingDate).slice(0, 10)
}

export function todayUtc() {
  return new Date().toISOString().slice(0, 10)
}

export function sortReadings(readings) {
  return [...readings].sort((first, second) => {
    const dateDifference = dateOnly(second).localeCompare(dateOnly(first))
    if (dateDifference !== 0) return dateDifference
    return (SLOT_ORDER.get(second.timeSlot) ?? -1) -
      (SLOT_ORDER.get(first.timeSlot) ?? -1)
  })
}

export function getDashboardMetrics(readings) {
  const sortedReadings = sortReadings(readings)
  return {
    latest: sortedReadings[0] ?? null,
    average: sortedReadings.length
      ? sortedReadings.reduce((total, reading) => total + reading.value, 0) /
        sortedReadings.length
      : null,
    count: sortedReadings.length,
  }
}

export function getTrendData(readings, limit = 7) {
  const dailyReadings = new Map()
  for (const reading of readings) {
    const date = dateOnly(reading)
    const values = dailyReadings.get(date) ?? []
    values.push(reading.value)
    dailyReadings.set(date, values)
  }

  return [...dailyReadings.entries()]
    .sort(([firstDate], [secondDate]) => firstDate.localeCompare(secondDate))
    .slice(-limit)
    .map(([date, values]) => ({
      date,
      average: values.reduce((total, value) => total + value, 0) / values.length,
    }))
}

export function formatDate(date) {
  return new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00.000Z`))
}

export function validateReadingDraft(draft, readings, editingId = null, currentDate = todayUtc()) {
  if (draft.value === '' || draft.value === null || draft.value === undefined) {
    return 'Please enter a glucose value.'
  }
  const value = Number(draft.value)
  if (!Number.isInteger(value) || value < 40 || value > 600) {
    return 'Value must be between 40 and 600 mg/dl.'
  }

  if (
    typeof draft.date !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(draft.date) ||
    Number.isNaN(new Date(`${draft.date}T00:00:00.000Z`).getTime()) ||
    new Date(`${draft.date}T00:00:00.000Z`).toISOString().slice(0, 10) !== draft.date
  ) {
    return 'Please provide a valid date.'
  }
  if (draft.date > currentDate) {
    return 'Date cannot be in the future.'
  }

  if (!SLOT_ORDER.has(draft.timeSlot)) {
    return 'Please select a valid time slot.'
  }

  const otherReadings = readings.filter((reading) => reading.id !== editingId)
  const sameDateReadings = otherReadings.filter(
    (reading) => dateOnly(reading) === draft.date,
  )
  if (sameDateReadings.length >= 4) {
    return 'You can add only 4 readings per day.'
  }

  if (sameDateReadings.some((reading) => reading.timeSlot === draft.timeSlot)) {
    const label = SLOT_LABELS.get(draft.timeSlot)
    const article = /^[aeiou]/i.test(label) ? 'an' : 'a'
    return `You already have ${article} ${label} reading for this date.`
  }

  return null
}
