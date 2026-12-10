// Tela Commits: lista por branch com filtros, coluna de grafo, selos de branch/tag, PR e build vinculados,
// busca por ID, modos de histórico e paginação; detalhe com metadados, pais, arquivos alterados e diff.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  Avatar,
  Button,
  Code,
  Empty,
  ErrorBox,
  ExternalButton,
  Field,
  Input,
  Loading,
  PageHeader,
  Select,
  StatusIcon,
  Toolbar,
  ToolbarGroup,
  ToolbarSearch,
  TimeAgo,
  cx,
  useResizableColumns
} from '@/components/ui'
import { adoList, seg, webUrl } from '@/lib/api'
import { useScope } from '@/lib/context'
import { AdoIcon } from '@/components/AdoIcon'
import { RepoGate, RepoSwitcher, VersionSelect, useReposBase, useVersion } from './repoParts'
import { firstLine, repoKey, repoPath, shortHash, versionQuery, versionToStr, type GitCommit, type GitRepo, type Version } from './repoApi'
import { GraphCell, buildGraph, graphWidth } from './historyParts/CommitGraph'
import { CommitDetail } from './historyParts/CommitDetail'
import { CommitMenu } from './historyParts/CommitMenu'
import { EmptyRepoGate } from './historyParts/EmptyRepoGate'
import { findCommit, useBuildStates, usePrsByCommit, useRefBadges, type BuildState } from './historyParts/commitData'

// Mantido aqui para quem já importa de './CommitsScreen' (PullRequestScreen).
export { fileText } from './historyParts/common'

const PAGE = 50
const GRAPH_KEY = 'devops-desktop:repos:commits:graph'
type HistoryMode = 'fullHistory' | 'simplifiedHistory' | 'firstParent'
const EMPTY = { author: '', itemPath: '', from: '', to: '' }

function BuildIcon({ state }: { state?: BuildState }) {
  if (state === 'done') return <StatusIcon zone="done" size={14} title="Build com sucesso" />
  if (state === 'fail') return <StatusIcon zone="fail" size={14} title="Build com falha" />
  if (state === 'progress') return <StatusIcon zone="progress" size={14} title="Build em andamento" />
  return null
}

export function CommitsScreen() {
  return (
    <RepoGate>
      {(repo) => (
        <EmptyRepoGate repo={repo} title="Commits" screen="commits">
          <CommitsView repo={repo} />
        </EmptyRepoGate>
      )}
    </RepoGate>
  )
}

