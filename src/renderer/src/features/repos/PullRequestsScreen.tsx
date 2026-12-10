// Lista de pull requests do hub Repos > Pull requests, como no portal: abas Meus (seções recolhíveis e
// personalizáveis), Ativos, Concluídos e Abandonados, filtros, faixa de push recente e visão por repositório
// ou de todo o projeto. A visão em tabela (colunas) continua disponível.
import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQueries } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import {
  Avatar,
  Empty,
  ErrorBox,
  ExternalButton,
  IconButton,
  IdCell,
  Loading,
  PageHeader,
  Select,
  Standings,
  Tabs,
  TimeAgo,
  Button,
  Code,
  Toolbar,
  cx,
  type Column,
  type Zone
} from '@/components/ui'
import { isMe, useMe, useScope } from '@/lib/context'
import { seg, webUrl, type IdentityRef } from '@/lib/api'
import { prZone } from '@/lib/zones'
import { useRepos, shortRef, type GitPullRequest } from './repoApi'
import { useReposBase } from './repoParts'
import { FixedTable } from './prListParts/FixedTable'
import { FilterBar } from './prListParts/FilterBar'
import { MineSections } from './prListParts/MineSections'
import { PrRow, ReviewerDot } from './prListParts/PrRow'
import { RecentPushBanner } from './prListParts/RecentPushBanner'
import { sectionOptions, useMyTeams, usePrTabList, useRecentPush, type ListScope, type MineCtx, TOP_DEFAULT } from './prListParts/prQueries'
import {
  BUILTIN_SECTIONS,
  EMPTY_FILTERS,
  TAB_STATUS,
  applySectionFilter,
  loadCollapsed,
  loadSections,
  matchesFilters,
  saveCollapsed,
  saveSections,
  sortRecent,
  uniqueBy,
  type PrFilters,
  type PrTab,
  type SectionSpec
} from './prListParts/prTypes'

export { FixedTable, ReviewerDot }

const TABS: { key: PrTab; label: string }[] = [
  { key: 'meus', label: 'Meus' },
  { key: 'ativos', label: 'Ativos' },
  { key: 'concluidos', label: 'Concluídos' },
  { key: 'abandonados', label: 'Abandonados' }
]

const ZONE_LABEL: Partial<Record<Zone, string>> = {
  progress: 'Em revisão',
  new: 'Rascunhos',
  fail: 'Com conflito',
  done: 'Concluídas',
  idle: 'Abandonadas'
}

const VIEW_KEY = 'devops-desktop:prlist:view'

