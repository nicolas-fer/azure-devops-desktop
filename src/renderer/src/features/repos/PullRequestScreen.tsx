// Detalhe da pull request: cabeçalho (!ID, estado, branches), abas Visão geral / Arquivos /
// Atualizações / Commits, e o rail direito (PrRail). Segue o draft aprovado .superdesign/tmp/repos-pr.html.
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Check, CheckCheck, Circle, Clock, GitCommitHorizontal, GitMerge, MessageSquare, UserPlus, X, type LucideIcon } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
import {
  Avatar,
  Badge,
  Button,
  Code,
  Empty,
  ErrorBox,
  IdCell,
  Loading,
  Markdown,
  PageHeader,
  Section,
  StateLabel,
  Tabs,
  Textarea,
  TimeAgo,
  Input,
  formatDate
} from '@/components/ui'
import { DiffViewer } from '@/components/CodeEditor'
import { seg, webUrl, type IdentityRef } from '@/lib/api'
import { useScope } from '@/lib/context'
import { prZone } from '@/lib/zones'
import { changePath, useRepos, repoKey, shortHash, shortRef, useRepoMutation, type GitChange, type GitPullRequest, type PrComment, type PrIteration, type PrThread } from './repoApi'
import { useReposBase } from './repoParts'
import { PrRail } from './PrRail'
import { NewThreadForm, ThreadCard } from './PrThreads'
import { fileText } from './CommitsScreen'
import {
  patchPrReq,
  prPath,
  prStateZone,
  usePrChanges,
  usePrCommits,
  usePrIterations,
  usePrThreads,
  usePullRequest
} from './prData'
import { ado } from '@/lib/api'
import { PrFilesPane } from './PrFilesTree'
import { AiReviewTab } from './AiReviewTab'
import { ConflictsTab } from './prParts/ConflictsTab'
import { EditableTitle } from './prParts/EditableTitle'
import { OverviewTimeline } from './prParts/OverviewTimeline'
import { PrHeaderBar } from './prParts/PrHeaderBar'
import { BinaryPreview, fileKind } from './prParts/BinaryPreview'
import { CommentBox } from './prParts/CommentBox'
import { FilesControls, matchesChangeFilter, type ChangeFilter } from './prParts/FilesControls'
import { useViewedFiles } from './prParts/viewed'

type PrTab = 'visao' | 'arquivos' | 'atualizacoes' | 'commits' | 'conflitos' | 'ia'

const STATE_LABEL: Record<string, string> = { new: 'Rascunho', progress: 'Ativo', fail: 'Conflito', done: 'Concluído', idle: 'Abandonado' }

const isSystemThread = (t: PrThread) => t.comments.some((c) => c.commentType === 'system')

export function PullRequestScreen() {
  const { repo: repoParam, id = '' } = useParams()
  const { org, project } = useScope()
  const repos = useRepos(org, project)
  if (!repoParam) return <Empty title="Repositório não informado" />
  if (repos.isLoading) return <Loading />
  if (repos.isError) return <ErrorBox error={repos.error} onRetry={() => repos.refetch()} />
  const repo = repos.data?.find((r) => r.name === repoParam)
  if (!repo) return <Empty title="Repositório não encontrado" />
  return <PrView org={org} project={project} repo={repo.name} id={id} />
}

