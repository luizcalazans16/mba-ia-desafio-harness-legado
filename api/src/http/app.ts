import express from 'express'
import cors from 'cors'
import { env } from '../config/env'
import healthRoutes from './routes/health'
import authRoutes from './routes/auth'
import ticketRoutes from './routes/tickets'
import attachmentRoutes from './routes/attachments'
import statsRoutes from './routes/stats'
import { errorHandler, notFoundHandler } from './errors'
import { AuthService } from '../services/auth-service'
import { TicketService } from '../services/ticket-service'
import { AttachmentService } from '../services/attachment-service'
import { StatsService } from '../services/stats-service'

export type AppDeps = {
  authService: AuthService
  ticketService: TicketService
  attachmentService: AttachmentService
  statsService: StatsService
  checkDatabase: () => Promise<void>
}

// A camada http recebe os serviços prontos; quem conhece banco e repositórios é o main.ts.
export function createApp(deps: AppDeps) {
  const app = express()

  app.use(cors({ origin: env.CORS_ORIGIN }))
  app.use(express.json())

  app.use('/api/health', healthRoutes(deps.checkDatabase))
  app.use('/api/auth', authRoutes(deps.authService))
  app.use('/api/tickets', ticketRoutes(deps.ticketService, deps.attachmentService))
  app.use('/api/attachments', attachmentRoutes(deps.attachmentService))
  app.use('/api/stats', statsRoutes(deps.statsService))

  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
