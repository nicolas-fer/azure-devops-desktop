import { useMemo, useRef, useState, type MouseEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import {
  Empty,
  ErrorBox,
  IdCell,
  Input,
  Loading,
  Person,
  Section,
  Select,
  StateLabel,
  Table,
  TimeAgo,
  Toolbar,
  cx,
  type Column
} from '@/components/ui'
import { seg } from '@/lib/api'
import { useMe, useProjects } from '@/lib/context'
import { workItemZone } from '@/lib/zones'
import { useTabs } from '@/tabs/context'
import { asIdentity, typeIcon, type WorkItem } from '@/features/boards/lib'
import { fetchMyWorkItems, type MyWorkItemPivot } from './api'

const PIVOTS: { key: MyWorkItemPivot; label: string }[] = [
  { key: 'assigned', label: 'Atribuídos a mim' },
  { key: 'following', label: 'Seguindo' },
  { key: 'mentioned', label: 'Mencionado' },
  { key: 'activity', label: 'Minha atividade' }
]

export function MyWorkItemsTab({ org }: { org: string }) {
  const navigate = useNavigate()
  const { openTab } = useTabs()
  const me = useMe(org)
  const projects = useProjects(org)
  const [pivot, setPivot] = useState<MyWorkItemPivot>('assigned')
  const [projectFilter, setProjectFilter] = useState('')
  const [text, setText] = useState('')
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(null)
  const ctrlRef = useRef(false)

  const query = useQuery({
    queryKey: ['home', org, 'my-work-items', pivot, me.data?.displayName ?? ''],
    enabled: !!org,
    queryFn: () => fetchMyWorkItems(org, pivot, me.data?.displayName)
  })

  const items = query.data ?? []
  const filtered = useMemo(() => {
    const q = text.trim().toLowerCase()
    return items.filter((w) => {
      const proj = String(w.fields['System.TeamProject'] ?? '')
      if (projectFilter && proj !== projectFilter) return false
      if (!q) return true
      const id = String(w.id)
      const title = String(w.fields['System.Title'] ?? '').toLowerCase()
      const state = String(w.fields['System.State'] ?? '').toLowerCase()
      const type = String(w.fields['System.WorkItemType'] ?? '').toLowerCase()
      return id.includes(q) || title.includes(q) || state.includes(q) || type.includes(q) || proj.toLowerCase().includes(q)
    })
  }, [items, projectFilter, text])

  const openItem = (w: WorkItem, newTab = false) => {
    const proj = String(w.fields['System.TeamProject'] ?? '')
    if (!proj) return
    const route = `/${org}/${seg(proj)}/boards/workitems/${w.id}`
    if (newTab) openTab(route, { background: true })
    else navigate(route)
  }

  const remember = (e: MouseEvent) => {
    ctrlRef.current = e.ctrlKey || e.metaKey
  }
  const middleGuard = (e: MouseEvent) => {
    if (e.button === 1) e.preventDefault()
  }

  const columns: Column<WorkItem>[] = [
    {
      key: 'id',
      header: 'ID',
      align: 'right',
      width: 72,
      sortValue: (w) => w.id,
      render: (w) => <IdCell>#{w.id}</IdCell>
    },
    {
      key: 'title',
      header: 'Título',
      sortValue: (w) => String(w.fields['System.Title'] ?? ''),
      render: (w) => {
        const type = String(w.fields['System.WorkItemType'] ?? '')
        const { icon: Icon, color } = typeIcon(type)
        return (
          <span className="flex min-w-0 items-center gap-2">
            <span title={type} className="shrink-0">
              <Icon className="size-4" style={{ color }} />
            </span>
            <span className="truncate font-medium">{String(w.fields['System.Title'] ?? '')}</span>
          </span>
        )
      }
    },
    {
      key: 'project',
      header: 'Projeto',
      width: 160,
      sortValue: (w) => String(w.fields['System.TeamProject'] ?? ''),
      render: (w) => <span className="block truncate text-muted">{String(w.fields['System.TeamProject'] ?? '—')}</span>
    },
    {
      key: 'state',
      header: 'Estado',
      width: 140,
      sortValue: (w) => String(w.fields['System.State'] ?? ''),
      render: (w) => {
        const state = String(w.fields['System.State'] ?? '')
        const zone = workItemZone(undefined, state)
        return <StateLabel zone={zone}>{state || '—'}</StateLabel>
      }
    },
    {
      key: 'assigned',
      header: 'Atribuído a',
      width: 170,
      sortValue: (w) => asIdentity(w.fields['System.AssignedTo'])?.displayName ?? '',
      render: (w) => <Person identity={asIdentity(w.fields['System.AssignedTo'])} size={18} />
    },
    {
      key: 'changed',
      header: 'Atualizado',
      width: 140,
      sortValue: (w) => String(w.fields['System.ChangedDate'] ?? ''),
      render: (w) => (
        <span className="text-muted">
          <TimeAgo date={w.fields['System.ChangedDate'] as string | undefined} />
        </span>
      )
    }
  ]

  const projectNames = useMemo(() => {
    const fromItems = new Set(items.map((w) => String(w.fields['System.TeamProject'] ?? '')).filter(Boolean))
    const fromOrg = new Set((projects.data ?? []).map((p) => p.name))
    return [...new Set([...fromItems, ...fromOrg])].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }, [items, projects.data])

  return (
    <>
      <Toolbar className="bg-surface">
        <div className="flex flex-wrap items-center gap-1 rounded-sm border border-border bg-bg p-0.5">
          {PIVOTS.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => setPivot(p.key)}
              className={cx(
                'h-6 rounded-sm px-2.5 text-[12px] font-medium transition-colors',
                pivot === p.key ? 'bg-surface font-semibold text-fg shadow-2xs' : 'text-muted hover:text-fg'
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div className="relative w-60">
          <AdoIcon name="Search" size={16} className="absolute top-1.5 left-2 text-muted" />
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Filtrar work items" aria-label="Filtrar work items" className="pl-8" />
        </div>
        <Select value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)} aria-label="Filtrar por projeto">
          <option value="">Todos os projetos</option>
          {projectNames.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </Select>
      </Toolbar>

      <div className="p-6">
        {query.isLoading ? (
          <Loading label="Carregando work items…" />
        ) : query.isError ? (
          <ErrorBox error={query.error} onRetry={() => query.refetch()} />
        ) : filtered.length === 0 ? (
          <Empty title="Nenhum work item encontrado" />
        ) : (
          <Section title={`Work items · ${filtered.length}`}>
            <div
              onMouseDown={middleGuard}
              onClickCapture={remember}
              onAuxClick={(e) => {
                if (e.button !== 1) return
                const idText = (e.target as HTMLElement).closest('tr')?.querySelector('.narrow')?.textContent?.replace(/^#/, '')
                const w = filtered.find((x) => String(x.id) === idText)
                if (w) openItem(w, true)
              }}
            >
              <Table
                persistKey="home.myWorkItems"
                rows={filtered}
                rowKey={(w) => w.id}
                zone={(w) => workItemZone(undefined, String(w.fields['System.State'] ?? ''))}
                mine={() => pivot === 'assigned'}
                sort={sort}
                onSortChange={setSort}
                onRowClick={(w) => openItem(w, ctrlRef.current)}
                columns={columns}
              />
            </div>
          </Section>
        )}
      </div>
    </>
  )
}
