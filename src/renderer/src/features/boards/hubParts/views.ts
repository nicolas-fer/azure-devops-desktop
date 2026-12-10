// Abas do hub Work items, na ordem do portal, e a WIQL de cada uma.
export type ViewKey = 'mine' | 'following' | 'mentioned' | 'activity' | 'teams' | 'updated' | 'completed' | 'created'

export const VIEWS: { key: ViewKey; label: string }[] = [
  { key: 'mine', label: 'Atribuídos a mim' },
  { key: 'following', label: 'Seguindo' },
  { key: 'mentioned', label: 'Mencionado' },
  { key: 'activity', label: 'Minha atividade' },
  { key: 'teams', label: 'Meus times' },
  { key: 'updated', label: 'Recentemente atualizados' },
  { key: 'completed', label: 'Recentemente concluídos' },
  { key: 'created', label: 'Recentemente criados' }
]

export interface WiqlCtx {
  /** Cláusula de áreas dos meus times (undefined enquanto carrega). */
  teamsClause?: string | null
  /** Estados da categoria Concluído de todos os tipos (null enquanto carrega). */
  doneStates: string[] | null
}

const CHANGED = '[System.ChangedDate] DESC'

/** WIQL da aba; null quando ainda faltam dados para montá-la. */
export function buildWiql(view: ViewKey, ctx: WiqlCtx): string | null {
  let where: string
  let order = CHANGED
  switch (view) {
    case 'mine':
      where = '[System.AssignedTo] = @Me'
      break
    case 'following':
      where = '[System.Id] IN (@Follows)'
      break
    case 'mentioned':
      where = '[System.Id] IN (@RecentMentions)'
      break
    case 'activity':
      where = '[System.Id] IN (@MyRecentActivity)'
      break
    case 'teams':
      if (ctx.teamsClause === undefined) return null
      where = ctx.teamsClause ?? '[System.Id] = 0'
      break
    case 'updated':
      where = '[System.Id] IN (@RecentProjectActivity)'
      break
    case 'completed': {
      if (!ctx.doneStates) return null
      const states = (ctx.doneStates.length ? ctx.doneStates : ['Done', 'Closed']).map((s) => `'${s.replace(/'/g, "''")}'`).join(', ')
      where = `[System.State] IN (${states}) AND [System.ChangedDate] >= @Today - 30`
      break
    }
    case 'created':
      where = '[System.CreatedDate] >= @Today - 30'
      order = '[System.CreatedDate] DESC'
      break
  }
  return `SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND ${where} ORDER BY ${order}`
}
