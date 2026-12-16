import { prisma } from './prisma'

export type CountRow = { key: string | null; count: number }

export interface StatsRepository {
  countTicketsBy(field: 'status' | 'category' | 'priority'): Promise<CountRow[]>
}

class PrismaStatsRepository implements StatsRepository {
  async countTicketsBy(field: 'status' | 'category' | 'priority') {
    const rows = await prisma.ticket.groupBy({ by: [field], _count: { _all: true } })
    return rows.map((row) => ({ key: row[field], count: row._count._all }))
  }
}

export const statsRepository = new PrismaStatsRepository()