function PrView({ org, project, repo, id }: { org: string; project: string; repo: string; id: string }) {
  const navigate = useNavigate()
  const base = useReposBase()
  const [params, setParams] = useSearchParams()
  const pr = usePullRequest(org, project, repo, id)
  const tab = (params.get('tab') as PrTab) || 'visao'
  // A aba Revisão IA, uma vez aberta, continua montada enquanto o PR estiver aberto
  const [aiOpened, setAiOpened] = useState(tab === 'ia')
  useEffect(() => {
    if (tab === 'ia') setAiOpened(true)
  }, [tab])
  const setTab = (t: PrTab) => {
    const p = new URLSearchParams(params)
    p.set('tab', t)
    setParams(p)
  }
  const threads = usePrThreads(org, project, repo, id)
  const iterations = usePrIterations(org, project, repo, id)
  const commits = usePrCommits(org, project, repo, id)
  const changes = usePrChanges(org, project, repo, id, lastIterationId(iterations.data), null)

  if (pr.isLoading) return <Loading label="Carregando pull request…" />
  if (pr.isError) return <ErrorBox error={pr.error} onRetry={() => pr.refetch()} />
  if (!pr.data) return null
  const p = pr.data
  const zone = prZone(p.status, p.isDraft, p.mergeStatus)
  const url = webUrl(org, `${seg(project)}/_git/${seg(repo)}/pullrequest/${p.pullRequestId}`)

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        variant="entity"
        idPrefix={'!' + p.pullRequestId}
        title={<EditableTitle org={org} project={project} pr={p} />}
        breadcrumb={
          <button className="hover:text-fg" onClick={() => navigate(`${base}/pullrequests/${seg(repo)}`)}>
            {repo} / Pull requests
          </button>
        }
        actions={
          <>
            <PrHeaderBar org={org} project={project} pr={p} url={url} />
          </>
        }
      >
        <div className="flex flex-wrap items-center gap-2 pb-2 text-[12px] text-muted">
          <StateLabel zone={zone}>{STATE_LABEL[zone]}</StateLabel>
          {p.isDraft && <Badge>rascunho</Badge>}
          <span className="inline-flex items-center gap-1.5">
            <Avatar identity={p.createdBy} size={20} />
            <span className="font-medium text-fg">{p.createdBy.displayName}</span>
            <span>quer mesclar</span>
          </span>
          <Code>{shortRef(p.sourceRefName)}</Code>
          <span>→</span>
          <Code>{shortRef(p.targetRefName)}</Code>
          <span>· <TimeAgo date={p.creationDate} /></span>
        </div>
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'visao', label: 'Visão geral' },
            { key: 'arquivos', label: 'Arquivos', count: changes.data?.changeEntries.length },
            { key: 'atualizacoes', label: 'Atualizações', count: iterations.data?.length },
            { key: 'commits', label: 'Commits', count: commits.data?.length },
            ...(p.mergeStatus === 'conflicts' ? [{ key: 'conflitos' as const, label: 'Conflitos' }] : []),
            { key: 'ia', label: 'Revisão IA' }
          ]}
        />
      </PageHeader>
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {tab === 'visao' && <OverviewTab org={org} project={project} pr={p} threads={threads} />}
          {tab === 'arquivos' && <FilesTab org={org} project={project} pr={p} iterations={iterations} threads={threads} />}
          {tab === 'atualizacoes' && <UpdatesTab iterations={iterations} onOpenFiles={(n) => {
            const q = new URLSearchParams(params)
            q.set('tab', 'arquivos')
            q.set('iter', String(n))
            q.delete('cmp')
            setParams(q)
          }} />}
          {tab === 'commits' && <CommitsTab commits={commits} />}
          {tab === 'conflitos' && <ConflictsTab org={org} project={project} pr={p} url={url} />}
          {/* Revisão IA fica montada depois de aberta (só escondida), para não matar a sessão do claude ao trocar de aba */}
          {(tab === 'ia' || aiOpened) && (
            <div className={tab === 'ia' ? 'flex min-h-0 flex-1 flex-col' : 'hidden'}>
              <AiReviewTab org={org} project={project} pr={p} />
            </div>
          )}
        </div>
        {tab !== 'ia' && <PrRail org={org} project={project} pr={p} />}
      </div>
    </div>
  )
}

function lastIterationId(list?: PrIteration[]) {
  return list && list.length ? list[list.length - 1]!.id : null
}

