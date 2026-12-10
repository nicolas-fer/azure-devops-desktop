import { useMemo, useRef, useState, type MouseEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import {
  Badge,
  Code,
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
import { prZone } from '@/lib/zones'
import { useTabs } from '@/tabs/context'
import { shortRef, type GitPullRequest } from '@/features/repos/repoApi'
import { fetchMyPullRequests, type MyPrPivot } from './api'

const PIVOTS: { key: MyPrPivot; label: string }[] = [
  { key: 'created', label: 'Criadas por mim' },
  { key: 'assigned', label: 'Atribuídas a mim' }
]

const statusLabel = (p: GitPullRequest) => {
  if (p.mergeStatus === 'conflicts') return 'Conflitos'
  if (p.mergeStatus === 'rejectedByPolicy') return 'Bloqueado'
  if (p.isDraft) return 'Rascunho'
  return 'Ativo'
}

export function MyPullRequestsTab({ org }: { org: string }) {
  const navigate = useNavigate()
  const { openTab } = useTabs()
  const me = useMe(org)
  const projects = useProjects(org)
  const [pivot, setPivot] = useState<MyPrPivot>('created')
  const [projectFilter, setProjectFilter] = useState('')
  const [text, setText] = useState('')
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>(null)
  const ctrlRef = useRef(false)

  const meId = me.data?.id ?? ''
  const query = useQuery({
    queryKey: ['home', org, 'my-prs', pivot, meId],
    enabled: !!org && !!meId,
    queryFn: () => fetchMyPullRequests(org, pivot, meId)
  })

  const items = query.data ?? []
  const filtered = useMemo(() => {
    const q = text.trim().toLowerCase()
    return items.filter((p) => {
      const proj = p.repository?.project?.name ?? ''
      if (projectFilter && proj !== projectFilter) return false
      if (!q) return true
      const id = String(p.pullRequestId)
      const title = p.title.toLowerCase()
      const repo = (p.repository?.name ?? '').toLowerCase()
      const src = shortRef(p.sourceRefName).toLowerCase()
      const dst = shortRef(p.targetRefName).toLowerCase()
      return id.includes(q) || title.includes(q) || repo.includes(q) || proj.toLowerCase().includes(q) || src.includes(q) || dst.includes(q)
    })
  }, [items, projectFilter, text])

  const openPr = (p: GitPullRequest, newTab = false) => {
    const proj = p.repository?.project?.name
    const repo = p.repository?.name
    if (!proj || !repo) return
    const route = `/${org}/${seg(proj)}/repos/pullrequest/${seg(repo)}/${p.pullRequestId}`
    if (newTab) openTab(route, { background: true })
    else navigate(route)
  }

  const remember = (e: MouseEvent) => {
    ctrlRef.current = e.ctrlKey || e.metaKey
  }
  const middleGuard = (e: MouseEvent) => {
    if (e.button === 1) e.preventDefault()
  }

  const projectNames = useMemo(() => {
    const fromItems = new Set(items.map((p) => p.repository?.project?.name ?? '').filter(Boolean))
    const fromOrg = new Set((projects.data ?? []).map((p) => p.name))
    return [...new Set([...fromItems, ...fromOrg])].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }, [items, projects.data])

  const columns: Column<GitPullRequest>[] = [
    {
      key: 'id',
      header: '!ID',
      align: 'right',
      width: 72,
      sortValue: (p) => p.pullRequestId,
      render: (p) => <IdCell>!{p.pullRequestId}</IdCell>
    },
    {
      key: 'title',
      header: 'Título',
      sortValue: (p) => p.title,
      render: (p) => (
        <span className="flex min-w-0 items-center gap-2">
          {p.isDraft && <Badge>rascunho</Badge>}
          <span className="truncate font-medium">{p.title}</span>
        </span>
      )
    },
    {
      key: 'repo',
      header: 'Projeto / Repositório',
      width: 220,
      sortValue: (p) => `${p.repository?.project?.name ?? ''}/${p.repository?.name ?? ''}`,
      render: (p) => (
        <span className="block truncate text-muted">
          {p.repository?.project?.name ?? '—'} / {p.repository?.name ?? '—'}
        </span>
      )
    },
    {
      key: 'branches',
      header: 'Branches',
      width: 220,
      render: (p) => (
        <span className="inline-flex max-w-full items-center gap-1 text-[12px]">
          <Code className="max-w-[96px] truncate">{shortRef(p.sourceRefName)}</Code>
          <AdoIcon name="Forward" size={12} className="shrink-0 text-muted" />
          <Code className="max-w-[96px] truncate">{shortRef(p.targetRefName)}</Code>
        </span>
      )
    },
    {
      key: 'status',
      header: 'Estado',
      width: 110,
      render: (p) => <StateLabel zone={prZone(p.status, p.isDraft, p.mergeStatus)}>{statusLabel(p)}</StateLabel>
    },
    {
      key: 'author',
      header: 'Autor',
      width: 160,
      sortValue: (p) => p.createdBy?.displayName ?? '',
      render: (p) => <Person identity={p.createdBy} size={18} />
    },
    {
      key: 'date',
      header: 'Criado',
      width: 130,
      sortValue: (p) => p.creationDate,
      render: (p) => (
        <span className="text-muted">
          <TimeAgo date={p.creationDate} />
        </span>
      )
    }
  ]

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
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Filtrar pull requests" aria-label="Filtrar pull requests" className="pl-8" />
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
        {me.isLoading || query.isLoading ? (
          <Loading label="Carregando pull requests…" />
        ) : query.isError ? (
          <ErrorBox error={query.error} onRetry={() => query.refetch()} />
        ) : filtered.length === 0 ? (
          <Empty title="Nenhuma pull request encontrada" />
        ) : (
          <Section title={`Pull requests · ${filtered.length}`}>
            <div
              onMouseDown={middleGuard}
              onClickCapture={remember}
              onAuxClick={(e) => {
                if (e.button !== 1) return
                const idText = (e.target as HTMLElement).closest('tr')?.querySelector('.narrow')?.textContent?.replace(/^!/, '')
                const p = filtered.find((x) => String(x.pullRequestId) === idText)
                if (p) openPr(p, true)
              }}
            >
              <Table
                persistKey="home.myPullRequests"
                rows={filtered}
                rowKey={(p) => p.pullRequestId}
                zone={(p) => prZone(p.status, p.isDraft, p.mergeStatus)}
                mine={() => true}
                sort={sort}
                onSortChange={setSort}
                onRowClick={(p) => openPr(p, ctrlRef.current)}
                columns={columns}
              />
            </div>
          </Section>
        )}
      </div>
    </>
  )
}