export function PullRequestsScreen() {
  const { org, project } = useScope()
  const { repo } = useParams()
  const navigate = useNavigate()
  const base = useReposBase()
  const me = useMe(org)
  const repos = useRepos(org, project)
  const teams = useMyTeams(org, project)
  const scope: ListScope = useMemo(() => ({ org, project, repo }), [org, project, repo])

  const [tab, setTab] = useState<PrTab>('meus')
  const [filters, setFilters] = useState<PrFilters>(EMPTY_FILTERS)
  const [zoneFilter, setZoneFilter] = useState<Zone | null>(null)
  const [view, setView] = useState<'linhas' | 'tabela'>(() => (localStorage.getItem(VIEW_KEY) === 'tabela' ? 'tabela' : 'linhas'))
  const [custom, setCustom] = useState<SectionSpec[]>(() => loadSections(org, project))
  const [collapsed, setCollapsed] = useState<string[]>(() => loadCollapsed(org, project))

  const sections = useMemo(() => [...BUILTIN_SECTIONS, ...custom], [custom])
  const mineCtx: MineCtx = useMemo(
    () => ({ scope, meId: me.data?.id, teamIds: (teams.data ?? []).map((t) => t.id) }),
    [scope, me.data?.id, teams.data]
  )

  const ativos = usePrTabList(scope, TAB_STATUS.ativos)
  const concluidos = usePrTabList(scope, TAB_STATUS.concluidos)
  const abandonados = usePrTabList(scope, TAB_STATUS.abandonados)
  const mineQs = useQueries({ queries: sections.map((s) => sectionOptions(mineCtx, s)) })
  const push = useRecentPush(scope, repos.data, me.data?.id)

  const mineRows = useMemo(() => {
    const all: GitPullRequest[] = []
    sections.forEach((s, i) => all.push(...applySectionFilter(mineQs[i]?.data, s)))
    return uniqueBy(all, (p) => String(p.pullRequestId))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sections, ...mineQs.map((q) => q.data)])

  const tabQuery = tab === 'ativos' ? ativos : tab === 'concluidos' ? concluidos : tab === 'abandonados' ? abandonados : null
  const pool: GitPullRequest[] = tab === 'meus' ? mineRows : (tabQuery?.data ?? [])

  const counts: Record<PrTab, number> = {
    meus: mineRows.filter((p) => matchesFilters(p, filters)).length,
    ativos: (ativos.data ?? []).filter((p) => matchesFilters(p, filters)).length,
    concluidos: (concluidos.data ?? []).filter((p) => matchesFilters(p, filters)).length,
    abandonados: (abandonados.data ?? []).filter((p) => matchesFilters(p, filters)).length
  }

  const options = useMemo(() => {
    const everything = uniqueBy(
      [...mineRows, ...(ativos.data ?? []), ...(concluidos.data ?? []), ...(abandonados.data ?? [])],
      (p) => String(p.pullRequestId)
    )
    const authors = uniqueBy(everything.map((p) => p.createdBy).filter(Boolean) as IdentityRef[], (a) => a.id)
    const reviewers = uniqueBy(everything.flatMap((p) => p.reviewers ?? []) as IdentityRef[], (a) => a.id)
    const by = (a: IdentityRef, b: IdentityRef) => a.displayName.localeCompare(b.displayName, 'pt-BR')
    return {
      authors: authors.sort(by),
      reviewers: reviewers.sort(by),
      targets: [...new Set(everything.map((p) => shortRef(p.targetRefName)))].sort(),
      sources: [...new Set(everything.map((p) => shortRef(p.sourceRefName)))].sort(),
      tags: [...new Set(everything.flatMap((p) => (p.labels ?? []).map((l) => l.name)))].sort((a, b) => a.localeCompare(b, 'pt-BR'))
    }
  }, [mineRows, ativos.data, concluidos.data, abandonados.data])

  const filteredPool = useMemo(() => pool.filter((p) => matchesFilters(p, filters)).sort(sortRecent), [pool, filters])
  const rows = zoneFilter ? filteredPool.filter((p) => prZone(p.status, p.isDraft, p.mergeStatus) === zoneFilter) : filteredPool
  const zoneItems = (Object.keys(ZONE_LABEL) as Zone[])
    .map((z) => ({ key: z, label: ZONE_LABEL[z]!, zone: z, count: filteredPool.filter((p) => prZone(p.status, p.isDraft, p.mergeStatus) === z).length }))
    .filter((i) => i.count > 0)

  const openPr = (p: GitPullRequest) => navigate(`${base}/pullrequest/${seg(p.repository.name)}/${p.pullRequestId}`)
  const defaultRepo = repo ?? repos.data?.find((r) => !r.isDisabled)?.name
  const newPr = (r?: string, source?: string) => {
    const target = r ?? defaultRepo
    if (!target) return
    navigate(`${base}/pullrequest/${seg(target)}/new${source ? `?source=${encodeURIComponent(source)}` : ''}`)
  }

  const setCustomSections = (next: SectionSpec[]) => {
    setCustom(next)
    saveSections(org, project, next)
  }
  const toggleSection = (id: string) => {
    const next = collapsed.includes(id) ? collapsed.filter((x) => x !== id) : [...collapsed, id]
    setCollapsed(next)
    saveCollapsed(org, project, next)
  }
  const pickView = (v: 'linhas' | 'tabela') => {
    setView(v)
    try {
      localStorage.setItem(VIEW_KEY, v)
    } catch {
      /* ignora */
    }
  }

  const columns: Column<GitPullRequest>[] = [
    { key: 'id', header: 'ID', width: 72, render: (r) => <IdCell>!{r.pullRequestId}</IdCell>, sortValue: (r) => r.pullRequestId },
    {
      key: 'title',
      header: 'Título',
      render: (r) => (
        <span className="flex min-w-0 items-center gap-2">
          <span className="truncate">{r.title}</span>
          {r.isDraft && <Code>Rascunho</Code>}
        </span>
      ),
      sortValue: (r) => r.title
    },
    { key: 'repo', header: 'Repositório', width: 160, render: (r) => r.repository?.name, sortValue: (r) => r.repository?.name },
    {
      key: 'branches',
      header: 'Branches',
      width: 260,
      render: (r) => (
        <span className="truncate font-mono text-[12px]">
          {shortRef(r.sourceRefName)} → {shortRef(r.targetRefName)}
        </span>
      )
    },
    {
      key: 'author',
      header: 'Autor',
      width: 160,
      render: (r) => (
        <span className="flex min-w-0 items-center gap-1.5">
          <Avatar identity={r.createdBy} size={20} />
          <span className="truncate">{r.createdBy?.displayName}</span>
        </span>
      ),
      sortValue: (r) => r.createdBy?.displayName
    },
    {
      key: 'reviewers',
      header: 'Revisores',
      width: 140,
      render: (r) => (
        <span className="flex items-center -space-x-1">
          {(r.reviewers ?? []).slice(0, 5).map((v) => (
            <ReviewerDot key={v.id} r={v} size={20} />
          ))}
        </span>
      )
    },
    { key: 'updated', header: 'Atualizado', width: 140, render: (r) => <TimeAgo date={r.closedDate ?? r.creationDate} />, sortValue: (r) => new Date(r.closedDate ?? r.creationDate).getTime() }
  ]

  const common = { org, project, me: me.data, showRepo: !repo, onOpen: openPr }
  const portalUrl = repo ? webUrl(org, `${seg(project)}/_git/${seg(repo)}/pullrequests`) : webUrl(org, `${seg(project)}/_pulls`)
  const loadingTab = tabQuery?.isLoading

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        title="Pull requests"
        subtitle={repo ?? 'Todos os repositórios do projeto'}
        actions={
          <>
            <Select
              aria-label="Repositório"
              value={repo ?? ''}
              onChange={(e) => navigate(e.target.value ? `${base}/pullrequests/${seg(e.target.value)}` : `${base}/pullrequests`)}
            >
              <option value="">Todos os repositórios</option>
              {(repos.data ?? []).map((r) => (
                <option key={r.id} value={r.name}>
                  {r.name}
                </option>
              ))}
            </Select>
            <div className="flex items-center" role="group" aria-label="Visualização">
              <IconButton title="Linhas" aria-pressed={view === 'linhas'} className={cx(view === 'linhas' && 'bg-tint')} onClick={() => pickView('linhas')}>
                <AdoIcon name="ViewList" size={16} />
              </IconButton>
              <IconButton title="Tabela" aria-pressed={view === 'tabela'} className={cx(view === 'tabela' && 'bg-tint')} onClick={() => pickView('tabela')}>
                <AdoIcon name="Table" size={16} />
              </IconButton>
            </div>
            <ExternalButton url={portalUrl} />
            <Button variant="primary" icon={<AdoIcon name="CalculatorAddition" size={14} />} disabled={!defaultRepo} onClick={() => newPr()}>
              Nova pull request
            </Button>
          </>
        }
      >
        <Tabs tabs={TABS.map((t) => ({ ...t, count: counts[t.key] }))} value={tab} onChange={(k) => { setTab(k); setZoneFilter(null) }} />
      </PageHeader>

      <RecentPushBanner push={push.data} showRepo={!repo} onCreate={(p) => newPr(p.repo, p.branch)} />
      <FilterBar
        filters={filters}
        onChange={setFilters}
        authors={options.authors}
        reviewers={options.reviewers}
        targets={options.targets}
        tags={options.tags}
        branchSuggestions={options.sources}
      />
      {tab !== 'meus' && zoneItems.length > 1 && (
        <Toolbar className="py-2">
          <Standings items={zoneItems} value={zoneFilter} onSelect={(k) => setZoneFilter(k)} />
        </Toolbar>
      )}

      <div className="min-h-0 flex-1 overflow-auto">
        {tab === 'meus' ? (
          view === 'linhas' ? (
            <MineSections
              ctx={mineCtx}
              filters={filters}
              sections={sections}
              collapsed={collapsed}
              onToggle={toggleSection}
              onAdd={(s) => setCustomSections([...custom, s])}
              onRemove={(id) => setCustomSections(custom.filter((s) => s.id !== id))}
              common={common}
            />
          ) : mineQs.some((q) => q.isLoading) && rows.length === 0 ? (
            <Loading />
          ) : (
            <FlatView rows={rows} columns={columns} org={org} me={me.data} onOpen={openPr} />
          )
        ) : loadingTab ? (
          <Loading label="Carregando pull requests…" />
        ) : tabQuery?.isError ? (
          <ErrorBox error={tabQuery.error} onRetry={() => tabQuery.refetch()} />
        ) : rows.length === 0 ? (
          <Empty title="Nenhuma pull request">Nada encontrado com esta aba e estes filtros.</Empty>
        ) : view === 'tabela' ? (
          <FlatView rows={rows} columns={columns} org={org} me={me.data} onOpen={openPr} />
        ) : (
          <div role="rowgroup">
            {rows.map((p) => (
              <PrRow key={p.pullRequestId} pr={p} org={org} project={project} mine={isMe(me.data, p.createdBy)} showRepo={!repo} onOpen={openPr} />
            ))}
            {(tabQuery?.data?.length ?? 0) >= TOP_DEFAULT && (
              <div className="px-6 py-3 text-[12px] text-muted">Mostrando as {TOP_DEFAULT} mais recentes. Refine pelos filtros ou abra o portal para ver o restante.</div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function FlatView({
  rows,
  columns,
  me,
  onOpen
}: {
  rows: GitPullRequest[]
  columns: Column<GitPullRequest>[]
  org: string
  me: { id: string; uniqueName: string } | undefined
  onOpen: (p: GitPullRequest) => void
}) {
  if (rows.length === 0) return <Empty title="Nenhuma pull request">Nada encontrado com estes filtros.</Empty>
  return (
    <FixedTable
      rows={rows}
      columns={columns}
      rowKey={(r) => r.pullRequestId}
      zone={(r) => prZone(r.status, r.isDraft, r.mergeStatus)}
      mine={(r) => isMe(me, r.createdBy)}
      onRowClick={onOpen}
    />
  )
}
