import { Router } from 'express'
import { createAuthMiddleware } from '../middleware/auth.middleware.js'
import { readingsService } from '../services/readings.service.js'

export function createReadingsRouter({
  service = readingsService,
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
    const readings = await service.listReadings(req.auth.userId)
    res.json({ readings })
  })

  router.get('/:id', middleware.requireAuthentication, async (req, res) => {
    const reading = await service.getReading(req.auth.userId, req.params.id)
    res.json({ reading })
  })

  router.post(
    '/',
    middleware.requireAuthentication,
    middleware.requireCsrf,
    async (req, res) => {
      const reading = await service.createReading(req.auth.userId, req.body)
      res.status(201).json({ reading })
    },
  )

  router.patch(
    '/:id',
    middleware.requireAuthentication,
    middleware.requireCsrf,
    async (req, res) => {
      const reading = await service.updateReading(
        req.auth.userId,
        req.params.id,
        req.body,
      )
      res.json({ reading })
    },
  )

  router.delete(
    '/:id',
    middleware.requireAuthentication,
    middleware.requireCsrf,
    async (req, res) => {
      await service.deleteReading(req.auth.userId, req.params.id)
      res.status(204).end()
    },
  )

  return router
}
