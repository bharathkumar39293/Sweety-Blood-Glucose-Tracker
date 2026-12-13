import assert from 'node:assert/strict'
import cookieParser from 'cookie-parser'
import express from 'express'
import test from 'node:test'
import { createReadingsRouter } from './readings.routes.js'

const CLIENT_ORIGIN = 'http://localhost:5173'
const USER_ID = '123e4567-e89b-42d3-a456-426614174000'
const JTI = '123e4567-e89b-42d3-a456-426614174001'
const READING_ID = '123e4567-e89b-42d3-a456-426614174002'
const CSRF_TOKEN = 'valid-csrf-token'
const TODAY = new Date().toISOString().slice(0, 10)

async function withReadingsServer(service, run) {
  const app = express()
  app.use(express.json())
  app.use(cookieParser())
  app.use('/api/readings', createReadingsRouter({
    service,
    clientOrigin: CLIENT_ORIGIN,
    tokenVerifier: async () => ({ sub: USER_ID, jti: JTI }),
    csrfTokenVerifier: (token, jti) => token === CSRF_TOKEN && jti === JTI,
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

function createService() {
  const calls = []
  return {
    calls,
    service: {
      async listReadings(userId) {
        calls.push(['listReadings', userId])
        return [{ id: READING_ID, value: 100 }]
      },
      async getReading(userId, readingId) {
        calls.push(['getReading', userId, readingId])
        return { id: readingId, value: 100 }
      },
      async createReading(userId, input) {
        calls.push(['createReading', userId, input])
        return { id: READING_ID, ...input }
      },
      async updateReading(userId, readingId, input) {
        calls.push(['updateReading', userId, readingId, input])
        return { id: readingId, ...input }
      },
      async deleteReading(userId, readingId) {
        calls.push(['deleteReading', userId, readingId])
      },
    },
  }
}

test('lists and retrieves readings for the authenticated user', async () => {
  const { calls, service } = createService()
  await withReadingsServer(service, async (baseUrl) => {
    const listResponse = await fetch(`${baseUrl}/api/readings`, {
      headers: { cookie: 'access_token=valid-token' },
    })
    const listPayload = await listResponse.json()
    const itemResponse = await fetch(`${baseUrl}/api/readings/${READING_ID}`, {
      headers: { cookie: 'access_token=valid-token' },
    })
    const itemPayload = await itemResponse.json()

    assert.equal(listResponse.status, 200)
    assert.equal(itemResponse.status, 200)
    assert.deepEqual(listPayload.readings, [{ id: READING_ID, value: 100 }])
    assert.deepEqual(itemPayload.reading, { id: READING_ID, value: 100 })
    assert.deepEqual(calls, [
      ['listReadings', USER_ID],
      ['getReading', USER_ID, READING_ID],
    ])
  })
})

test('requires authentication before reading access', async () => {
  const { service } = createService()
  await withReadingsServer(service, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/readings`)

    assert.equal(response.status, 401)
    assert.deepEqual(await response.json(), { error: 'Authentication required.' })
  })
})

test('creates a reading only with authentication and a valid CSRF cookie/header pair', async () => {
  const { calls, service } = createService()
  await withReadingsServer(service, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/readings`, {
      method: 'POST',
      headers: {
        origin: CLIENT_ORIGIN,
        cookie: `access_token=valid-token; csrf_token=${CSRF_TOKEN}`,
        'content-type': 'application/json',
        'x-csrf-token': CSRF_TOKEN,
      },
      body: JSON.stringify({ date: TODAY, timeSlot: 'MORNING', value: 100 }),
    })
    const payload = await response.json()

    assert.equal(response.status, 201)
    assert.equal(payload.reading.id, READING_ID)
    assert.equal(calls[0][0], 'createReading')
    assert.equal(calls[0][1], USER_ID)
  })
})

test('requires CSRF protection for every authenticated state-changing method', async () => {
  const { calls, service } = createService()
  await withReadingsServer(service, async (baseUrl) => {
    const requests = [
      { method: 'POST', path: '/api/readings', body: { date: TODAY } },
      { method: 'PATCH', path: `/api/readings/${READING_ID}`, body: { value: 120 } },
      { method: 'DELETE', path: `/api/readings/${READING_ID}` },
    ]

    for (const request of requests) {
      const response = await fetch(`${baseUrl}${request.path}`, {
        method: request.method,
        headers: {
          origin: CLIENT_ORIGIN,
          cookie: 'access_token=valid-token; csrf_token=cookie-token',
          'content-type': 'application/json',
        },
        body: request.body ? JSON.stringify(request.body) : undefined,
      })

      assert.equal(response.status, 403)
      assert.deepEqual(await response.json(), { error: 'CSRF validation failed.' })
    }

    assert.deepEqual(calls, [])
  })
})

test('updates and deletes a reading with a valid CSRF token', async () => {
  const { calls, service } = createService()
  await withReadingsServer(service, async (baseUrl) => {
    const headers = {
      origin: CLIENT_ORIGIN,
      cookie: `access_token=valid-token; csrf_token=${CSRF_TOKEN}`,
      'content-type': 'application/json',
      'x-csrf-token': CSRF_TOKEN,
    }
    const updateResponse = await fetch(`${baseUrl}/api/readings/${READING_ID}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ value: 150 }),
    })
    const updatePayload = await updateResponse.json()
    const deleteResponse = await fetch(`${baseUrl}/api/readings/${READING_ID}`, {
      method: 'DELETE',
      headers,
    })

    assert.equal(updateResponse.status, 200)
    assert.deepEqual(updatePayload.reading, { id: READING_ID, value: 150 })
    assert.equal(deleteResponse.status, 204)
    assert.deepEqual(calls.map(([method]) => method), ['updateReading', 'deleteReading'])
    assert.ok(calls.every(([, userId]) => userId === USER_ID))
  })
})

test('rejects state-changing requests with an unexpected Origin', async () => {
  const { calls, service } = createService()
  await withReadingsServer(service, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/readings`, {
      method: 'POST',
      headers: {
        origin: 'https://untrusted.example',
        cookie: `access_token=valid-token; csrf_token=${CSRF_TOKEN}`,
        'content-type': 'application/json',
        'x-csrf-token': CSRF_TOKEN,
      },
      body: JSON.stringify({ date: TODAY, timeSlot: 'MORNING', value: 100 }),
    })

    assert.equal(response.status, 403)
    assert.deepEqual(await response.json(), { error: 'Origin not allowed.' })
    assert.deepEqual(calls, [])
  })
})
