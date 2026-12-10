// Tela Branches: abas Minhas/Todas/Obsoletas, árvore por pastas, selos Padrão e Comparação, barra atrás | à frente
// contra a branch de comparação, favoritos no servidor, busca por nome e de branch excluída, menu "…" com todas as ações.
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueries, useQuery } from '@tanstack/react-query'
import {
  Avatar,
  Badge,
  Button,
  Code,
  Empty,
  ErrorBox,
  ExternalButton,
  Field,
  Input,
  Loading,
  MineToggle,
  Modal,
  PageHeader,
  Select,
  Standings,
  Table,
  Tabs,
  Toolbar,
  ToolbarGroup,
  ToolbarSearch,
  TimeAgo,
  type Column,
  type Zone
} from '@/components/ui'
import { ado, adoList, seg, webUrl } from '@/lib/api'
import { isMe, useMe, useScope } from '@/lib/context'
import { RepoGate, RepoSwitcher, useRefs, useReposBase } from './repoParts'
import { AdoIcon } from '@/components/AdoIcon'
import {
  ZERO,
  branchHead,
  firstLine,
  refName,
  repoKey,
  repoPath,
  shortHash,
  shortRef,
  updateRefs,
  setBranchLock,
  useAdoList,
  useRepoMutation,
  type GitBranchStat,
  type GitPullRequest,
  type GitRef,
  type GitRepo,
  type GitStatus,
  changePath
} from './repoApi'
import { AheadBehindBar, BranchMenu, DeletedBranchDialog, FavStar, SetDefaultDialog, useBranchFavorites, useCompareBranch } from './historyParts/BranchParts'
import { NewBranchDialog } from './historyParts/common'
import { EmptyRepoGate } from './historyParts/EmptyRepoGate'
import { flattenTree, type TreeItem } from './historyParts/tree'

const OBSOLETE_DAYS = 90

type Tab = 'minhas' | 'todas' | 'obsoletas'

interface BranchRow {
  name: string
  objectId: string
  creator?: { id: string; displayName: string; uniqueName?: string }
  stat?: GitBranchStat
  pr?: GitPullRequest
  locked: boolean
  isDefault: boolean
  mine: boolean
  zone: Zone
  lastDate?: string
  stale: boolean
}

export function BranchesScreen() {
  return (
    <RepoGate>
      {(repo) => (
        <EmptyRepoGate repo={repo} title="Branches" screen="branches">
          <BranchesView repo={repo} />
        </EmptyRepoGate>
      )}
    </RepoGate>
  )
}

