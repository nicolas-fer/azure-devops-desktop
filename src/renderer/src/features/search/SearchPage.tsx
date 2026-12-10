import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { ado, seg, webUrl, type IdentityRef } from '@/lib/api'
import { useOrg, useProjects } from '@/lib/context'
import {
  Badge,
  Button,
  Code,
  Empty,
  ErrorBox,
  ExternalButton,
  IdCell,
  Input,
  Loading,
  PageHeader,
  Person,
  Select,
  StateLabel,
  Tabs,
  Toolbar,
  ToolbarGroup,
  ZoneSquare,
  cx
} from '@/components/ui'
import { workItemZone } from '@/lib/zones'
import { WorkItemForm } from '@/features/boards/WorkItemForm'
import { useTabs } from '@/tabs/context'
import { CodePreview } from './CodePreview'
import { PackagePreview } from './PackagePreview'
import type { CodeResult, Facet, Kind, PackageResult, SearchResponse, WorkItemResult } from './types'

const PAGE = 50
const SEARCH_API = '7.1-preview.1'

const KIND_PATH: Record<Kind, string> = {
  code: 'codesearchresults',
  workitem: 'workitemsearchresults',
  package: 'packagesearchresults'
}

const PROJECT_FILTER: Partial<Record<Kind, string>> = {
  code: 'Project',
  workitem: 'System.TeamProject'
}

const FILTER_DEFS: Record<Kind, { key: string; label: string }[]> = {
  code: [
    { key: 'Project', label: 'Projeto' },
    { key: 'Repository', label: 'Repositório' },
    { key: 'Path', label: 'Caminho' },
    { key: 'Branch', label: 'Branch' }
  ],
  workitem: [
    { key: 'System.TeamProject', label: 'Projeto' },
    { key: 'System.AreaPath', label: 'Área' },
    { key: 'System.WorkItemType', label: 'Tipo' },
    { key: 'System.State', label: 'Estado' },
    { key: 'System.AssignedTo', label: 'Atribuído a' }
  ],
  package: [
    { key: 'Feed', label: 'Feed' },
    { key: 'ProtocolType', label: 'Tipo' }
  ]
}

const WI_SORT_OPTIONS: { value: string; label: string; field?: string; sortOrder?: 'ASC' | 'DESC' }[] = [
  { value: 'relevance', label: 'Relevância' },
  { value: 'id_desc', label: 'ID (decrescente)', field: 'system.id', sortOrder: 'DESC' },
  { value: 'id_asc', label: 'ID (crescente)', field: 'system.id', sortOrder: 'ASC' },
  { value: 'changed_desc', label: 'Atualizado recentemente', field: 'system.changeddate', sortOrder: 'DESC' },
  { value: 'created_desc', label: 'Criado recentemente', field: 'system.createddate', sortOrder: 'DESC' },
  { value: 'title_asc', label: 'Título (A–Z)', field: 'system.title', sortOrder: 'ASC' },
  { value: 'state_asc', label: 'Estado', field: 'system.state', sortOrder: 'ASC' }
]

const CODE_OPERATORS = [
  { op: 'ext:', desc: 'Extensão (ex.: ext:ts)' },
  { op: 'file:', desc: 'Arquivo (ex.: file:App.tsx)' },
  { op: 'path:', desc: 'Caminho (ex.: path:/src)' },
  { op: 'repo:', desc: 'Repositório (ex.: repo:web)' },
  { op: 'proj:', desc: 'Projeto (ex.: proj:Core)' },
  { op: 'class:', desc: 'Classe (ex.: class:Service)' },
  { op: 'def:', desc: 'Definição (ex.: def:render)' }
]

const WI_OPERATORS = [
  { op: 'a:', desc: 'Atribuído a (ex.: a:Maria)' },
  { op: 't:', desc: 'Tipo (ex.: t:Bug)' },
  { op: 's:', desc: 'Estado (ex.: s:Active)' },
  { op: 'area:', desc: 'Área (ex.: area:App)' },
  { op: 'proj:', desc: 'Projeto (ex.: proj:Core)' },
  { op: '#', desc: 'Abrir por ID (ex.: #1234)' }
]

function Highlight({ text }: { text: string }): ReactNode {
  const parts = text.split(/<\/?highlighthit>/)
  return parts.map((p, i) =>
    i % 2 === 1 ? (
      <mark key={i} className="rounded-[2px] bg-zone-progress/25 px-0.5 text-fg">
        {p}
      </mark>
    ) : (
      <Fragment key={i}>{p}</Fragment>
    )
  )
}

