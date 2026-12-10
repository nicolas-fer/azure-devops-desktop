import { useMemo, useRef, useState, type MouseEvent } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AdoIcon } from '@/components/AdoIcon'
import { Building2, FolderOpen, GitBranch, LayoutGrid, List, Package, Rocket, SquareKanban } from 'lucide-react'
import {
  Badge,
  Button,
  Empty,
  ExternalButton,
  IconButton,
  Input,
  PageHeader,
  QueryView,
  Section,
  Spinner,
  Table,
  Tabs,
  TimeAgo,
  cx
} from '@/components/ui'
import { useAccounts, useProjects } from '@/lib/context'
import { seg, webUrl, type Account, type Project } from '@/lib/api'
import { useTabs } from '@/tabs/context'
import { CreateProjectModal } from './CreateProjectModal'
import { MyPullRequestsTab } from './MyPullRequestsTab'
import { MyWorkItemsTab } from './MyWorkItemsTab'
import { pushRecent, readRecents } from './recents'

type View = 'grid' | 'list'
type HomeTab = 'projects' | 'workitems' | 'pullrequests'
const VIEW_KEY = 'devops-desktop:home-view'
const PROJECT_PALETTE = ['#3E7C6B', '#8A5A2B', '#4B5FA8', '#9C3D5A', '#5B7A2E', '#2D6E8A', '#A0522D']

const visibilityLabel = (v: string) => (v === 'public' ? 'Público' : v === 'organization' ? 'Organização' : 'Privado')

function projectColor(name: string): string {
  let h = 0
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return PROJECT_PALETTE[h % PROJECT_PALETTE.length]!
}

function ProjectAvatar({ name, size = 36 }: { name: string; size?: number }) {
  const initial = (name.trim()[0] ?? '?').toUpperCase()
  return (
    <span
      aria-hidden
      style={{ width: size, height: size, background: projectColor(name), fontSize: Math.round(size * 0.44) }}
      className="inline-flex shrink-0 items-center justify-center rounded-sm font-semibold text-white"
    >
      {initial}
    </span>
  )
}

function readView(): View {
  try {
    return localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'grid'
  } catch {
    return 'grid'
  }
}

