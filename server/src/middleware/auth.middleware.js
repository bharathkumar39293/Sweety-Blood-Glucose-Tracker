import { InvalidAccessTokenError, verifyAccessToken } from '../utils/jwt.js'
import {
  csrfTokensMatch,
  verifyCsrfToken,
} from '../utils/csrf.js'

export const ACCESS_COOKIE_NAME = 'access_token'
export const CSRF_COOKIE_NAME = 'csrf_token'
export const CSRF_HEADER_NAME = 'x-csrf-token'

export function createAuthMiddleware({
  clientOrigin = process.env.CLIENT_ORIGIN,
  tokenVerifier = verifyAccessToken,
  csrfTokenVerifier = verifyCsrfToken,
} = {}) {
  if (typeof clientOrigin !== 'string' || clientOrigin.length === 0) {
    throw new Error('CLIENT_ORIGIN must be configured.')
  }

  if (typeof tokenVerifier !== 'function' || typeof csrfTokenVerifier !== 'function') {
    throw new TypeError('Token verification functions are required.')
  }

  function requireOrigin(req, res, next) {
    if (req.get('origin') !== clientOrigin) {
      return res.status(403).json({ error: 'Origin not allowed.' })
    }

    return next()
  }

  async function requireAuthentication(req, res, next) {
    const token = req.cookies?.[ACCESS_COOKIE_NAME]
    if (typeof token !== 'string' || token.length === 0) {
      return res.status(401).json({ error: 'Authentication required.' })
    }

    try {
      const claims = await tokenVerifier(token)
      req.auth = { userId: claims.sub, jti: claims.jti }
      return next()
    } catch (error) {
      if (error instanceof InvalidAccessTokenError) {
        return res.status(401).json({ error: 'Authentication required.' })
      }

      return next(error)
    }
  }

  function requireCsrf(req, res, next) {
    if (req.get('origin') !== clientOrigin) {
      return res.status(403).json({ error: 'Origin not allowed.' })
    }

    if (typeof req.auth?.jti !== 'string') {
      return res.status(401).json({ error: 'Authentication required.' })
    }

    const cookieToken = req.cookies?.[CSRF_COOKIE_NAME]
    const headerToken = req.get(CSRF_HEADER_NAME)
    if (
      !csrfTokensMatch(cookieToken, headerToken) ||
      !csrfTokenVerifier(cookieToken, req.auth.jti)
    ) {
      return res.status(403).json({ error: 'CSRF validation failed.' })
    }

    return next()
  }

  return { requireAuthentication, requireCsrf, requireOrigin }
}
