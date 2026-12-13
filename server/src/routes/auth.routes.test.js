import assert from 'node:assert/strict'
import cookieParser from 'cookie-parser'
import express from 'express'
import test from 'node:test'
import { createAuthRouter } from './auth.routes.js'

const CLIENT_ORIGIN = 'http://localhost:5173'
const USER_ID = '123e4567-e89b-42d3-a456-426614174000'
const JTI = '123e4567-e89b-42d3-a456-426614174001'

async function withAuthServer(options, run) {
  const app = express()
  app.use(express.json())
  app.use(cookieParser())
  app.use('/api/auth', createAuthRouter({
    clientOrigin: CLIENT_ORIGIN,
    register: async () => ({ id: USER_ID, name: 'Sam', email: 'sam@example.com' }),
    login: async () => ({ id: USER_ID, name: 'Sam', email: 'sam@example.com' }),
    issueToken: async () => ({ token: 'test-access-token', jti: JTI }),
    issueCsrfToken: () => 'test-csrf-token',
    tokenVerifier: async () => ({ sub: USER_ID, jti: JTI }),
    csrfTokenVerifier: () => true,
    ...options,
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

test('registers a user, issues session cookies, and never returns the JWT', async () => {
  await withAuthServer({}, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: {
        origin: CLIENT_ORIGIN,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ name: 'Sam', email: 'sam@example.com', password: 'valid-password' }),
    })
    const payload = await response.json()
    const setCookies = response.headers.getSetCookie()

    assert.equal(response.status, 201)
    assert.deepEqual(payload.user, {
      id: USER_ID,
      name: 'Sam',
      email: 'sam@example.com',
    })
    assert.equal(JSON.stringify(payload).includes('test-access-token'), false)
    assert.equal(setCookies.length, 2)
    assert.match(setCookies.find((cookie) => cookie.startsWith('access_token=')), /HttpOnly/i)
    assert.match(setCookies.find((cookie) => cookie.startsWith('csrf_token=')), /SameSite=Lax/i)
    assert.doesNotMatch(
      setCookies.find((cookie) => cookie.startsWith('csrf_token=')),
      /HttpOnly/i,
    )
  })
})

test('rejects registration requests from a different Origin', async () => {
  let registrationCalled = false
  await withAuthServer({
    register: async () => {
      registrationCalled = true
      return { id: USER_ID, name: 'Sam', email: 'sam@example.com' }
    },
  }, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: {
        origin: 'https://untrusted.example',
        'content-type': 'application/json',
      },
      body: JSON.stringify({}),
    })

    assert.equal(response.status, 403)
    assert.equal(registrationCalled, false)
  })
})

test('logs in and issues a fresh authenticated session', async () => {
  let loginCalled = false
  await withAuthServer({
    login: async (input) => {
      loginCalled = input.email === 'sam@example.com'
      return { id: USER_ID, name: 'Sam', email: 'sam@example.com' }
    },
  }, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        origin: CLIENT_ORIGIN,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ email: 'sam@example.com', password: 'valid-password' }),
    })

    assert.equal(response.status, 200)
    assert.equal(loginCalled, true)
    assert.equal(response.headers.getSetCookie().length, 2)
  })
})

test('logout requires the authenticated CSRF cookie/header pair and clears both cookies', async () => {
  await withAuthServer({}, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: {
        origin: CLIENT_ORIGIN,
        cookie: 'access_token=test-access-token; csrf_token=test-csrf-token',
        'x-csrf-token': 'test-csrf-token',
      },
    })
    const setCookies = response.headers.getSetCookie()

    assert.equal(response.status, 204)
    assert.equal(setCookies.length, 2)
    assert.ok(setCookies.every((cookie) => /Expires=Thu, 01 Jan 1970/i.test(cookie)))
  })
})

test('rejects logout without a matching CSRF header', async () => {
  await withAuthServer({}, async (baseUrl) => {
    const response = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: {
        origin: CLIENT_ORIGIN,
        cookie: 'access_token=test-access-token; csrf_token=cookie-token',
        'x-csrf-token': 'different-header-token',
      },
    })

    assert.equal(response.status, 403)
    assert.deepEqual(await response.json(), { error: 'CSRF validation failed.' })
  })
})
