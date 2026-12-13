import 'dotenv/config'
import { hashPassword } from '../utils/password.js'

const DEMO_USER = {
  name: 'Sweety Demo',
  email: 'demo@sweety.example.test',
  password: 'Sweety-Demo-2026!',
}

const SAMPLE_READINGS = [
  { date: '2026-12-08', timeSlot: 'MORNING', value: 105 },
  { date: '2026-12-08', timeSlot: 'AFTER_BREAKFAST', value: 142 },
  { date: '2026-12-09', timeSlot: 'MORNING', value: 109 },
  { date: '2026-12-09', timeSlot: 'AFTER_LUNCH', value: 133 },
  { date: '2026-12-10', timeSlot: 'MORNING', value: 112 },
  { date: '2026-12-10', timeSlot: 'AFTER_DINNER', value: 126 },
  { date: '2026-12-11', timeSlot: 'MORNING', value: 101 },
  { date: '2026-12-12', timeSlot: 'MORNING', value: 117 },
  { date: '2026-12-12', timeSlot: 'AFTER_DINNER', value: 138 },
  { date: '2026-12-13', timeSlot: 'MORNING', value: 111 },
]

function assertSafeSeedTarget() {
  if (process.env.NODE_ENV !== 'development') {
    throw new Error('Demo seeding is allowed only when NODE_ENV=development.')
  }

  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is not set. Configure server/.env first.')
  }

  let databaseUrl
  try {
    databaseUrl = new URL(process.env.DATABASE_URL)
  } catch {
    throw new Error('DATABASE_URL must be a valid PostgreSQL URL.')
  }

  if (!['postgres:', 'postgresql:'].includes(databaseUrl.protocol)) {
    throw new Error('Demo seeding requires a PostgreSQL DATABASE_URL.')
  }

  if (!['localhost', '127.0.0.1'].includes(databaseUrl.hostname)) {
    throw new Error('Demo seeding is allowed only against a local PostgreSQL host.')
  }

  if (decodeURIComponent(databaseUrl.pathname.slice(1)) !== 'sweety_glucose') {
    throw new Error('Demo seeding is allowed only for the sweety_glucose database.')
  }
}

async function seedDemoData() {
  assertSafeSeedTarget()

  const { prisma } = await import('../config/prisma.js')
  try {
    const passwordHash = await hashPassword(DEMO_USER.password)
    const user = await prisma.user.upsert({
      where: { email: DEMO_USER.email },
      update: { name: DEMO_USER.name, passwordHash },
      create: {
        name: DEMO_USER.name,
        email: DEMO_USER.email,
        passwordHash,
      },
      select: { id: true },
    })

    const result = await prisma.glucoseReading.createMany({
      data: SAMPLE_READINGS.map(({ date, ...reading }) => ({
        ...reading,
        userId: user.id,
        readingDate: new Date(`${date}T00:00:00.000Z`),
      })),
      skipDuplicates: true,
    })

    console.log(`Demo user ready: ${DEMO_USER.email}`)
    console.log(`Added ${result.count} sample readings; existing readings were preserved.`)
  } finally {
    await prisma.$disconnect()
  }
}

seedDemoData().catch((error) => {
  console.error(`Demo seed failed: ${error.message}`)
  process.exitCode = 1
})
