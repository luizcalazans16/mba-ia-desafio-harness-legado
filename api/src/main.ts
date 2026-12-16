import { env } from './config/env'
import { createApp } from './http/app'
import { pingDatabase } from './repositories/prisma'
import { attachmentRepository } from './repositories/attachment-repository'
import { replyRepository } from './repositories/reply-repository'
import { statsRepository } from './repositories/stats-repository'
import { ticketRepository } from './repositories/ticket-repository'
import { userRepository } from './repositories/user-repository'
import { AuthService } from './services/auth-service'
import { AttachmentService } from './services/attachment-service'
import { StatsService } from './services/stats-service'
import { TicketService } from './services/ticket-service'

const ticketService = new TicketService(ticketRepository, replyRepository, userRepository)

const app = createApp({
  authService: new AuthService(userRepository),
  ticketService,
  attachmentService: new AttachmentService(attachmentRepository, ticketService, env.UPLOAD_DIR),
  statsService: new StatsService(statsRepository),
  checkDatabase: pingDatabase,
})

app.listen(env.PORT, () => {
  console.log(`API rodando na porta ${env.PORT}`)
})
