// Colunas disponíveis na lista de work items e como cada uma é exibida.
import { Badge, IdCell, Person, StateLabel, TimeAgo } from '@/components/ui'
import type { Zone } from '@/lib/zones'
import { asIdentity, isBlocked, typeIcon, type WorkItem } from '../lib'
import type { ViewKey } from './views'
import { AdoIcon } from '@/components/AdoIcon'

export interface WiColumn {
  key: string
  header: string
  width?: number
  align?: 'left' | 'right'
  sort: (w: WorkItem) => string | number | null | undefined
}

const f = (w: WorkItem, k: string) => w.fields[k]
const who = (w: WorkItem, k: string) => asIdentity(f(w, k))?.displayName ?? ''

export const WI_COLUMNS: WiColumn[] = [
  { key: 'id', header: 'ID', width: 80, align: 'right', sort: (w) => w.id },
  { key: 'title', header: 'Título', sort: (w) => f(w, 'System.Title') },
  { key: 'type', header: 'Tipo', width: 130, sort: (w) => f(w, 'System.WorkItemType') },
  { key: 'assigned', header: 'Atribuído a', width: 190, sort: (w) => who(w, 'System.AssignedTo') },
  { key: 'state', header: 'Estado', width: 130, sort: (w) => f(w, 'System.State') },
  { key: 'area', header: 'Caminho de área', width: 200, sort: (w) => f(w, 'System.AreaPath') },
  { key: 'iteration', header: 'Iteração', width: 180, sort: (w) => f(w, 'System.IterationPath') },
  { key: 'tags', header: 'Tags', width: 170, sort: (w) => f(w, 'System.Tags') },
  { key: 'comments', header: 'Comentários', width: 110, align: 'right', sort: (w) => Number(f(w, 'System.CommentCount') ?? 0) },
  { key: 'activity', header: 'Data da atividade', width: 150, sort: (w) => f(w, 'System.ChangedDate') },
  { key: 'created', header: 'Data de criação', width: 150, sort: (w) => f(w, 'System.CreatedDate') },
  { key: 'createdBy', header: 'Criado por', width: 170, sort: (w) => who(w, 'System.CreatedBy') },
  { key: 'changedBy', header: 'Alterado por', width: 170, sort: (w) => who(w, 'System.ChangedBy') },
  { key: 'priority', header: 'Prioridade', width: 100, align: 'right', sort: (w) => f(w, 'Microsoft.VSTS.Common.Priority') },
  { key: 'points', header: 'Pontos', width: 90, align: 'right', sort: (w) => f(w, 'Microsoft.VSTS.Scheduling.StoryPoints') },
  { key: 'remaining', header: 'Trabalho restante', width: 140, align: 'right', sort: (w) => f(w, 'Microsoft.VSTS.Scheduling.RemainingWork') }
]

export const columnByKey = (key: string) => WI_COLUMNS.find((c) => c.key === key)

/** Colunas padrão do portal. Na aba de criados a data exibida é a de criação. */
export const defaultColumns = (view: ViewKey): string[] => [
  'id',
  'title',
  'assigned',
  'state',
  'area',
  'tags',
  'comments',
  view === 'created' ? 'created' : 'activity'
]

/** Remove chaves que não existem mais e garante ao menos o título. */
export function sanitizeColumns(keys: string[] | undefined, view: ViewKey): string[] {
  const ok = (keys ?? []).filter((k, i, a) => columnByKey(k) && a.indexOf(k) === i)
  if (!ok.length) return defaultColumns(view)
  return ok.includes('title') ? ok : ['title', ...ok]
}

/** Texto puro da célula (cópia para a área de transferência). */
export function plainValue(key: string, w: WorkItem): string {
  switch (key) {
    case 'id':
      return String(w.id)
    case 'title':
      return String(f(w, 'System.Title') ?? '')
    case 'type':
      return String(f(w, 'System.WorkItemType') ?? '')
    case 'assigned':
      return who(w, 'System.AssignedTo')
    case 'state':
      return String(f(w, 'System.State') ?? '')
    case 'area':
      return String(f(w, 'System.AreaPath') ?? '')
    case 'iteration':
      return String(f(w, 'System.IterationPath') ?? '')
    case 'tags':
      return String(f(w, 'System.Tags') ?? '')
    case 'comments':
      return String(f(w, 'System.CommentCount') ?? 0)
    case 'activity':
      return String(f(w, 'System.ChangedDate') ?? '')
    case 'created':
      return String(f(w, 'System.CreatedDate') ?? '')
    case 'createdBy':
      return who(w, 'System.CreatedBy')
    case 'changedBy':
      return who(w, 'System.ChangedBy')
    case 'priority':
      return String(f(w, 'Microsoft.VSTS.Common.Priority') ?? '')
    case 'points':
      return String(f(w, 'Microsoft.VSTS.Scheduling.StoryPoints') ?? '')
    case 'remaining':
      return String(f(w, 'Microsoft.VSTS.Scheduling.RemainingWork') ?? '')
    default:
      return ''
  }
}

const muted = (s: unknown) => <span className="truncate text-[12px] text-muted">{s == null ? '' : String(s)}</span>

export function renderCell(key: string, w: WorkItem, zone: (w: WorkItem) => Zone) {
  switch (key) {
    case 'id':
      return <IdCell>#{w.id}</IdCell>
    case 'title': {
      const ico = typeIcon(f(w, 'System.WorkItemType'))
      return (
        <span className="flex min-w-0 items-center gap-2">
          <AdoIcon name={ico.icon} size={14} className="shrink-0" style={{ color: ico.color }} />
          <span className="truncate">{f(w, 'System.Title')}</span>
          {isBlocked(w.fields) && <StateLabel zone="fail">Bloqueado</StateLabel>}
        </span>
      )
    }
    case 'type':
      return <span className="text-muted">{f(w, 'System.WorkItemType')}</span>
    case 'assigned':
      return <Person identity={asIdentity(f(w, 'System.AssignedTo'))} />
    case 'state':
      return <StateLabel zone={zone(w)}>{f(w, 'System.State')}</StateLabel>
    case 'area':
      return muted(f(w, 'System.AreaPath'))
    case 'iteration':
      return muted(f(w, 'System.IterationPath'))
    case 'tags': {
      const tags = String(f(w, 'System.Tags') ?? '')
        .split(';')
        .map((t) => t.trim())
        .filter(Boolean)
      return (
        <span className="flex min-w-0 items-center gap-1 overflow-hidden">
          {tags.map((t) => (
            <Badge key={t}>{t}</Badge>
          ))}
        </span>
      )
    }
    case 'comments':
      return muted(f(w, 'System.CommentCount') ?? 0)
    case 'activity':
      return (
        <span className="text-[12px] text-muted">
          <TimeAgo date={f(w, 'System.ChangedDate')} />
        </span>
      )
    case 'created':
      return (
        <span className="text-[12px] text-muted">
          <TimeAgo date={f(w, 'System.CreatedDate')} />
        </span>
      )
    case 'createdBy':
      return <Person identity={asIdentity(f(w, 'System.CreatedBy'))} />
    case 'changedBy':
      return <Person identity={asIdentity(f(w, 'System.ChangedBy'))} />
    case 'priority':
      return muted(f(w, 'Microsoft.VSTS.Common.Priority'))
    case 'points':
      return muted(f(w, 'Microsoft.VSTS.Scheduling.StoryPoints'))
    case 'remaining':
      return muted(f(w, 'Microsoft.VSTS.Scheduling.RemainingWork'))
    default:
      return null
  }
}