function OverviewTab({
  org,
  project,
  pr,
  threads
}: {
  org: string
  project: string
  pr: GitPullRequest
  threads: { data?: PrThread[]; isLoading: boolean; isError: boolean; error: unknown; refetch: () => unknown }
}) {
  const [editing, setEditing] = useState(false)
  const [desc, setDesc] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const save = useRepoMutation(org, project, (body: Record<string, unknown>) => ado({ org, ...patchPrReq(project, pr.repository.name, pr.pullRequestId, body) }))

  return (
    <div className="scroll flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-4">
      <Section
        title="Descrição"
        actions={
          !editing && (
            <Button size="sm" variant="ghost" icon={<AdoIcon name="Edit" size={14} />} onClick={() => { setDesc(pr.description ?? ''); setEditing(true) }}>
              Editar
            </Button>
          )
        }
      >
        <div className="p-4">
          {editing ? (
            <div className="flex flex-col gap-2">
              <CommentBox org={org} project={project} pr={pr} value={desc} onChange={setDesc} placeholder="Descreva a pull request…" />
              {err && <div className="text-[12px] text-fail-ink">{err}</div>}
              <div className="flex justify-end gap-2">
                <Button onClick={() => setEditing(false)}>Cancelar</Button>
                <Button variant="primary" loading={save.isPending} onClick={() => save.mutate({ description: desc }, { onSuccess: () => setEditing(false), onError: (e) => setErr(e instanceof Error ? e.message : String(e)) })}>
                  Salvar
                </Button>
              </div>
            </div>
          ) : pr.description ? (
            <Markdown>{pr.description}</Markdown>
          ) : (
            <span className="text-muted">Sem descrição.</span>
          )}
        </div>
      </Section>

      <OverviewTimeline org={org} project={project} pr={pr} threads={threads} describe={(t) => describeActivity(t, pr)} />
    </div>
  )
}

