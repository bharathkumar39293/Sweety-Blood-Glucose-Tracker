import express from 'express'
import cookieParser from 'cookie-parser'
import cors from 'cors'
import {
  LoginServiceError,
  RegistrationServiceError,
} from './services/auth.service.js'
import { ReadingServiceError } from './services/readings.service.js'
import { ReportServiceError } from './services/reports.service.js'
import { createAuthRouter } from './routes/auth.routes.js'
import { createReadingsRouter } from './routes/readings.routes.js'
import { createReportsRouter } from './routes/reports.routes.js'

const app = express()
const clientOrigin = process.env.CLIENT_ORIGIN

app.use(cors({
  origin: clientOrigin || false,
  credentials: true,
  allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
}))
app.use(express.json())
app.use(cookieParser())

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' })
})

app.use('/api/auth', createAuthRouter({ clientOrigin }))
app.use('/api/readings', createReadingsRouter({ clientOrigin }))
app.use('/api/reports', createReportsRouter({ clientOrigin }))

app.use((error, req, res, next) => {
  if (res.headersSent) {
    return next(error)
  }

  if (error instanceof RegistrationServiceError) {
    const status = error.code === 'EMAIL_ALREADY_REGISTERED' ? 409 : 400
    return res.status(status).json({ code: error.code, error: error.message })
  }

  if (error instanceof LoginServiceError) {
    return res.status(401).json({ code: error.code, error: error.message })
  }

  if (error instanceof ReadingServiceError) {
    const status = {
      DAILY_LIMIT: 400,
      READING_NOT_FOUND: 404,
      SLOT_ALREADY_EXISTS: 409,
    }[error.code] ?? 400
    return res.status(status).json({ code: error.code, error: error.message })
  }

  if (error instanceof ReportServiceError) {
    return res.status(400).json({ code: error.code, error: error.message })
  }

  if (error?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Invalid JSON request body.' })
  }

  console.error('Unhandled API error:', error)
  return res.status(500).json({ error: 'Internal server error.' })
})

export default app
