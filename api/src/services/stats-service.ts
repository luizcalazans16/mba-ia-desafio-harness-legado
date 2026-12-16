import { CountRow, StatsRepository } from '../repositories/stats-repository'

function tally(rows: CountRow[], keys: string[], untriaged: boolean) {
  const result: Record<string, number> = Object.fromEntries(keys.map((k) => [k, 0]))
  if (untriaged) result.untriaged = 0
  for (const row of rows) result[row.key || 'untriaged'] = row.count
  return result
}

export class StatsService {
  constructor(private stats: StatsRepository) {}

  async getStats() {
    const [statusRows, categoryRows, priorityRows] = await Promise.all([
      this.stats.countTicketsBy('status'),
      this.stats.countTicketsBy('category'),
      this.stats.countTicketsBy('priority'),
    ])
    return {
      byStatus: tally(statusRows, ['open', 'in_progress', 'resolved'], false),
      byCategory: tally(categoryRows, ['billing', 'technical', 'account', 'other'], true),
      byPriority: tally(priorityRows, ['low', 'medium', 'high', 'urgent'], true),
    }
  }
}