function FilesTab({
  org,
  project,
  pr,
  iterations,
  threads
}: {
  org: string
  project: string
  pr: GitPullRequest
  iterations: { data?: PrIteration[]; isLoading: boolean; isError: boolean; error: unknown; refetch: () => unknown }
  threads: { data?: PrThread[] }
}) {
  const [params, setParams] = useSearchParams()
  const [file, setFile] = useState<string | null>(null)
  const [side, setSide] = useState(true)
  const [line, setLine] = useState('')
  const [commenting, setCommenting] = useState(false)
  const [lineEnd, setLineEnd] = useState('')
  const [filter, setFilter] = useState<ChangeFilter>('all')
  const [showComments, setShowComments] = useState(true)
  const [collapsedFiles, setCollapsedFiles] = useState<Set<string>>(() => new Set())
  const [focusThread, setFocusThread] = useState<number | null>(null)
  const viewedStore = useViewedFiles(org, project, pr)
  const list = iterations.data ?? []
  const iterParam = Number(params.get('iter'))
  const cmpParam = Number(params.get('cmp'))
  const iter = list.find((i) => i.id === iterParam) ?? list[list.length - 1]
  const cmp = list.find((i) => i.id === cmpParam && i.id !== iter?.id)
  const repo = pr.repository.name
  const id = String(pr.pullRequestId)
  const changes = usePrChanges(org, project, repo, id, iter?.id ?? null, cmp?.id ?? null)

  const setParam = (k: string, v: string | null) => {
    const p = new URLSearchParams(params)
    if (v) p.set(k, v)
    else p.delete(k)
    setParams(p)
  }

  const entries = useMemo(
    () => (changes.data?.changeEntries ?? []).slice().sort((a, b) => changePath(a).localeCompare(changePath(b), 'pt-BR')),
    [changes.data]
  )
  const shown = useMemo(() => entries.filter((e) => matchesChangeFilter(e.changeType, filter)), [entries, filter])
  const treeItems = useMemo(() => shown.map((e) => ({ path: changePath(e), changeType: e.changeType })), [shown])
  const selected = shown.find((e) => changePath(e) === file) ?? shown[0]
  const revOf = (e: GitChange) => e.item.objectId ?? ''
  const viewedSet = new Set(entries.filter((e) => viewedStore.isViewed(changePath(e), revOf(e))).map(changePath))
  // Comentários de arquivo, em ordem de caminho e linha, para navegar entre eles
  const allFileThreads = (threads.data ?? [])
    .filter((t) => t.threadContext?.filePath && !t.comments.some((c) => c.commentType === 'system'))
    .sort((a, b) => a.threadContext!.filePath.localeCompare(b.threadContext!.filePath, 'pt-BR') || (a.threadContext!.rightFileStart?.line ?? 0) - (b.threadContext!.rightFileStart?.line ?? 0))
  const stepComment = (dir: 1 | -1) => {
    if (allFileThreads.length === 0) return
    const cur = allFileThreads.findIndex((t) => t.id === focusThread)
    const next = allFileThreads[cur < 0 ? (dir === 1 ? 0 : allFileThreads.length - 1) : (cur + dir + allFileThreads.length) % allFileThreads.length]
    setFilter('all')
    setFile(next.threadContext!.filePath)
    setShowComments(true)
    setFocusThread(next.id)
  }
  useEffect(() => {
    if (focusThread) document.getElementById(`pr-thread-${focusThread}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [focusThread, file, showComments])
  const fileThreads = (threads.data ?? []).filter((t) => t.threadContext?.filePath === (selected ? changePath(selected) : undefined))

  if (iterations.isLoading) return <Loading label="Carregando iterações…" />
  if (iterations.isError) return <ErrorBox error={iterations.error} onRetry={() => iterations.refetch()} />

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface px-4 py-2">
        <label className="flex items-center gap-2 text-[12px] text-muted">
          Versão
          <select
            className="h-7 rounded-sm border border-field-border bg-field px-2 text-sm"
            value={!cmp && iter?.id === list[list.length - 1]?.id ? 'all' : cmp && iter && cmp.id === iter.id - 1 ? 'u' + iter.id : !cmp && iter ? 'u' + iter.id : 'custom'}
            onChange={(e) => {
              const v = e.target.value
              const p = new URLSearchParams(params)
              if (v === 'all') {
                p.delete('iter')
                p.delete('cmp')
              } else if (v.startsWith('u')) {
                const n = Number(v.slice(1))
                p.set('iter', String(n))
                if (n > 1) p.set('cmp', String(n - 1))
                else p.delete('cmp')
              }
              setParams(p)
            }}
          >
            <option value="all">Todas as alterações</option>
            {list.map((i) => (
              <option key={i.id} value={'u' + i.id}>
                Atualização {i.id}
              </option>
            ))}
            {!!cmp && !!iter && cmp.id !== iter.id - 1 && <option value="custom">Personalizado ({cmp.id} → {iter.id})</option>}
          </select>
        </label>
        <label className="flex items-center gap-2 text-[12px] text-muted">
          Comparar com
          <select className="h-7 rounded-sm border border-field-border bg-field px-2 text-sm" value={cmp?.id ?? ''} onChange={(e) => setParam('cmp', e.target.value || null)}>
            <option value="">Base do PR</option>
            {list.filter((i) => i.id !== iter?.id).map((i) => (
              <option key={i.id} value={i.id}>
                #{i.id}
              </option>
            ))}
          </select>
        </label>
        <div className="flex-1" />
        <Button size="sm" variant="ghost" onClick={() => setSide((s) => !s)}>
          {side ? 'Diff inline' : 'Lado a lado'}
        </Button>
      </div>
      <FilesControls
        viewedCount={viewedSet.size}
        total={entries.length}
        filter={filter}
        onFilter={setFilter}
        showComments={showComments}
        onToggleComments={() => setShowComments((v) => !v)}
        commentCount={allFileThreads.length}
        onPrev={() => stepComment(-1)}
        onNext={() => stepComment(1)}
        collapsed={selected ? collapsedFiles.has(changePath(selected)) : false}
        onToggleCollapsed={() =>
          selected &&
          setCollapsedFiles((s) => {
            const n = new Set(s)
            const k = changePath(selected)
            if (n.has(k)) n.delete(k)
            else n.add(k)
            return n
          })
        }
      />
      {changes.isLoading ? (
        <Loading label="Carregando arquivos…" />
      ) : changes.isError ? (
        <ErrorBox error={changes.error} onRetry={() => changes.refetch()} />
      ) : entries.length === 0 ? (
        <Empty title="Nenhum arquivo alterado" />
      ) : (
        <PrFilesPane
          items={treeItems}
          selectedPath={selected ? changePath(selected) : undefined}
          onSelect={setFile}
          viewed={viewedSet}
          onToggleViewed={(p) => {
            const e = entries.find((x) => changePath(x) === p)
            if (e) viewedStore.toggle(p, revOf(e))
          }}
        >
          {selected && (
            <div className="flex items-center gap-3 border-b border-border bg-surface-2 px-3 py-1 text-[12px]">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={viewedSet.has(changePath(selected))}
                  onChange={() => viewedStore.toggle(changePath(selected), revOf(selected))}
                  className="accent-[var(--color-accent)]"
                />
                Visto
              </label>
              <span className="min-w-0 flex-1 truncate font-mono">{changePath(selected)}</span>
              <span className="text-muted">{selected.changeType}</span>
            </div>
          )}
          {selected &&
            !collapsedFiles.has(changePath(selected)) &&
            (fileKind(changePath(selected)) === 'text' ? (
              <FileDiffPr org={org} project={project} repo={repo} pr={pr} iter={iter} cmp={cmp} change={selected} sideBySide={side} />
            ) : (
              <BinaryPreview org={org} project={project} repo={repo} pr={pr} iter={iter} cmp={cmp} change={selected} />
            ))}
          {selected && showComments && (
            <div className="scroll max-h-[45%] overflow-auto border-t border-border bg-surface p-3">
              <div className="mb-2 flex items-center gap-2">
                <span className="flex-1 text-base font-semibold">Comentários no arquivo</span>
                {!commenting && (
                  <Button size="sm" onClick={() => setCommenting(true)}>
                    Comentar
                  </Button>
                )}
              </div>
              {commenting && (
                <div className="mb-3 flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-3 text-[12px] text-muted">
                    <label className="flex items-center gap-2">
                      Linha inicial (lado novo)
                      <Input className="h-7 w-24" type="number" min={1} value={line} onChange={(e) => setLine(e.target.value)} />
                    </label>
                    <label className="flex items-center gap-2">
                      Linha final
                      <Input className="h-7 w-24" type="number" min={Number(line) || 1} value={lineEnd} disabled={!line} onChange={(e) => setLineEnd(e.target.value)} />
                    </label>
                    <span>Sem linha, o comentário vale para o arquivo inteiro.</span>
                  </div>
                  <NewThreadForm
                    org={org}
                    project={project}
                    pr={pr}
                    filePath={changePath(selected)}
                    line={Number(line) || undefined}
                    endLine={Number(lineEnd) || undefined}
                    placeholder="Comentário no arquivo ou nas linhas indicadas…"
                    onDone={() => setCommenting(false)}
                  />
                </div>
              )}
              <div className="flex flex-col gap-2">
                {fileThreads.map((t) => (
                  <div key={t.id} id={`pr-thread-${t.id}`}>
                    <ThreadCard org={org} project={project} pr={pr} thread={t} />
                  </div>
                ))}
                {fileThreads.length === 0 && !commenting && <div className="text-[12px] text-muted">Nenhum comentário neste arquivo.</div>}
              </div>
            </div>
          )}
        </PrFilesPane>
      )}
    </div>
  )
}

/** Diff de um arquivo entre o alvo e a iteração (ou entre duas iterações). */
function FileDiffPr({
  org,
  project,
  repo,
  pr,
  iter,
  cmp,
  change,
  sideBySide
}: {
  org: string
  project: string
  repo: string
  pr: GitPullRequest
  iter?: PrIteration
  cmp?: PrIteration
  change: GitChange
  sideBySide: boolean
}) {
  const path = changePath(change)
  // Renomeado ou excluído: o lado original está no caminho antigo
  const origPath = change.originalPath ?? path
  const modCommit = iter?.sourceRefCommit?.commitId
  const origCommit = cmp ? cmp.sourceRefCommit?.commitId : (iter?.targetRefCommit ?? iter?.commonRefCommit)?.commitId
  const orig = useQuery({
    queryKey: repoKey(org, project, 'pr-diff-o', repo, pr.pullRequestId, origCommit ?? '', origPath),
    enabled: !!origCommit && change.changeType !== 'add',
    queryFn: () => fileText(org, project, repo, origPath, { type: 'commit', name: origCommit! })
  })
  const mod = useQuery({
    queryKey: repoKey(org, project, 'pr-diff-m', repo, pr.pullRequestId, modCommit ?? '', path),
    enabled: !!modCommit && change.changeType !== 'delete',
    queryFn: () => fileText(org, project, repo, path, { type: 'commit', name: modCommit! })
  })
  if (orig.isLoading || mod.isLoading) return <Loading label="Carregando diff…" />
  if (orig.isError) return <ErrorBox error={orig.error} />
  if (mod.isError) return <ErrorBox error={mod.error} />
  return (
    <div className="min-h-0 flex-1">
      <DiffViewer original={orig.data ?? ''} modified={mod.data ?? ''} path={path} sideBySide={sideBySide} />
    </div>
  )
}

function UpdatesTab({
  iterations,
  onOpenFiles
}: {
  iterations: { data?: PrIteration[]; isLoading: boolean; isError: boolean; error: unknown; refetch: () => unknown }
  onOpenFiles: (n: number) => void
}) {
  if (iterations.isLoading) return <Loading label="Carregando atualizações…" />
  if (iterations.isError) return <ErrorBox error={iterations.error} onRetry={() => iterations.refetch()} />
  const list = [...(iterations.data ?? [])].reverse()
  if (list.length === 0) return <Empty title="Sem atualizações" />
  return (
    <div className="scroll flex-1 overflow-auto p-4">
      <ul className="flex flex-col">
        {list.map((i) => (
          <li key={i.id} className="flex items-center gap-3 border-b border-border py-2">
            <IdCell className="w-14 text-right">#{i.id}</IdCell>
            <Avatar identity={i.author} size={22} />
            <div className="min-w-0 flex-1">
              <div className="truncate">{i.description ?? 'Atualização'}</div>
              <div className="text-[12px] text-muted">
                {i.author.displayName} · {formatDate(i.updatedDate)}
                {i.sourceRefCommit && <> · <Code>{shortHash(i.sourceRefCommit.commitId)}</Code></>}
              </div>
            </div>
            <Button size="sm" variant="ghost" onClick={() => onOpenFiles(i.id)}>
              Ver arquivos
            </Button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function CommitsTab({ commits }: { commits: { data?: { commitId: string; comment: string; author: { name: string; date: string } }[]; isLoading: boolean; isError: boolean; error: unknown; refetch: () => unknown } }) {
  if (commits.isLoading) return <Loading label="Carregando commits…" />
  if (commits.isError) return <ErrorBox error={commits.error} onRetry={() => commits.refetch()} />
  const list = commits.data ?? []
  if (list.length === 0) return <Empty title="Nenhum commit neste PR" />
  return (
    <div className="scroll flex-1 overflow-auto p-4">
      <ul className="flex flex-col">
        {list.map((c) => (
          <li key={c.commitId} className="flex items-center gap-3 border-b border-border py-2">
            <GitCommitHorizontal className="size-4 text-muted" />
            <Code>{shortHash(c.commitId)}</Code>
            <span className="min-w-0 flex-1 truncate">{c.comment.split('\n')[0]}</span>
            <span className="text-[12px] text-muted">{c.author.name}</span>
            <span className="whitespace-nowrap text-[12px] text-muted"><TimeAgo date={c.author.date} /></span>
          </li>
        ))}
      </ul>
    </div>
  )
}

// ---------------------------------------------------------------- Atividade (threads de sistema)

function voteVerb(v: number): string | null {
  switch (v) {
    case 10:
      return 'aprovou'
    case 5:
      return 'aprovou com sugestões'
    case -5:
      return 'pediu ajustes ao autor'
    case -10:
      return 'rejeitou'
    case 0:
      return 'redefiniu o voto'
    default:
      return null
  }
}

function voteIcon(v: number): LucideIcon {
  switch (v) {
    case 10:
      return Check
    case 5:
      return CheckCheck
    case -5:
      return Clock
    case -10:
      return X
    default:
      return Circle
  }
}

const isNum = (v: unknown) => v !== null && v !== undefined && v !== '' && typeof v !== 'boolean' && isFinite(Number(v))

/** Primeiro valor de propriedade do thread cuja chave passa em keyPred (e o valor em valPred). */
function findProp(t: PrThread, keyPred: (k: string) => boolean, valPred?: (v: unknown) => boolean): unknown {
  for (const [k, p] of Object.entries(t.properties ?? {})) {
    const v = p?.$value
    if (keyPred(k) && (!valPred || valPred(v))) return v ?? undefined
  }
  return undefined
}

/** Nome da identidade: revisores da PR, identidades do thread ou o autor da PR. */
function identityName(t: PrThread, pr: GitPullRequest, id: unknown): string | null {
  if (typeof id !== 'string' || !id) return null
  return pr.reviewers.find((r) => r.id === id)?.displayName ?? t.identities?.[id]?.displayName ?? (pr.createdBy.id === id ? pr.createdBy.displayName : null)
}

/** Autor de sistema (ex. Microsoft.VisualStudio.Services.TFS) vira o ator real quando dá para resolver, senão "Sistema". */
function isServiceAuthor(a: IdentityRef): boolean {
  return /Microsoft\.VisualStudio|TFS/i.test(`${a.displayName ?? ''} ${a.uniqueName ?? ''}`)
}

function actorOf(c: PrComment, t: PrThread, pr: GitPullRequest, idValue?: unknown): string {
  const byProp = identityName(t, pr, idValue)
  if (byProp) return byProp
  return isServiceAuthor(c.author) ? 'Sistema' : c.author.displayName
}

const STATUS_VERB: Record<string, string> = {
  completed: 'concluiu',
  merged: 'concluiu',
  abandoned: 'abandonou',
  active: 'reativou',
  true: 'marcou como rascunho',
  false: 'publicou o rascunho'
}

/** Traduz um evento de sistema da PR para pt-BR, com ícone por tipo. Desconhecido: conteúdo original com prefixo neutro. */
function describeActivity(t: PrThread, pr: GitPullRequest): { icon: LucideIcon; text: ReactNode } {
  const c = t.comments[0]!

  const voteVal = findProp(t, (k) => /vote/i.test(k) && !/ident/i.test(k), isNum)
  if (voteVal !== undefined) {
    const v = Number(voteVal)
    const verb = voteVerb(v)
    if (verb) {
      // CodeReviewVotedByIdentity é quem votou; VotedByInitiatorIdentity pode ser quem votou em nome de outro
      const who = findProp(t, (k) => k === 'CodeReviewVotedByIdentity') ?? findProp(t, (k) => /vote/i.test(k) && /ident/i.test(k))
      return { icon: voteIcon(v), text: <><b>{actorOf(c, t, pr, who)}</b> {verb}</> }
    }
  }

  // ReviewersUpdate: AddedIdentity é o revisor adicionado; ByIdentity é quem adicionou
  const added = findProp(t, (k) => /reviewer/i.test(k) && /added/i.test(k) && /ident/i.test(k))
  if (added !== undefined) {
    const target = identityName(t, pr, added) ?? 'um revisor'
    const by = findProp(t, (k) => /reviewer/i.test(k) && /updatedby/i.test(k) && /ident/i.test(k))
    return { icon: UserPlus, text: <><b>{actorOf(c, t, pr, by)}</b> adicionou {target} como revisor</> }
  }

  const commits = findProp(t, (k) => /commit/i.test(k), isNum)
  if (commits !== undefined) {
    const n = Number(commits)
    return { icon: GitCommitHorizontal, text: <><b>{actorOf(c, t, pr)}</b> enviou {n} {n === 1 ? 'commit' : 'commits'}</> }
  }

  const refBy = findProp(t, (k) => /ref/i.test(k) && /ident/i.test(k))
  if (refBy !== undefined) {
    return { icon: GitCommitHorizontal, text: <><b>{actorOf(c, t, pr, refBy)}</b> atualizou a branch de origem</> }
  }

  const st = findProp(t, (k) => /status|complet|abandon|reactiv|merge|draft/i.test(k) && !/ident/i.test(k))
  const stVerb = st === undefined ? undefined : STATUS_VERB[String(st).toLowerCase()]
  if (stVerb) {
    return { icon: GitMerge, text: <><b>{actorOf(c, t, pr)}</b> {stVerb}</> }
  }

  return { icon: MessageSquare, text: <><span className="text-muted">Evento:</span> {c.content ?? '—'}</> }
}