function CommitsView({ repo }: { repo: GitRepo }) {
  const { org, project } = useScope()
  const base = useReposBase()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [version, setVersion] = useVersion(repo)
  const [author, setAuthor] = useState('')
  const [itemPath, setItemPath] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [applied, setApplied] = useState(EMPTY)
  const [mode, setMode] = useState<HistoryMode>('fullHistory')
  const [page, setPage] = useState(0)
  const [showGraph, setShowGraph] = useState(() => localStorage.getItem(GRAPH_KEY) !== '0')
  const [idText, setIdText] = useState('')
  const [idErr, setIdErr] = useState<string | null>(null)
  const [searching, setSearching] = useState(false)
  const selected = params.get('c')
  const defaultBranch = (repo.defaultBranch ?? 'refs/heads/main').replace(/^refs\/heads\//, '')

  const commits = useQuery({
    queryKey: repoKey(org, project, 'commits', repo.name, versionToStr(version), applied, mode, page),
    queryFn: () =>
      adoList<GitCommit>({
        org,
        path: `${repoPath(project, repo.name)}/commits`,
        query: {
          ...versionQuery(version, 'searchCriteria.itemVersion'),
          'searchCriteria.author': applied.author || undefined,
          'searchCriteria.itemPath': applied.itemPath || undefined,
          'searchCriteria.historyMode': mode === 'fullHistory' ? undefined : mode,
          'searchCriteria.fromDate': applied.from ? new Date(applied.from + 'T00:00:00').toISOString() : undefined,
          'searchCriteria.toDate': applied.to ? new Date(applied.to + 'T23:59:59').toISOString() : undefined,
          $top: PAGE,
          $skip: page * PAGE
        }
      })
  })
  const list = commits.data ?? []
  const ids = list.map((c) => c.commitId)
  const graph = buildGraph(list)
  const prs = usePrsByCommit(org, project, repo.name, ids)
  const builds = useBuildStates(org, project, repo.name, ids)
  const badges = useRefBadges(org, project, repo.name)
  const target = version.type === 'branch' ? version.name : defaultBranch

  // Larguras são preferência: encolhem na proporção até o mínimo; a sobra vai para a Mensagem (texto principal)
  const cols: { key: string; width?: number; flex?: boolean; minWidth?: number }[] = [
    ...(showGraph ? [{ key: 'graph', width: graphWidth(graph.lanes) + 8, minWidth: graphWidth(graph.lanes) + 8 }] : []),
    { key: 'hash', width: 96, minWidth: 88 },
    { key: 'message', flex: true, minWidth: 200 },
    { key: 'author', width: 192, minWidth: 120 },
    { key: 'date', width: 160, minWidth: 112 },
    { key: 'changes', width: 112, minWidth: 96 },
    { key: 'actions', width: 44 }
  ]
  const rz = useResizableColumns('repos.commits', cols)
  const th = (k: string, label: string, cls = 'text-left', hideLabel = false) => (
    <th data-col={k} style={{ width: rz.width(k) }} className={cx('colhead relative h-8 overflow-visible px-3', cls)}>
      {hideLabel ? <span className="sr-only">{label}</span> : label}
      {rz.handle(k)}
    </th>
  )

  const select = (sha: string | null) => {
    const p = new URLSearchParams(params)
    if (sha) p.set('c', sha)
    else p.delete('c')
    setParams(p)
  }
  const apply = () => {
    setPage(0)
    setApplied({ author: author.trim(), itemPath: itemPath.trim(), from, to })
  }
  const searchId = async () => {
    const id = idText.trim()
    if (!id) return
    setSearching(true)
    setIdErr(null)
    const found = await findCommit(org, project, repo.name, id)
    setSearching(false)
    if (found) select(found.commitId)
    else setIdErr('Commit não encontrado. Informe o ID completo (40 caracteres).')
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        title="Commits"
        subtitle={repo.name}
        actions={
          <>
            <RepoSwitcher screen="commits" repo={repo} />
            <ExternalButton url={webUrl(org, `${seg(project)}/_git/${seg(repo.name)}/commits`)} />
          </>
        }
      />
      <Toolbar>
        <div className="flex min-w-72 flex-1 items-center gap-1">
          <ToolbarSearch
            placeholder="Buscar por ID do commit"
            aria-label="Buscar por ID do commit"
            value={idText}
            onChange={(e) => { setIdText(e.target.value); setIdErr(null) }}
            onKeyDown={(e) => e.key === 'Enter' && void searchId()}
          />
          <Button icon={<AdoIcon name="Search" size={16} />} loading={searching} onClick={() => void searchId()}>
            Buscar
          </Button>
        </div>
        <ToolbarGroup>
          <VersionSelect org={org} project={project} repo={repo.name} value={version} onChange={(v: Version) => { setVersion(v); setPage(0) }} />
          <Select
            aria-label="Modo de histórico"
            title="Modo de histórico (a API aplica o modo junto do filtro de caminho)"
            className="w-44"
            value={mode}
            onChange={(e) => { setMode(e.target.value as HistoryMode); setPage(0) }}
          >
            <option value="fullHistory">Histórico completo</option>
            <option value="simplifiedHistory">Histórico simples</option>
            <option value="firstParent">Primeiro pai</option>
          </Select>
          <Button
            variant="ghost"
            aria-pressed={showGraph}
            className={cx(showGraph && 'bg-tint!')}
            icon={<AdoIcon name="Network" size={16} />}
            onClick={() => {
              localStorage.setItem(GRAPH_KEY, showGraph ? '0' : '1')
              setShowGraph(!showGraph)
            }}
          >
            Grafo
          </Button>
        </ToolbarGroup>
        <ToolbarGroup>
          <Input className="w-36" placeholder="Autor" value={author} onChange={(e) => setAuthor(e.target.value)} />
          <Input className="w-48" placeholder="Caminho (ex.: /src)" value={itemPath} onChange={(e) => setItemPath(e.target.value)} />
        </ToolbarGroup>
        <ToolbarGroup>
          <Field label="De" className="flex-row items-center gap-2">
            <Input type="date" className="w-36" value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label="Até" className="flex-row items-center gap-2">
            <Input type="date" className="w-36" value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
          <Button onClick={apply}>Filtrar</Button>
          <Button
            variant="ghost"
            onClick={() => {
              setAuthor('')
              setItemPath('')
              setFrom('')
              setTo('')
              setPage(0)
              setApplied(EMPTY)
            }}
          >
            Limpar
          </Button>
        </ToolbarGroup>
      </Toolbar>
      {idErr && <div className="px-6 pb-1 text-[12px] text-fail-ink">{idErr}</div>}
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="scroll min-h-0 flex-1 overflow-auto bg-surface">
            {commits.isLoading ? (
              <Loading label="Carregando commits…" />
            ) : commits.isError ? (
              <ErrorBox error={commits.error} onRetry={() => commits.refetch()} />
            ) : list.length === 0 ? (
              <Empty title="Nenhum commit encontrado" />
            ) : (
              <table className={cx('w-full border-collapse text-sm', rz.custom && '[&_td]:overflow-hidden')} style={rz.tableStyle}>
                <thead className="sticky top-0 z-[1] bg-surface">
                  <tr className="border-b border-border">
                    {showGraph && th('graph', 'Grafo', 'px-0 text-left', true)}
                    {th('hash', 'Hash')}
                    {th('message', 'Mensagem')}
                    {th('author', 'Autor')}
                    {th('date', 'Data')}
                    {th('changes', 'Mudanças', 'text-right')}
                    <th data-col="actions" style={{ width: rz.width('actions') }} className="h-8" />
                  </tr>
                </thead>
                <tbody>
                  {list.map((c, i) => {
                    const pr = prs.data?.[c.commitId]?.[0]
                    const bs = badges.get(c.commitId) ?? []
                    return (
                      <tr
                        key={c.commitId}
                        onClick={() => select(c.commitId)}
                        className={cx('h-8 cursor-pointer border-b border-grid-line hover:bg-row-hover', selected === c.commitId && 'bg-row-selected')}
                      >
                        {showGraph && (
                          <td className="p-0 pl-1">
                            <GraphCell row={graph.rows[i]!} lanes={graph.lanes} />
                          </td>
                        )}
                        <td className="px-3">
                          <Code>{shortHash(c.commitId)}</Code>
                        </td>
                        <td className="max-w-0 px-3">
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="truncate" title={c.comment}>{firstLine(c.comment)}</span>
                            {bs.slice(0, 3).map((b) => (
                              <span key={b.kind + b.name} className="inline-flex shrink-0 items-center gap-1 rounded-full bg-fill px-2 text-[12px] text-muted">
                                {b.kind === 'tag' ? <AdoIcon name="Tag" size={12} /> : <AdoIcon name="OpenSource" size={12} />}
                                {b.name}
                              </span>
                            ))}
                            {bs.length > 3 && <span className="shrink-0 text-[12px] text-muted">+{bs.length - 3}</span>}
                            {pr && (
                              <button
                                type="button"
                                className="narrow inline-flex shrink-0 items-center gap-1 text-[12px] text-link hover:text-link-hover hover:underline"
                                title={pr.title}
                                onClick={(e) => { e.stopPropagation(); navigate(`${base}/pullrequest/${seg(repo.name)}/${pr.pullRequestId}`) }}
                              >
                                <AdoIcon name="BranchPullRequest" size={14} />!{pr.pullRequestId}
                              </button>
                            )}
                            <BuildIcon state={builds[c.commitId]} />
                          </div>
                        </td>
                        <td className="px-3">
                          <span className="inline-flex min-w-0 items-center gap-1.5">
                            <Avatar name={c.author.name} size={20} />
                            <span className="truncate">{c.author.name}</span>
                          </span>
                        </td>
                        <td className="px-3 whitespace-nowrap text-muted">
                          <TimeAgo date={c.author.date} />
                        </td>
                        <td className="narrow px-3 text-right whitespace-nowrap text-[12px]">
                          <span className="text-done-ink">+{c.changeCounts?.Add ?? 0}</span>{' '}
                          <span className="text-progress-ink">~{c.changeCounts?.Edit ?? 0}</span>{' '}
                          <span className="text-fail-ink">−{c.changeCounts?.Delete ?? 0}</span>
                        </td>
                        <td className="px-1 text-right">
                          <CommitMenu org={org} project={project} repo={repo} commitId={c.commitId} defaultTarget={target} />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>
          <div className="flex items-center justify-end gap-2 border-t border-border bg-surface px-4 py-2">
            <span className="narrow text-[12px] text-muted">Página {page + 1}</span>
            <Button variant="ghost" icon={<AdoIcon name="ChevronLeft" size={16} />} disabled={page === 0 || commits.isFetching} onClick={() => setPage((p) => p - 1)}>
              Anterior
            </Button>
            <Button variant="ghost" disabled={!commits.data || commits.data.length < PAGE || commits.isFetching} onClick={() => setPage((p) => p + 1)}>
              Próxima <AdoIcon name="ChevronRight" size={16} />
            </Button>
          </div>
        </div>
        {selected && (
          <CommitDetail org={org} project={project} repo={repo} sha={selected} defaultTarget={target} onClose={() => select(null)} onSelect={select} />
        )}
      </div>
    </div>
  )
}