function BranchesView({ repo }: { repo: GitRepo }) {
  const { org, project } = useScope()
  const base = useReposBase()
  const navigate = useNavigate()
  const me = useMe(org)
  const [tab, setTab] = useState<Tab>('todas')
  const [zoneFilter, setZoneFilter] = useState<Zone | null>(null)
  const [mineOnly, setMineOnly] = useState(false)
  const [search, setSearch] = useState('')
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [createOpen, setCreateOpen] = useState(false)
  const [deletedOpen, setDeletedOpen] = useState(false)
  const [newFrom, setNewFrom] = useState<string | null>(null)
  const [defaultTarget, setDefaultTarget] = useState<string | null>(null)
  const [compareOpen, setCompareOpen] = useState(false)
  const [compareSel, setCompareSel] = useState('')
  const [target, setTarget] = useState<{ kind: 'delete' | 'lock'; row: BranchRow } | null>(null)
  const defaultBranch = (repo.defaultBranch ?? 'refs/heads/main').replace(/^refs\/heads\//, '')
  const [compareBranch, setCompareBranch] = useCompareBranch(org, project, repo, defaultBranch)
  const fav = useBranchFavorites(org, project, repo, me.data?.id)

  const refs = useRefs(org, project, repo.name, 'heads')
  const stats = useQuery({
    queryKey: repoKey(org, project, 'branch-stats', repo.name, compareBranch),
    queryFn: () =>
      adoList<GitBranchStat>({
        org,
        path: `${repoPath(project, repo.name)}/stats/branches`,
        query: { 'baseVersionDescriptor.version': compareBranch, 'baseVersionDescriptor.versionType': 'branch' }
      })
  })
  const prs = useAdoList<GitPullRequest>(org, project, ['branch-prs', repo.name], {
    path: `${repoPath(project, repo.name)}/pullrequests`,
    query: { 'searchCriteria.status': 'active', $top: 500 }
  })

  const headsList = useMemo(() => refs.data ?? [], [refs.data])
  const statuses = useQueries({
    queries: headsList.slice(0, 80).map((r) => ({
      queryKey: repoKey(org, project, 'branch-status', repo.name, r.objectId),
      queryFn: () => adoList<GitStatus>({ org, path: `${repoPath(project, repo.name)}/commits/${r.objectId}/statuses` }),
      staleTime: 60_000
    }))
  })
  // Zona de build: pelos statuses do último commit de cada branch (sem status = idle).
  const statusByObj = new Map<string, Zone>()
  headsList.slice(0, 80).forEach((r, i) => {
    const s = statuses[i]?.data
    if (!s || s.length === 0) return
    const hasFail = s.some((x) => x.state === 'failure' || x.state === 'error')
    const hasPending = s.some((x) => x.state === 'pending')
    const allOk = s.every((x) => x.state === 'succeeded')
    statusByObj.set(r.objectId, hasFail ? 'fail' : hasPending ? 'progress' : allOk ? 'done' : 'idle')
  })

  const statBy = new Map((stats.data ?? []).map((s) => [s.name, s]))
  const prBy = new Map<string, GitPullRequest>()
  for (const p of prs.data ?? []) prBy.set(shortRef(p.sourceRefName), p)
  const now = Date.now()
  const rows: BranchRow[] = headsList.map((r) => {
    const short = shortRef(r.name)
    const stat = statBy.get(short)
    const lastDate = stat?.commit.committer.date
    const stale = !!lastDate && now - new Date(lastDate).getTime() > OBSOLETE_DAYS * 86400_000
    return {
      name: short,
      objectId: r.objectId,
      creator: r.creator,
      stat,
      pr: prBy.get(short),
      locked: !!r.isLocked,
      isDefault: short === defaultBranch,
      mine: isMe(me.data, r.creator ?? undefined),
      zone: statusByObj.get(r.objectId) ?? 'idle',
      lastDate,
      stale
    }
  })

  const q = search.trim().toLowerCase()
  const tabRows = rows.filter((r) => (tab === 'minhas' ? r.mine : tab === 'obsoletas' ? r.stale : true))
  const shown = tabRows.filter((r) => (!zoneFilter || r.zone === zoneFilter) && (!mineOnly || r.mine) && (!q || r.name.toLowerCase().includes(q)))
  const counts = {
    fail: tabRows.filter((r) => r.zone === 'fail').length,
    progress: tabRows.filter((r) => r.zone === 'progress').length,
    done: tabRows.filter((r) => r.zone === 'done').length,
    idle: tabRows.filter((r) => r.zone === 'idle').length
  }
  // Com busca a lista é plana; sem busca, árvore por pastas (trecho antes da barra).
  const items: TreeItem<BranchRow>[] = q
    ? shown.map((r) => ({ kind: 'leaf' as const, depth: 0, label: r.name, row: r }))
    : flattenTree(shown, (r) => r.name, collapsed)
  const toggleFolder = (path: string) =>
    setCollapsed((s) => {
      const n = new Set(s)
      if (n.has(path)) n.delete(path)
      else n.add(path)
      return n
    })

  const columns: Column<TreeItem<BranchRow>>[] = [
    {
      key: 'name',
      header: 'Branch',
      width: 300,
      minWidth: 180,
      render: (it) => {
        if (it.kind === 'folder') {
          return (
            <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold" style={{ paddingLeft: it.depth * 16 }}>
              {it.closed ? <AdoIcon name="ChevronRight" size={14} className="text-muted" /> : <AdoIcon name="ChevronDown" size={14} className="text-muted" />}
              <AdoIcon name="FabricFolder" size={14} className="text-muted" />
              {it.name}
              <span className="text-[12px] text-muted">{it.count}</span>
            </span>
          )
        }
        const r = it.row
        return (
          <span className="inline-flex min-w-0 items-center gap-2" style={{ paddingLeft: it.depth * 16 + (q ? 0 : 18) }}>
            <FavStar on={fav.favs.has(r.name)} onClick={() => fav.toggle(r.name)} />
            <Code>{it.label}</Code>
            {r.isDefault && <Badge>Padrão</Badge>}
            {r.name === compareBranch && <Badge>Comparação</Badge>}
            {r.locked && <AdoIcon name="Lock" size={12} className="text-muted" title="Bloqueada" />}
          </span>
        )
      }
    },
    {
      key: 'last',
      header: 'Último commit',
      // Texto principal: absorve a sobra de largura
      flex: true,
      minWidth: 160,
      render: (it) =>
        it.kind === 'leaf' ? (
          <span className="block truncate text-muted" title={it.row.stat?.commit.comment}>
            {firstLine(it.row.stat?.commit.comment) || shortHash(it.row.objectId)}
          </span>
        ) : null
    },
    {
      key: 'author',
      header: 'Autor',
      width: 180,
      minWidth: 120,
      render: (it) =>
        it.kind === 'leaf' && it.row.stat ? (
          <span className="flex min-w-0 items-center gap-1.5 whitespace-nowrap">
            <Avatar name={it.row.stat.commit.author.name} size={18} />
            {it.row.stat.commit.author.name}
          </span>
        ) : null
    },
    {
      key: 'date',
      header: 'Atualizada',
      width: 130,
      minWidth: 110,
      render: (it) => (it.kind === 'leaf' ? <span className="whitespace-nowrap text-muted"><TimeAgo date={it.row.lastDate} /></span> : null)
    },
    {
      key: 'ahead',
      header: <span title={`Contra ${compareBranch}`}>Atrás | À frente</span>,
      // O gráfico tem 180px; com o respiro da célula a coluna não encolhe abaixo disso (senão o cabeçalho e a barra cortam)
      width: 208,
      minWidth: 208,
      render: (it) => {
        if (it.kind !== 'leaf') return null
        const r = it.row
        return r.name === compareBranch ? (
          <span className="text-muted">—</span>
        ) : r.stat ? (
          <AheadBehindBar behind={r.stat.behindCount} ahead={r.stat.aheadCount} />
        ) : (
          <span className="text-muted">…</span>
        )
      }
    },
    {
      key: 'pr',
      header: 'PR',
      width: 80,
      minWidth: 72,
      render: (it) =>
        it.kind === 'leaf' && it.row.pr ? (
          <button
            type="button"
            className="narrow inline-flex items-center gap-1 text-link hover:text-link-hover hover:underline"
            onClick={(e) => { e.stopPropagation(); navigate(`${base}/pullrequest/${seg(repo.name)}/${it.row.pr!.pullRequestId}`) }}
          >
            <AdoIcon name="BranchPullRequest" size={14} />!{it.row.pr.pullRequestId}
          </button>
        ) : it.kind === 'leaf' ? (
          <span className="text-muted">—</span>
        ) : null
    },
    {
      key: 'actions',
      header: '',
      width: 48,
      align: 'right',
      render: (it) =>
        it.kind === 'leaf' ? (
          <BranchMenu
            org={org}
            project={project}
            repo={repo}
            row={it.row}
            isCompare={it.row.name === compareBranch}
            onNewBranch={() => setNewFrom(it.row.name)}
            onDelete={() => setTarget({ kind: 'delete', row: it.row })}
            onLock={() => setTarget({ kind: 'lock', row: it.row })}
            onCompare={() => { setCompareOpen(true); setCompareSel(it.row.name) }}
            onSetCompare={() => setCompareBranch(it.row.name)}
            onSetDefault={() => setDefaultTarget(it.row.name)}
          />
        ) : null
    }
  ]

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        title="Branches"
        subtitle={repo.name}
        actions={
          <>
            <RepoSwitcher screen="branches" repo={repo} />
            <Button variant="primary" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={() => setCreateOpen(true)}>
              Nova branch
            </Button>
            <Button onClick={() => setDeletedOpen(true)}>Branch excluída…</Button>
            <ExternalButton url={webUrl(org, `${seg(project)}/_git/${seg(repo.name)}/branches`)} />
          </>
        }
      >
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'minhas', label: 'Minhas', count: rows.filter((r) => r.mine).length },
            { key: 'todas', label: 'Todas', count: rows.length },
            { key: 'obsoletas', label: 'Obsoletas', count: rows.filter((r) => r.stale).length }
          ]}
        />
      </PageHeader>
      <Toolbar>
        <ToolbarSearch placeholder="Buscar branch pelo nome" aria-label="Buscar branch pelo nome" value={search} onChange={(e) => setSearch(e.target.value)} />
        <ToolbarGroup>
          <span className="text-[12px] whitespace-nowrap text-muted">
            Comparação: <Code>{compareBranch}</Code>
          </span>
          <MineToggle active={mineOnly} onChange={setMineOnly} label="Minhas" count={tabRows.filter((r) => r.mine).length} />
        </ToolbarGroup>
        {/* Contadores direto na Toolbar: ocupam uma linha própria, que quebra em várias */}
        <Standings
          items={[
            { key: 'fail', label: 'Build com falha', zone: 'fail', count: counts.fail },
            { key: 'progress', label: 'Em execução', zone: 'progress', count: counts.progress },
            { key: 'done', label: 'Build ok', zone: 'done', count: counts.done },
            { key: 'idle', label: 'Sem build', zone: 'idle', count: counts.idle }
          ]}
          value={zoneFilter}
          onSelect={(k) => setZoneFilter(k)}
        />
      </Toolbar>
      {fav.error && <div className="border-b border-border px-4 py-1 text-[12px] text-fail-ink">Favoritos: {fav.error instanceof Error ? fav.error.message : String(fav.error)}</div>}
      <div className="scroll min-h-0 flex-1 overflow-auto">
        {refs.isLoading || stats.isLoading ? (
          <Loading label="Carregando branches…" />
        ) : refs.isError ? (
          <ErrorBox error={refs.error} onRetry={() => refs.refetch()} />
        ) : stats.isError ? (
          <ErrorBox error={stats.error} onRetry={() => stats.refetch()} />
        ) : shown.length === 0 ? (
          <Empty title="Nenhuma branch nesta lista" />
        ) : (
          <Table<TreeItem<BranchRow>>
            rows={items}
            columns={columns}
            rowKey={(it) => (it.kind === 'folder' ? `d:${it.path}` : it.row.name)}
            onRowClick={(it) => it.kind === 'folder' && toggleFolder(it.path)}
            zone={(it) => (it.kind === 'leaf' ? it.row.zone : undefined)}
            mine={(it) => it.kind === 'leaf' && it.row.mine}
            persistKey="repos.branches"
            className="h-full"
          />
        )}
      </div>
      <CreateBranchModal open={createOpen} onClose={() => setCreateOpen(false)} org={org} project={project} repo={repo.name} branches={headsList} defaultBranch={defaultBranch} />
      <NewBranchDialog open={newFrom !== null} onClose={() => setNewFrom(null)} org={org} project={project} repo={repo.name} from={newFrom ?? undefined} />
      <SetDefaultDialog org={org} project={project} repo={repo} branch={defaultTarget} onClose={() => setDefaultTarget(null)} />
      <DeletedBranchDialog open={deletedOpen} onClose={() => setDeletedOpen(false)} org={org} project={project} repo={repo.name} />
      <CompareModal
        open={compareOpen}
        onClose={() => setCompareOpen(false)}
        org={org}
        project={project}
        repo={repo.name}
        branches={headsList.map((r) => shortRef(r.name))}
        base={compareBranch}
        target={compareSel}
        onTarget={setCompareSel}
      />
      <BranchActionModal target={target} onClose={() => setTarget(null)} org={org} project={project} repo={repo.name} />
    </div>
  )
}

