import { Router } from 'express'
import {
  createAuthMiddleware,
  ACCESS_COOKIE_NAME,
  CSRF_COOKIE_NAME,
} from '../middleware/auth.middleware.js'
import { loginUser, registerUser } from '../services/auth.service.js'
import { createCsrfToken } from '../utils/csrf.js'
import { issueAccessToken, verifyAccessToken } from '../utils/jwt.js'

const SESSION_MAX_AGE_MS = 60 * 60 * 1000

function sessionCookieOptions(httpOnly) {
  return {
    httpOnly,
    maxAge: SESSION_MAX_AGE_MS,
    path: '/',
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
  }
}

export function createAuthRouter({
  register = registerUser,
  login = loginUser,
  issueToken = issueAccessToken,
  issueCsrfToken = createCsrfToken,
  clientOrigin = process.env.CLIENT_ORIGIN,
  tokenVerifier = verifyAccessToken,
  csrfTokenVerifier,
} = {}) {
  const middleware = createAuthMiddleware({
    clientOrigin,
    tokenVerifier,
    csrfTokenVerifier,
  })
  const router = Router()

  async function setSessionCookies(res, user) {
    const { token, jti } = await issueToken(user.id)
    const csrfToken = issueCsrfToken(jti)

    res.cookie(ACCESS_COOKIE_NAME, token, sessionCookieOptions(true))
    res.cookie(CSRF_COOKIE_NAME, csrfToken, sessionCookieOptions(false))
  }

  router.post('/register', middleware.requireOrigin, async (req, res) => {
    const user = await register(req.body)
    await setSessionCookies(res, user)
    res.status(201).json({ user })
  })

  router.post('/login', middleware.requireOrigin, async (req, res) => {
    const user = await login(req.body)
    await setSessionCookies(res, user)
    res.status(200).json({ user })
  })

  router.post(
    '/logout',
    middleware.requireAuthentication,
    middleware.requireCsrf,
    (req, res) => {
      const accessCookieOptions = sessionCookieOptions(true)
      const csrfCookieOptions = sessionCookieOptions(false)
      delete accessCookieOptions.maxAge
      delete csrfCookieOptions.maxAge
      res.clearCookie(ACCESS_COOKIE_NAME, accessCookieOptions)
      res.clearCookie(CSRF_COOKIE_NAME, csrfCookieOptions)
      res.status(204).end()
    },
  )

  return router
}
