import { Router } from 'express'
import { createAuthMiddleware } from '../middleware/auth.middleware.js'
import { reportsService } from '../services/reports.service.js'

export function createReportsRouter({
  service = reportsService,
  clientOrigin = process.env.CLIENT_ORIGIN,
  tokenVerifier,
  csrfTokenVerifier,
} = {}) {
  const middleware = createAuthMiddleware({
    clientOrigin,
    tokenVerifier,
    csrfTokenVerifier,
  })
  const router = Router()

  router.get('/', middleware.requireAuthentication, async (req, res) => {
    const reports = await service.getReports(req.auth.userId, req.query.date)
    res.json({ reports })
  })

  return router
}
