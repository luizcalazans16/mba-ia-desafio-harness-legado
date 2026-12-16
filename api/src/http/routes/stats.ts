import { Router } from 'express'
import { requireAuth, requireRole } from '../middlewares/auth'
import { StatsService } from '../../services/stats-service'

export default function statsRoutes(statsService: StatsService) {
  const router = Router()

  router.get('/', requireAuth, requireRole('admin'), async (_req, res, next) => {
    try {
      res.json(await statsService.getStats())
    } catch (err) {
      next(err)
    }
  })

  return router
}
