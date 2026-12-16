import { describe, expect, it } from 'vitest'
import { StatsService } from './stats-service'
import { CountRow, StatsRepository } from '../repositories/stats-repository'

class FakeStatsRepository implements StatsRepository {
  constructor(private rows: Record<string, CountRow[]>) {}

  async countTicketsBy(field: 'status' | 'category' | 'priority') {
    return this.rows[field]
  }
}

describe('StatsService', () => {
  it('completa as chaves com zero e junta o que não foi triado', async () => {
    const service = new StatsService(
      new FakeStatsRepository({
        status: [{ key: 'open', count: 2 }],
        category: [
          { key: 'billing', count: 1 },
          { key: null, count: 1 },
        ],
        priority: [{ key: null, count: 2 }],
      }),
    )
    expect(await service.getStats()).toEqual({
      byStatus: { open: 2, in_progress: 0, resolved: 0 },
      byCategory: { billing: 1, technical: 0, account: 0, other: 0, untriaged: 1 },
      byPriority: { low: 0, medium: 0, high: 0, urgent: 0, untriaged: 2 },
    })
  })
})