function CreateBranchModal({
  open,
  onClose,
  org,
  project,
  repo,
  branches,
  defaultBranch
}: {
  open: boolean
  onClose: () => void
  org: string
  project: string
  repo: string
  branches: GitRef[]
  defaultBranch: string
}) {
  const [name, setName] = useState('')
  const [from, setFrom] = useState(defaultBranch)
  const [sha, setSha] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const create = useRepoMutation(org, project, async () => {
    const newObjectId = sha.trim() || (await branchHead(org, project, repo, from))
    if (!newObjectId) throw new Error('Base não encontrada.')
    return updateRefs(org, project, repo, [{ name: refName(name.trim()), oldObjectId: ZERO, newObjectId }])
  })
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nova branch"
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" loading={create.isPending} disabled={!name.trim() || (!from && !sha.trim())} onClick={() => {
            setErr(null)
            create.mutate(undefined, {
              onSuccess: () => { setName(''); setSha(''); onClose() },
              onError: (e) => setErr(e instanceof Error ? e.message : String(e))
            })
          }}>
            Criar branch
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Nome">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="feature/minha-branch" />
        </Field>
        <Field label="Base (branch)">
          <Select value={from} onChange={(e) => setFrom(e.target.value)} disabled={!!sha.trim()}>
            {branches.map((r) => (
              <option key={r.name} value={shortRef(r.name)}>
                {shortRef(r.name)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Ou a partir de um commit" hint="Cole o hash completo do commit para usar como base.">
          <Input value={sha} onChange={(e) => setSha(e.target.value)} placeholder="40 caracteres" className="font-mono text-[12px]" />
        </Field>
        {err && <div className="text-[12px] text-fail-ink">{err}</div>}
      </div>
    </Modal>
  )
}

function CompareModal({
  open,
  onClose,
  org,
  project,
  repo,
  branches,
  base,
  target,
  onTarget
}: {
  open: boolean
  onClose: () => void
  org: string
  project: string
  repo: string
  branches: string[]
  base: string
  target: string
  onTarget: (v: string) => void
}) {
  const diff = useQuery({
    queryKey: repoKey(org, project, 'compare', repo, base, target),
    enabled: open && !!target,
    queryFn: () =>
      ado<{ changes: { changeType: string; item: { path: string } }[]; aheadCount: number; behindCount: number; changeCounts: Record<string, number> }>({
        org,
        path: `${repoPath(project, repo)}/diffs/commits`,
        query: {
          baseVersion: base,
          baseVersionType: 'branch',
          targetVersion: target,
          targetVersionType: 'branch',
          $top: 500
        }
      })
  })
  return (
    <Modal open={open} onClose={onClose} title={`Comparar ${target || '…'} com ${base}`} width={680}>
      <div className="flex flex-col gap-3">
        <Field label="Branch de destino">
          <Select value={target} onChange={(e) => onTarget(e.target.value)}>
            <option value="">Escolha uma branch</option>
            {branches
              .filter((b) => b !== base)
              .map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
          </Select>
        </Field>
        {diff.isLoading && target && <Loading label="Calculando diferenças…" />}
        {diff.isError && <ErrorBox error={diff.error} onRetry={() => diff.refetch()} />}
        {diff.data && (
          <>
            <div className="narrow text-[12px] text-muted">
              <span className="text-done-ink">+{diff.data.aheadCount} commits à frente</span> ·{' '}
              <span className="text-fail-ink">−{diff.data.behindCount} atrás</span>
            </div>
            <ul className="max-h-80 overflow-auto rounded-md bg-surface-2">
              {diff.data.changes.length === 0 && <li className="px-3 py-2 text-muted">Nenhuma diferença.</li>}
              {diff.data.changes.map((c) => (
                <li key={changePath(c)} className="flex items-center gap-2 border-b border-border px-3 py-1 last:border-b-0">
                  <span className="w-16 text-[12px] text-muted">{c.changeType}</span>
                  <span className="truncate font-mono text-[12px]">{changePath(c)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Modal>
  )
}

function BranchActionModal({
  target,
  onClose,
  org,
  project,
  repo
}: {
  target: { kind: 'delete' | 'lock'; row: BranchRow } | null
  onClose: () => void
  org: string
  project: string
  repo: string
}) {
  const [err, setErr] = useState<string | null>(null)
  const act = useRepoMutation(org, project, async () => {
    if (!target) return
    const r = target.row
    if (target.kind === 'delete') {
      return updateRefs(org, project, repo, [{ name: refName(r.name), oldObjectId: r.objectId, newObjectId: ZERO }])
    }
    return setBranchLock(org, project, repo, r.name, !r.locked)
  })
  if (!target) return null
  const isDelete = target.kind === 'delete'
  return (
    <Modal
      open
      onClose={onClose}
      title={isDelete ? 'Excluir branch' : target.row.locked ? 'Desbloquear branch' : 'Bloquear branch'}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            variant={isDelete ? 'danger' : 'primary'}
            loading={act.isPending}
            onClick={() => {
              setErr(null)
              act.mutate(undefined, {
                onSuccess: onClose,
                onError: (e) => setErr(e instanceof Error ? e.message : String(e))
              })
            }}
          >
            {isDelete ? 'Excluir' : target.row.locked ? 'Desbloquear' : 'Bloquear'}
          </Button>
        </>
      }
    >
      <p>
        {isDelete
          ? 'A branch será removida do repositório. Commits continuam acessíveis pelo hash.'
          : target.row.locked
            ? 'Qualquer um poderá enviar commits para esta branch.'
            : 'Ninguém poderá enviar commits para esta branch enquanto estiver bloqueada.'}
      </p>
      <p className="mt-2">
        Branch: <Code>{target.row.name}</Code>
      </p>
      {err && <div className="mt-2 text-[12px] text-fail-ink">{err}</div>}
    </Modal>
  )
}