export function SearchPage() {
  const org = useOrg()
  const navigate = useNavigate()
  const { openTab } = useTabs()
  const [params, setParams] = useSearchParams()
  const text = params.get('text') ?? ''
  const project = params.get('project') ?? ''
  const rawType = params.get('type')
  const kind: Kind = rawType === 'workitem' || rawType === 'package' ? rawType : 'code'

  const [draft, setDraft] = useState(text)
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState<Record<string, string[]>>({})
  const [wiSort, setWiSort] = useState('relevance')
  const [selectedIdx, setSelectedIdx] = useState(0)
  const [showHelp, setShowHelp] = useState(false)
  const searchBoxRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    setDraft(text)
    setPage(0)
    setSelected({})
    setSelectedIdx(0)
  }, [text, project, kind])

  useEffect(() => {
    setSelectedIdx(0)
  }, [page, selected, wiSort])

  const setKind = (k: Kind) => {
    const next = new URLSearchParams(params)
    next.set('type', k)
    setParams(next, { replace: true })
  }

  const baseFilters = (k: Kind): Record<string, string[]> => {
    const key = PROJECT_FILTER[k]
    return project && key ? { [key]: [project] } : {}
  }

  const filtersFor = (k: Kind) => {
    const f: Record<string, string[]> = { ...baseFilters(k) }
    if (k === kind) {
      for (const [key, vals] of Object.entries(selected)) {
        if (vals.length) f[key] = vals
      }
    }
    return f
  }

  const run = (k: Kind, skip: number, top: number, facets: boolean) => {
    const sortDef = k === 'workitem' ? WI_SORT_OPTIONS.find((o) => o.value === wiSort) : undefined
    const body: Record<string, unknown> = {
      searchText: text,
      $top: top,
      $skip: skip,
      filters: filtersFor(k),
      includeFacets: facets
    }
    if (sortDef?.field) {
      body.$orderBy = [{ field: sortDef.field, sortOrder: sortDef.sortOrder }]
    }
    const useProjectScope = k !== 'package' && !!project
    return ado<SearchResponse>({
      org,
      host: 'almsearch',
      method: 'POST',
      path: `${useProjectScope ? seg(project) + '/' : ''}_apis/search/${KIND_PATH[k]}`,
      apiVersion: SEARCH_API,
      body
    })
  }

  const counts = {
    code: useQuery({ queryKey: ['search', org, project, 'count', 'code', text], enabled: !!text, queryFn: () => run('code', 0, 1, false), retry: false }),
    workitem: useQuery({ queryKey: ['search', org, project, 'count', 'workitem', text], enabled: !!text, queryFn: () => run('workitem', 0, 1, false), retry: false }),
    package: useQuery({ queryKey: ['search', org, project, 'count', 'package', text], enabled: !!text, queryFn: () => run('package', 0, 1, false), retry: false })
  }

  const active = useQuery({
    queryKey: ['search', org, project, kind, text, page, selected, kind === 'workitem' ? wiSort : ''],
    enabled: !!text,
    queryFn: () => run(kind, page * PAGE, PAGE, true)
  })

  const projects = useProjects(org)
  const wiId = /^#?(\d+)$/.exec(text.trim())?.[1]
  const results = active.data?.results ?? []
  const total = active.data?.count ?? 0
  const lastPage = Math.max(0, Math.ceil(total / PAGE) - 1)
  const safeIdx = results.length > 0 ? Math.min(selectedIdx, results.length - 1) : -1
  const currentResult = safeIdx >= 0 ? results[safeIdx] : undefined
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const t = draft.trim()
    if (!t) return
    setShowHelp(false)
    const q = new URLSearchParams({ text: t, type: kind })
    if (project) q.set('project', project)
    navigate(`/${org}/_search?${q}`)
  }

  const setFilterValue = (key: string, value: string) => {
    setPage(0)
    setSelected((s) => {
      const next = { ...s }
      if (!value) delete next[key]
      else next[key] = [value]
      return next
    })
  }

  const hasActiveFilters = Object.values(selected).some((v) => v.length > 0)

  const openFullResult = (k: Kind, r: Record<string, unknown>, newTab = false) => {
    let route = ''
    if (k === 'code') {
      const c = r as unknown as CodeResult
      route = `/${org}/${seg(c.project.name)}/repos/files/${seg(c.repository.name)}${c.path.split('/').map(encodeURIComponent).join('/')}`
    } else if (k === 'workitem') {
      const wi = r as unknown as WorkItemResult
      route = `/${org}/${seg(wi.project.name)}/boards/workitems/${wi.fields['system.id']}`
    } else {
      const p = r as unknown as PackageResult
      const feed = p.feeds?.[0]?.name
      if (feed) {
        window.ado.openExternal(webUrl(org, `_artifacts/feed/${seg(feed)}/${p.protocolType.toLowerCase()}/${seg(p.name)}`))
      }
      return
    }
    if (newTab) openTab(route, { background: true })
    else navigate(route)
  }

  const insertOperator = (op: string) => {
    const prefix = draft && !/\s$/.test(draft) ? `${draft} ` : draft
    setDraft(`${prefix}${op}`)
    searchBoxRef.current?.querySelector('input')?.focus()
  }

  const tabCount = (k: Kind) => counts[k].data?.count
  const facets = active.data?.facets ?? {}

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader title="Busca" subtitle={text ? `“${text}”${project ? ` em ${project}` : ''}` : undefined}>
        <form onSubmit={submit} className="relative flex min-w-0 flex-wrap items-center gap-2 pb-3">
          <div ref={searchBoxRef} className="relative w-[520px] min-w-0 max-w-full">
            <AdoIcon name="Search" size={16} className="absolute top-1.5 left-2 text-muted" />
            <Input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onFocus={() => setShowHelp(true)}
              onBlur={() => setShowHelp(false)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setShowHelp(false)
              }}
              placeholder="Buscar código, work items e pacotes…"
              className="pl-8"
              aria-label="Termo da busca"
            />
            {showHelp && (
              <div
                onMouseDown={(e) => e.preventDefault()}
                className="absolute top-full left-0 z-30 mt-1 w-full rounded-md bg-surface p-3 shadow-callout"
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-semibold">Operadores de busca</span>
                  <button type="button" onClick={() => setShowHelp(false)} className="text-muted hover:text-fg" aria-label="Fechar ajuda">
                    <AdoIcon name="Cancel" size={14} />
                  </button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <div className="mb-1 text-[12px] font-semibold text-muted">Código</div>
                    <div className="flex flex-col gap-1">
                      {CODE_OPERATORS.map((item) => (
                        <button
                          key={item.op}
                          type="button"
                          onClick={() => insertOperator(item.op)}
                          className="flex items-center gap-2 rounded-sm px-1.5 py-0.5 text-left text-[12px] hover:bg-row-hover"
                        >
                          <Code>{item.op}</Code>
                          <span className="truncate text-muted">{item.desc}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="mb-1 text-[12px] font-semibold text-muted">Work items</div>
                    <div className="flex flex-col gap-1">
                      {WI_OPERATORS.map((item) => (
                        <button
                          key={item.op}
                          type="button"
                          onClick={() => insertOperator(item.op)}
                          className="flex items-center gap-2 rounded-sm px-1.5 py-0.5 text-left text-[12px] hover:bg-row-hover"
                        >
                          <Code>{item.op}</Code>
                          <span className="truncate text-muted">{item.desc}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
          <Button type="submit" variant="primary" disabled={!draft.trim()}>
            Buscar
          </Button>
          {project && (
            <Badge className="max-w-full truncate">
              Projeto: {project}{' '}
              <button
                type="button"
                className="ml-1 underline"
                onClick={() => {
                  const q = new URLSearchParams({ text, type: kind })
                  navigate(`/${org}/_search?${q}`)
                }}
              >
                remover
              </button>
            </Badge>
          )}
        </form>
        <Tabs<Kind>
          value={kind}
          onChange={setKind}
          tabs={[
            { key: 'code', label: 'Código', count: tabCount('code') },
            { key: 'workitem', label: 'Work items', count: tabCount('workitem') },
            { key: 'package', label: 'Pacotes', count: tabCount('package') }
          ]}
        />
      </PageHeader>

      {!text ? (
        <Empty title="Digite um termo para buscar" icon={<AdoIcon name="Search" size={24} />}>
          Busca em código, work items e pacotes da organização. Use #1234 para abrir um work item direto.
        </Empty>
      ) : (
        <>
          <Toolbar>
            <ToolbarGroup>
              {FILTER_DEFS[kind].map((def) => {
                if (def.key === PROJECT_FILTER[kind] && project) return null
                const options: Facet[] = facets[def.key] ?? []
                const current = selected[def.key]?.[0] ?? ''
                return (
                  <Select
                    key={def.key}
                    aria-label={def.label}
                    value={current}
                    onChange={(e) => setFilterValue(def.key, e.target.value)}
                    disabled={options.length === 0 && !current}
                  >
                    <option value="">{def.label}: Todos</option>
                    {options.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name} ({f.resultCount})
                      </option>
                    ))}
                  </Select>
                )
              })}

              {kind === 'workitem' && (
                <Select aria-label="Ordenar por" value={wiSort} onChange={(e) => { setPage(0); setWiSort(e.target.value) }}>
                  {WI_SORT_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      Ordenar: {o.label}
                    </option>
                  ))}
                </Select>
              )}

              {hasActiveFilters && (
                <Button size="sm" variant="ghost" onClick={() => { setPage(0); setSelected({}) }}>
                  Limpar filtros
                </Button>
              )}

              {kind === 'workitem' && wiId && (
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => navigate(`/${org}/${seg(project || (projects.data?.[0]?.name ?? ''))}/boards/workitems/${wiId}`)}
                  disabled={!project && !projects.data?.length}
                >
                  Abrir #{wiId}
                </Button>
              )}
            </ToolbarGroup>
            {active.data && (
              <ToolbarGroup end className="text-sm text-muted">
                <span>
                  {total} {total === 1 ? 'resultado' : 'resultados'}
                </span>
                <Button size="sm" icon={<AdoIcon name="ChevronLeft" size={14} />} disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                  Anterior
                </Button>
                <span className="narrow">
                  {total ? page + 1 : 0} / {total ? lastPage + 1 : 0}
                </span>
                <Button size="sm" disabled={page >= lastPage} onClick={() => setPage((p) => p + 1)}>
                  Próxima <AdoIcon name="ChevronRight" size={14} />
                </Button>
              </ToolbarGroup>
            )}
          </Toolbar>

          {active.isLoading ? (
            <Loading label="Buscando…" />
          ) : active.isError ? (
            <ErrorBox error={active.error} onRetry={() => active.refetch()} />
          ) : results.length === 0 ? (
            <Empty title="Nenhum resultado" />
          ) : (
            <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(320px,42%)_minmax(0,1fr)]">
              <div className="min-h-0 overflow-auto border-b border-border bg-surface lg:border-r lg:border-b-0">
                {kind === 'code' && (
                  <ul className="divide-y divide-border">
                    {(results as unknown as CodeResult[]).map((r, i) => {
                      const isSel = i === safeIdx
                      return (
                        <li key={`${r.repository.id}-${r.path}-${i}`} className="min-w-0">
                          <button
                            type="button"
                            onClick={() => setSelectedIdx(i)}
                            onDoubleClick={(e) => openFullResult('code', r as unknown as Record<string, unknown>, e.ctrlKey || e.metaKey)}
                            onAuxClick={(e) => {
                              if (e.button === 1) openFullResult('code', r as unknown as Record<string, unknown>, true)
                            }}
                            className={cx(
                              'flex w-full min-w-0 flex-col gap-1 border-l-[3px] px-3 py-2 text-left transition-colors hover:bg-row-hover',
                              isSel ? 'border-accent bg-row-selected' : 'border-transparent'
                            )}
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <AdoIcon name="FileCode" size={16} className="shrink-0 text-muted" />
                              <span className="shrink-0 font-semibold">{r.fileName}</span>
                              <Code className="min-w-0 max-w-full truncate">{r.path}</Code>
                            </span>
                            <span className="flex min-w-0 flex-wrap items-center gap-2 text-[12px] text-muted">
                              <span>{r.project.name}</span>·<span>{r.repository.name}</span>
                              {r.versions?.[0]?.branchName && (
                                <>
                                  ·<span>{r.versions[0].branchName}</span>
                                </>
                              )}
                              {(r.matches?.content ?? []).length > 0 && <span>{countTypes(r.matches?.content ?? [])}</span>}
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                )}

                {kind === 'workitem' && (
                  <ul className="divide-y divide-border">
                    {(results as unknown as WorkItemResult[]).map((r, i) => {
                      const f = r.fields
                      const state = f['system.state'] ?? ''
                      const zone = workItemZone(undefined, state)
                      const isSel = i === safeIdx
                      return (
                        <li key={`${f['system.id']}-${i}`} className="flex min-w-0">
                          <button
                            type="button"
                            onClick={() => setSelectedIdx(i)}
                            onDoubleClick={(e) => openFullResult('workitem', r as unknown as Record<string, unknown>, e.ctrlKey || e.metaKey)}
                            onAuxClick={(e) => {
                              if (e.button === 1) openFullResult('workitem', r as unknown as Record<string, unknown>, true)
                            }}
                            className={cx(
                              'flex min-w-0 flex-1 flex-col gap-1 px-3 py-2 text-left transition-colors hover:bg-row-hover',
                              isSel && 'bg-row-selected'
                            )}
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <ZoneSquare zone={zone} />
                              <IdCell>#{f['system.id']}</IdCell>
                              <span className="min-w-0 truncate font-semibold">{f['system.title']}</span>
                            </span>
                            <span className="flex min-w-0 flex-wrap items-center gap-3 text-[12px]">
                              <StateLabel zone={zone}>{state || '—'}</StateLabel>
                              <span className="text-muted">{f['system.workitemtype']}</span>
                              <span className="text-muted">{r.project.name}</span>
                              <span className="text-muted">
                                <Person identity={assignee(f['system.assignedto'])} size={16} />
                              </span>
                            </span>
                            {(r.hits ?? []).slice(0, 1).map((h, j) => (
                              <span key={j} className="line-clamp-2 text-sm text-muted">
                                <Highlight text={h.highlights[0] ?? ''} />
                              </span>
                            ))}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                )}

                {kind === 'package' && (
                  <ul className="divide-y divide-border">
                    {(results as unknown as PackageResult[]).map((r, i) => {
                      const isSel = i === safeIdx
                      const latest = r.versions?.find((v) => v.isLatest) ?? r.versions?.[0]
                      return (
                        <li key={`${r.id}-${i}`} className="min-w-0">
                          <button
                            type="button"
                            onClick={() => setSelectedIdx(i)}
                            className={cx(
                              'flex w-full min-w-0 flex-col gap-1 border-l-[3px] px-3 py-2 text-left transition-colors hover:bg-row-hover',
                              isSel ? 'border-accent bg-row-selected' : 'border-transparent'
                            )}
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <AdoIcon name="Package" size={16} className="shrink-0 text-muted" />
                              <span className="min-w-0 truncate font-semibold">{r.name}</span>
                              <Badge>{r.protocolType}</Badge>
                              {latest && <Code>{latest.version}</Code>}
                            </span>
                            <span className="flex min-w-0 flex-wrap items-center gap-2 text-[12px] text-muted">
                              <span>{r.feeds?.map((f) => f.name).join(', ') || 'Sem feed'}</span>
                            </span>
                            {r.description && <span className="line-clamp-2 text-sm text-muted">{r.description}</span>}
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>

              <div className="min-h-0 overflow-auto bg-bg">
                {!currentResult ? (
                  <Empty title="Selecione um resultado para pré-visualizar" />
                ) : kind === 'code' ? (
                  <CodePreview org={org} item={currentResult as unknown as CodeResult} searchText={text} />
                ) : kind === 'workitem' ? (
                  <WorkItemPreview
                    org={org}
                    item={currentResult as unknown as WorkItemResult}
                    onOpen={(id) => {
                      const wi = currentResult as unknown as WorkItemResult
                      navigate(`/${org}/${seg(wi.project.name)}/boards/workitems/${id}`)
                    }}
                  />
                ) : (
                  <PackagePreview org={org} item={currentResult as unknown as PackageResult} />
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function WorkItemPreview({ org, item, onOpen }: { org: string; item: WorkItemResult; onOpen: (id: number) => void }) {
  const id = Number(item.fields['system.id'])
  const project = item.project.name
  return (
    <div className="flex h-full min-h-0 flex-col bg-surface">
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-2">
        <span className="text-sm font-medium text-muted">
          {project} · #{id}
        </span>
        <div className="flex items-center gap-2">
          <Button size="sm" icon={<AdoIcon name="NavigateExternalInline" size={14} />} onClick={() => onOpen(id)}>
            Abrir em Boards
          </Button>
          <ExternalButton url={webUrl(org, `${seg(project)}/_workitems/edit/${id}`)} />
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-4">
        <WorkItemForm org={org} project={project} id={id} onOpen={onOpen} />
      </div>
    </div>
  )
}

function countTypes(m: { type?: string }[]): string {
  const n = m.length
  const kinds = new Set(m.map((x) => x.type).filter(Boolean))
  return `${n} ${n === 1 ? 'ocorrência' : 'ocorrências'}${kinds.size ? ` (${[...kinds].join(', ')})` : ''}`
}
function assignee(raw?: string): IdentityRef | null {
  if (!raw) return null
  const name = raw.replace(/\s*<.*$/, '').trim()
  return name ? { id: raw, displayName: name } : null
}