export function HomePage() {
  const { org = '' } = useParams()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const accounts = useAccounts()
  const projects = useProjects(org)
  const [text, setText] = useState('')
  const [view, setViewState] = useState<View>(readView)
  const [creating, setCreating] = useState(false)
  const [recentsVersion, setRecentsVersion] = useState(0)

  const rawTab = params.get('tab')
  const tab: HomeTab = rawTab === 'workitems' || rawTab === 'pullrequests' ? rawTab : 'projects'
  const setTab = (next: HomeTab) => {
    const sp = new URLSearchParams(params)
    if (next === 'projects') sp.delete('tab')
    else sp.set('tab', next)
    setParams(sp, { replace: true })
  }

  const setView = (v: View) => {
    setViewState(v)
    try {
      localStorage.setItem(VIEW_KEY, v)
    } catch {
      // armazenamento indisponível: a preferência vale só nesta sessão
    }
  }

  const orgList = useMemo<Account[]>(() => {
    const list = accounts.data ?? []
    const sorted = [...list].sort((a, b) => a.accountName.localeCompare(b.accountName, 'pt-BR', { sensitivity: 'base' }))
    if (org && !sorted.some((a) => a.accountName.toLowerCase() === org.toLowerCase())) {
      return [{ accountId: org, accountName: org, accountUri: '' }, ...sorted]
    }
    return sorted
  }, [accounts.data, org])

  const sorted = useMemo(
    () => [...(projects.data ?? [])].sort((a, b) => (b.lastUpdateTime ?? '').localeCompare(a.lastUpdateTime ?? '')),
    [projects.data]
  )
  const q = text.trim().toLowerCase()
  const filtered = useMemo(
    () => (q ? sorted.filter((p) => p.name.toLowerCase().includes(q) || (p.description ?? '').toLowerCase().includes(q)) : sorted),
    [sorted, q]
  )

  const recents = useMemo(() => {
    void recentsVersion
    const byName = new Map(sorted.map((p) => [p.name, p]))
    return readRecents(org)
      .map((n) => byName.get(n))
      .filter((p): p is Project => !!p)
  }, [org, sorted, recentsVersion])

  const { openTab } = useTabs()
  const ctrlRef = useRef(false)
  const remember = (e: MouseEvent) => {
    ctrlRef.current = e.ctrlKey || e.metaKey
  }
  const middleGuard = (e: MouseEvent) => {
    if (e.button === 1) e.preventDefault()
  }

  const openProjectHub = (p: Project, hub: 'boards' | 'repos' | 'pipelines' | 'artifacts' = 'boards', newTab = false) => {
    pushRecent(org, p.name)
    setRecentsVersion((v) => v + 1)
    const route = `/${org}/${seg(p.name)}/${hub}`
    if (newTab) openTab(route, { background: true })
    else navigate(route)
  }

  const openOrg = (name: string, newTab = false) => {
    const route = `/${seg(name)}/_home`
    if (newTab) openTab(route, { background: true })
    else navigate(route)
  }

  const count = projects.data?.length
  const hubShortcuts: { hub: 'boards' | 'repos' | 'pipelines' | 'artifacts'; label: string; icon: typeof SquareKanban }[] = [
    { hub: 'boards', label: 'Boards', icon: SquareKanban },
    { hub: 'repos', label: 'Repos', icon: GitBranch },
    { hub: 'pipelines', label: 'Pipelines', icon: Rocket },
    { hub: 'artifacts', label: 'Artifacts', icon: Package }
  ]

  return (
    <div className="flex min-h-0 flex-1">
      <aside className="flex w-60 shrink-0 flex-col border-r border-border bg-surface">
        <div className="flex h-10 items-center justify-between border-b border-border px-4">
          <span className="text-sm font-semibold">Organizações</span>
          {accounts.isLoading && <Spinner className="size-3.5" />}
        </div>
        <nav aria-label="Organizações" className="flex-1 overflow-auto py-1">
          {orgList.map((acc) => {
            const active = acc.accountName.toLowerCase() === org.toLowerCase()
            return (
              <button
                key={acc.accountId || acc.accountName}
                type="button"
                onClick={(e) => openOrg(acc.accountName, e.ctrlKey || e.metaKey)}
                onMouseDown={middleGuard}
                onAuxClick={(e) => {
                  if (e.button === 1) openOrg(acc.accountName, true)
                }}
                className={cx(
                  'flex h-8 w-full items-center gap-2 border-l-[3px] px-3 text-left text-sm transition-colors hover:bg-surface-2',
                  active ? 'border-accent bg-row-selected font-semibold text-fg' : 'border-transparent text-muted hover:text-fg'
                )}
              >
                <Building2 className="size-3.5 shrink-0" />
                <span className="min-w-0 flex-1 truncate">{acc.accountName}</span>
              </button>
            )
          })}
          {accounts.isError && (
            <div className="px-4 py-2 text-[12px] text-muted">
              Lista completa indisponível para este PAT.
            </div>
          )}
        </nav>
        <div className="border-t border-border p-2">
          <button
            type="button"
            disabled={!org}
            onClick={(e) => {
              const route = `/${seg(org)}/_settings`
              if (e.ctrlKey || e.metaKey) openTab(route, { background: true })
              else navigate(route)
            }}
            onMouseDown={middleGuard}
            onAuxClick={(e) => {
              if (e.button === 1 && org) openTab(`/${seg(org)}/_settings`, { background: true })
            }}
            className="flex h-8 w-full items-center gap-2 rounded-sm px-2.5 text-left text-sm font-medium text-muted hover:bg-surface-2 hover:text-fg disabled:opacity-50"
          >
            <AdoIcon name="Settings" size={16} className="shrink-0" />
            <span className="truncate">Configurações da organização</span>
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col overflow-auto">
        <PageHeader
          title={org || 'Organização'}
          subtitle={count !== undefined ? `${count} ${count === 1 ? 'projeto' : 'projetos'}` : undefined}
          actions={
            <>
              <ExternalButton url={webUrl(org)} />
              <Button variant="primary" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={() => setCreating(true)} disabled={!org}>
                Novo projeto
              </Button>
            </>
          }
        >
          <Tabs<HomeTab>
            value={tab}
            onChange={setTab}
            tabs={[
              { key: 'projects', label: 'Projetos', count },
              { key: 'workitems', label: 'Meus work items' },
              { key: 'pullrequests', label: 'Minhas pull requests' }
            ]}
          />
        </PageHeader>

        {tab === 'projects' && (
          <>
            <div className="flex flex-wrap items-center gap-3 border-b border-border bg-surface px-6 py-3">
              <div className="relative w-72">
                <AdoIcon name="Search" size={16} className="absolute top-1.5 left-2 text-muted" />
                <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Filtrar projetos" aria-label="Filtrar projetos" className="pl-8" />
              </div>
              <div className="flex-1" />
              <div className="flex overflow-hidden rounded-sm border border-border">
                <IconButton title="Visualizar em grade" aria-pressed={view === 'grid'} onClick={() => setView('grid')} className={cx('rounded-none', view === 'grid' && 'bg-surface-2 text-fg')}>
                  <LayoutGrid className="size-4" />
                </IconButton>
                <IconButton title="Visualizar em lista" aria-pressed={view === 'list'} onClick={() => setView('list')} className={cx('rounded-none', view === 'list' && 'bg-surface-2 text-fg')}>
                  <List className="size-4" />
                </IconButton>
              </div>
            </div>

            <div className="flex flex-col gap-6 p-6">
              {!q && recents.length > 0 && (
                <Section title="Recentes">
                  <div className="flex flex-wrap gap-2 p-3">
                    {recents.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={(e) => openProjectHub(p, 'boards', e.ctrlKey || e.metaKey)}
                        onMouseDown={middleGuard}
                        onAuxClick={(e) => {
                          if (e.button === 1) openProjectHub(p, 'boards', true)
                        }}
                        className="inline-flex h-7 items-center gap-1.5 rounded-sm bg-fill px-2.5 text-sm font-semibold hover:bg-fill-hover"
                      >
                        <FolderOpen className="size-3.5 text-muted" />
                        {p.name}
                      </button>
                    ))}
                  </div>
                </Section>
              )}

              <QueryView query={projects} emptyTitle="Nenhum projeto nesta organização" empty={(d) => d.length === 0}>
                {() =>
                  filtered.length === 0 ? (
                    <Empty title="Nenhum projeto encontrado" icon={<AdoIcon name="Search" size={24} />}>
                      Nenhum projeto corresponde a “{text}”.
                    </Empty>
                  ) : view === 'grid' ? (
                    <div className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-3">
                      {filtered.map((p) => (
                        <div
                          key={p.id}
                          role="button"
                          tabIndex={0}
                          onClick={(e) => openProjectHub(p, 'boards', e.ctrlKey || e.metaKey)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault()
                              openProjectHub(p, 'boards', e.ctrlKey || e.metaKey)
                            }
                          }}
                          onMouseDown={middleGuard}
                          onAuxClick={(e) => {
                            if (e.button === 1) openProjectHub(p, 'boards', true)
                          }}
                          className="group flex min-h-[124px] cursor-pointer flex-col gap-2 rounded-md bg-surface p-3 text-left shadow-sm transition-colors hover:bg-row-hover focus:outline-none focus:ring-2 focus:ring-focus"
                        >
                          <div className="flex items-start gap-2.5">
                            <ProjectAvatar name={p.name} size={36} />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="min-w-0 flex-1 truncate text-base font-semibold leading-5">{p.name}</span>
                                <Badge>{visibilityLabel(p.visibility)}</Badge>
                              </div>
                            </div>
                          </div>
                          <p className="line-clamp-2 min-h-10 text-sm text-muted">{p.description || 'Sem descrição'}</p>
                          <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                            <span className="truncate text-[12px] text-muted">
                              Atualizado <TimeAgo date={p.lastUpdateTime} />
                            </span>
                            <div
                              className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100"
                              onClick={(e) => e.stopPropagation()}
                              onAuxClick={(e) => e.stopPropagation()}
                            >
                              {hubShortcuts.map((s) => {
                                const Icon = s.icon
                                return (
                                  <IconButton
                                    key={s.hub}
                                    title={s.label}
                                    onClick={(e) => openProjectHub(p, s.hub, e.ctrlKey || e.metaKey)}
                                    onMouseDown={middleGuard}
                                    onAuxClick={(e) => {
                                      if (e.button === 1) openProjectHub(p, s.hub, true)
                                    }}
                                    className="size-6"
                                  >
                                    <Icon className="size-3.5" />
                                  </IconButton>
                                )
                              })}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <Section title={`Projetos · ${filtered.length}`}>
                      <div
                        onMouseDown={middleGuard}
                        onClickCapture={remember}
                        onAuxClick={(e) => {
                          if (e.button !== 1) return
                          const name = (e.target as HTMLElement).closest('tr')?.querySelector('.project-row-name')?.textContent
                          const p = filtered.find((x) => x.name === name)
                          if (p) openProjectHub(p, 'boards', true)
                        }}
                      >
                        <Table
                          persistKey="home.projects"
                          rows={filtered}
                          rowKey={(p) => p.id}
                          onRowClick={(p) => openProjectHub(p, 'boards', ctrlRef.current)}
                          columns={[
                            {
                              key: 'name',
                              header: 'Nome',
                              render: (p) => (
                                <span className="flex items-center gap-2">
                                  <ProjectAvatar name={p.name} size={22} />
                                  <span className="project-row-name font-semibold">{p.name}</span>
                                </span>
                              ),
                              sortValue: (p) => p.name
                            },
                            { key: 'desc', header: 'Descrição', render: (p) => <span className="block max-w-[420px] truncate text-muted">{p.description || '—'}</span> },
                            { key: 'vis', header: 'Visibilidade', render: (p) => <Badge>{visibilityLabel(p.visibility)}</Badge>, sortValue: (p) => p.visibility },
                            {
                              key: 'upd',
                              header: 'Última atualização',
                              render: (p) => (
                                <span className="text-muted">
                                  <TimeAgo date={p.lastUpdateTime} />
                                </span>
                              ),
                              sortValue: (p) => p.lastUpdateTime
                            }
                          ]}
                        />
                      </div>
                    </Section>
                  )
                }
              </QueryView>
            </div>
          </>
        )}
        {tab === 'workitems' && <MyWorkItemsTab org={org} />}
        {tab === 'pullrequests' && <MyPullRequestsTab org={org} />}
      </div>

      <CreateProjectModal org={org} open={creating} onClose={() => setCreating(false)} />
    </div>
  )
}
