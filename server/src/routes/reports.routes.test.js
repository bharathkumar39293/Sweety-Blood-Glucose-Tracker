import assert from 'node:assert/strict'
import cookieParser from 'cookie-parser'
import express from 'express'
import test from 'node:test'
import { createReportsRouter } from './reports.routes.js'

const CLIENT_ORIGIN = 'http://localhost:5173'
const USER_ID = '123e4567-e89b-42d3-a456-426614174000'
const JTI = '123e4567-e89b-42d3-a456-426614174001'

async function withReportsServer(service, run) {
  const app = express()
  app.use(cookieParser())
  app.use('/api/reports', createReportsRouter({
    service,
    clientOrigin: CLIENT_ORIGIN,
    tokenVerifier: async () => ({ sub: USER_ID, jti: JTI }),
    csrfTokenVerifier: () => true,
  }))

  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
  })

  try {
    await run(`http://127.0.0.1:${server.address().port}`)
  } finally {
    server.closeAllConnections()
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve())
    })
  }
}

test('requires authentication and scopes report service calls to the JWT user', async () => {
  const calls = []
  const service = {
    async getReports(userId, date) {
      calls.push({ userId, date })
      return { daily: { count: 0 }, monthToDate: { count: 0 }, previousMonth: { count: 0 } }
    },
  }

  await withReportsServer(service, async (baseUrl) => {
    const unauthenticatedResponse = await fetch(`${baseUrl}/api/reports?date=2026-06-15`)
    assert.equal(unauthenticatedResponse.status, 401)
    assert.deepEqual(calls, [])

    const response = await fetch(`${baseUrl}/api/reports?date=2026-06-15`, {
      headers: { cookie: 'access_token=valid-token' },
    })

    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), {
      reports: {
        daily: { count: 0 },
        monthToDate: { count: 0 },
        previousMonth: { count: 0 },
      },
    })
    assert.deepEqual(calls, [{ userId: USER_ID, date: '2026-06-15' }])
  })
})
