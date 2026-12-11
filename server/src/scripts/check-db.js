import 'dotenv/config'

let prisma

try {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is not set. Copy .env.example to .env and configure it.')
  }

  const prismaModule = await import('../config/prisma.js')
  prisma = prismaModule.prisma

  await prisma.$connect()
  await prisma.$queryRaw`SELECT 1`
  console.log('Database connection successful.')
} catch (error) {
  console.error(`Database connection failed: ${error.message}`)
  process.exitCode = 1
} finally {
  if (prisma) {
    await prisma.$disconnect()
  }
}
