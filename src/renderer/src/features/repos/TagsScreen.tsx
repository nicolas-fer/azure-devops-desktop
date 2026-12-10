// Tela Tags: colunas Tag, Commit, Tagger e Data de criação; busca, árvore por pastas, mensagem da tag anotada
// e menu "…" (nova branch, ver arquivos, ver histórico, baixar zip, excluir); criar tag (anotada ou leve).
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueries } from '@tanstack/react-query'
import { Badge, Button, Code, Empty, ErrorBox, ExternalButton, Field, Input, Loading, Modal, PageHeader, Select, Table, TimeAgo, Toolbar, ToolbarSearch, type Column } from '@/components/ui'
import { ado, adoRaw, saveBase64, seg, webUrl } from '@/lib/api'
import { AdoIcon } from '@/components/AdoIcon'
import { useScope } from '@/lib/context'
import { RepoGate, RepoSwitcher, useRefs } from './repoParts'
import {
  ZERO,
  firstLine,
  refName,
  repoKey,
  repoPath,
  shortHash,
  shortRef,
  updateRefs,
  useRepoMutation,
  type GitAnnotatedTag,
  type GitCommit,
  type GitRef,
  type GitRepo
} from './repoApi'
import { ActionMenu, NewBranchDialog, errMsg, useFilesLink, useHistoryLink } from './historyParts/common'
import { flattenTree, type TreeItem } from './historyParts/tree'
import { EmptyRepoGate } from './historyParts/EmptyRepoGate'

interface TagRow {
  name: string
  objectId: string
  commitId: string
  annotated: boolean
  commit?: GitCommit
  detail?: GitAnnotatedTag
  creator?: string
}

export function TagsScreen() {
  return (
    <RepoGate>
      {(repo) => (
        <EmptyRepoGate repo={repo} title="Tags" screen="tags">
          <TagsView repo={repo} />
        </EmptyRepoGate>
      )}
    </RepoGate>
  )
}

function TagsView({ repo }: { repo: GitRepo }) {
  const { org, project } = useScope()
  const tags = useRefs(org, project, repo.name, 'tags')
  const [createOpen, setCreateOpen] = useState(false)
  const [delTarget, setDelTarget] = useState<TagRow | null>(null)
  const [branchFrom, setBranchFrom] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [zipErr, setZipErr] = useState<string | null>(null)

  const list = useMemo(() => tags.data ?? [], [tags.data])
  const commitQueries = useQueries({
    queries: list.slice(0, 100).map((t) => {
      const commitId = t.peeledObjectId ?? t.objectId
      return {
        queryKey: repoKey(org, project, 'tag-commit', repo.name, commitId),
        queryFn: () => ado<GitCommit>({ org, path: `${repoPath(project, repo.name)}/commits/${commitId}` }),
        staleTime: 60_000
      }
    })
  })
  // Tags anotadas: tagger, data e mensagem vêm do objeto da tag.
  const detailQueries = useQueries({
    queries: list.slice(0, 100).map((t) => ({
      queryKey: repoKey(org, project, 'tag-detail', repo.name, t.objectId),
      enabled: !!t.peeledObjectId,
      queryFn: () => ado<GitAnnotatedTag>({ org, path: `${repoPath(project, repo.name)}/annotatedtags/${t.objectId}` }),
      staleTime: 60_000
    }))
  })

  const rows: TagRow[] = useMemo(
    () =>
      list.map((t: GitRef, i) => ({
        name: shortRef(t.name),
        objectId: t.objectId,
        commitId: t.peeledObjectId ?? t.objectId,
        annotated: !!t.peeledObjectId,
        commit: commitQueries[i]?.data,
        detail: detailQueries[i]?.data,
        creator: t.creator?.displayName
      })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [list, commitQueries.map((q) => q.dataUpdatedAt).join(), detailQueries.map((q) => q.dataUpdatedAt).join()]
  )

  const q = search.trim().toLowerCase()
  const shown = rows.filter((r) => !q || r.name.toLowerCase().includes(q))
  const items: TreeItem<TagRow>[] = q
    ? shown.map((r) => ({ kind: 'leaf' as const, depth: 0, label: r.name, row: r }))
    : flattenTree(shown, (r) => r.name, collapsed)
  const toggleFolder = (path: string) =>
    setCollapsed((s) => {
      const n = new Set(s)
      if (n.has(path)) n.delete(path)
      else n.add(path)
      return n
    })

  const downloadZip = async (r: TagRow) => {
    setZipErr(null)
    try {
      const res = await adoRaw<string>({
        org,
        path: `${repoPath(project, repo.name)}/items`,
        query: { path: '/', download: true, $format: 'zip', 'versionDescriptor.version': r.name, 'versionDescriptor.versionType': 'tag' },
        headers: { Accept: 'application/zip' },
        responseType: 'base64'
      })
      saveBase64(res.data, `${repo.name}-${r.name.replace(/\//g, '-')}.zip`, 'application/zip')
    } catch (e) {
      setZipErr(`Não foi possível baixar o zip da tag ${r.name}: ${errMsg(e)}`)
    }
  }

  const columns: Column<TreeItem<TagRow>>[] = [
    {
      key: 'name',
      header: 'Tag',
      // Texto principal: absorve a sobra de largura
      flex: true,
      minWidth: 180,
      render: (it) => {
        if (it.kind === 'folder') {
          return (
            <span className="inline-flex items-center gap-1.5 font-semibold" style={{ paddingLeft: it.depth * 16 }}>
              {it.closed ? <AdoIcon name="ChevronRight" size={14} className="text-muted" /> : <AdoIcon name="ChevronDown" size={14} className="text-muted" />}
              <AdoIcon name="FabricFolder" size={14} className="text-muted" />
              {it.name}
              <span className="text-[12px] text-muted">{it.count}</span>
            </span>
          )
        }
        const r = it.row
        return (
          <div className="min-w-0" style={{ paddingLeft: it.depth * 16 + (q ? 0 : 18) }}>
            <span className="inline-flex items-center gap-2">
              <Code>{it.label}</Code>
              {r.annotated && <Badge>anotada</Badge>}
            </span>
            {r.detail?.message && (
              <div className="truncate text-[12px] text-muted" title={r.detail.message}>
                {firstLine(r.detail.message)}
              </div>
            )}
          </div>
        )
      }
    },
    {
      key: 'commit',
      header: 'Commit',
      width: 360,
      minWidth: 200,
      render: (it) =>
        it.kind === 'leaf' ? (
          <span className="flex min-w-0 items-center gap-2">
            <Code>{shortHash(it.row.commitId)}</Code>
            <span className="min-w-0 truncate text-muted">{firstLine(it.row.commit?.comment)}</span>
          </span>
        ) : null
    },
    {
      key: 'tagger',
      header: 'Tagger',
      width: 160,
      minWidth: 100,
      render: (it) =>
        it.kind === 'leaf' ? (
          <span className="text-muted">{it.row.detail?.taggedBy?.name ?? it.row.creator ?? it.row.commit?.committer.name ?? ''}</span>
        ) : null
    },
    {
      key: 'date',
      header: 'Data de criação',
      width: 150,
      minWidth: 140,
      render: (it) =>
        it.kind === 'leaf' ? (
          <span className="whitespace-nowrap text-muted">
            <TimeAgo date={it.row.detail?.taggedBy?.date ?? it.row.commit?.committer.date} />
          </span>
        ) : null
    },
    {
      key: 'actions',
      header: '',
      width: 48,
      align: 'right',
      render: (it) =>
        it.kind === 'leaf' ? (
          <TagMenu
            repo={repo}
            row={it.row}
            onBranch={() => setBranchFrom(it.row.commitId)}
            onZip={() => void downloadZip(it.row)}
            onDelete={() => setDelTarget(it.row)}
          />
        ) : null
    }
  ]

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        title="Tags"
        subtitle={repo.name}
        actions={
          <>
            <RepoSwitcher screen="tags" repo={repo} />
            <Button variant="primary" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={() => setCreateOpen(true)}>
              Nova tag
            </Button>
            <ExternalButton url={webUrl(org, `${seg(project)}/_git/${seg(repo.name)}/tags`)} />
          </>
        }
      />
      <Toolbar>
        <ToolbarSearch placeholder="Buscar tag pelo nome" aria-label="Buscar tag pelo nome" value={search} onChange={(e) => setSearch(e.target.value)} />
        {zipErr && <span className="text-[12px] text-fail-ink">{zipErr}</span>}
      </Toolbar>
      <div className="scroll min-h-0 flex-1 overflow-auto">
        {tags.isLoading ? (
          <Loading label="Carregando tags…" />
        ) : tags.isError ? (
          <ErrorBox error={tags.error} onRetry={() => tags.refetch()} />
        ) : shown.length === 0 ? (
          <Empty title={rows.length === 0 ? 'Nenhuma tag neste repositório' : 'Nenhuma tag corresponde à busca'} />
        ) : (
          <Table<TreeItem<TagRow>>
            rows={items}
            columns={columns}
            rowKey={(it) => (it.kind === 'folder' ? `d:${it.path}` : it.row.name)}
            onRowClick={(it) => it.kind === 'folder' && toggleFolder(it.path)}
            persistKey="repos.tags"
          />
        )}
      </div>
      <CreateTagModal open={createOpen} onClose={() => setCreateOpen(false)} org={org} project={project} repo={repo.name} />
      <DeleteTagModal target={delTarget} onClose={() => setDelTarget(null)} org={org} project={project} repo={repo.name} />
      <NewBranchDialog open={branchFrom !== null} onClose={() => setBranchFrom(null)} org={org} project={project} repo={repo.name} sha={branchFrom ?? undefined} />
    </div>
  )
}

function TagMenu({ repo, row, onBranch, onZip, onDelete }: { repo: GitRepo; row: TagRow; onBranch: () => void; onZip: () => void; onDelete: () => void }) {
  const navigate = useNavigate()
  const files = useFilesLink(repo.name)
  const history = useHistoryLink(repo.name)
  const v = { type: 'tag' as const, name: row.name }
  return (
    <ActionMenu
      title="Mais ações da tag"
      items={[
        { key: 'branch', label: 'Nova branch', icon: <AdoIcon name="OpenSource" size={14} />, onClick: onBranch },
        { key: 'files', label: 'Ver arquivos', icon: <AdoIcon name="FabricFolder" size={14} />, onClick: () => navigate(files(v)) },
        { key: 'hist', label: 'Ver histórico', icon: <AdoIcon name="FullHistory" size={14} />, onClick: () => navigate(history(v)) },
        { key: 'zip', label: 'Baixar como zip', icon: <AdoIcon name="Download" size={14} />, onClick: onZip },
        { key: 'del', label: 'Excluir', icon: <AdoIcon name="Delete" size={14} />, danger: true, divider: true, onClick: onDelete }
      ]}
    />
  )
}

function CreateTagModal({
  open,
  onClose,
  org,
  project,
  repo
}: {
  open: boolean
  onClose: () => void
  org: string
  project: string
  repo: string
}) {
  const [name, setName] = useState('')
  const [from, setFrom] = useState('')
  const [sha, setSha] = useState('')
  const [message, setMessage] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const heads = useRefs(org, project, repo, 'heads')
  const create = useRepoMutation(org, project, async () => {
    let objectId = sha.trim()
    if (!objectId) {
      const ref = heads.data?.find((r: GitRef) => shortRef(r.name) === from)
      if (!ref) throw new Error('Escolha uma branch ou informe um commit.')
      objectId = ref.objectId
    }
    if (message.trim()) {
      return ado({
        org,
        method: 'POST',
        path: `${repoPath(project, repo)}/annotatedtags`,
        body: { name: name.trim(), taggedObject: { objectId }, message: message.trim() }
      })
    }
    return updateRefs(org, project, repo, [{ name: refName(name.trim(), 'tag'), oldObjectId: ZERO, newObjectId: objectId }])
  })
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nova tag"
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" loading={create.isPending} disabled={!name.trim()} onClick={() => {
            setErr(null)
            create.mutate(undefined, {
              onSuccess: () => { setName(''); setMessage(''); setSha(''); onClose() },
              onError: (e) => setErr(e instanceof Error ? e.message : String(e))
            })
          }}>
            Criar tag
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Nome">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="v1.2.0" />
        </Field>
        <Field label="Branch">
          <Select value={from} onChange={(e) => setFrom(e.target.value)} disabled={!!sha.trim()}>
            <option value="">Escolha…</option>
            {heads.data?.map((r) => (
              <option key={r.name} value={shortRef(r.name)}>
                {shortRef(r.name)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Ou commit" hint="Hash completo do commit.">
          <Input value={sha} onChange={(e) => setSha(e.target.value)} className="font-mono text-[12px]" />
        </Field>
        <Field label="Mensagem" hint="Com mensagem, a tag é anotada. Sem mensagem, é leve.">
          <Input value={message} onChange={(e) => setMessage(e.target.value)} />
        </Field>
        {err && <div className="text-[12px] text-fail-ink">{err}</div>}
      </div>
    </Modal>
  )
}

function DeleteTagModal({ target, onClose, org, project, repo }: { target: TagRow | null; onClose: () => void; org: string; project: string; repo: string }) {
  const [err, setErr] = useState<string | null>(null)
  const del = useRepoMutation(org, project, async () => {
    if (!target) return
    return updateRefs(org, project, repo, [{ name: refName(target.name, 'tag'), oldObjectId: target.objectId, newObjectId: ZERO }])
  })
  if (!target) return null
  return (
    <Modal
      open
      onClose={onClose}
      title="Excluir tag"
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="danger" loading={del.isPending} onClick={() => {
            setErr(null)
            del.mutate(undefined, { onSuccess: onClose, onError: (e) => setErr(e instanceof Error ? e.message : String(e)) })
          }}>
            Excluir
          </Button>
        </>
      }
    >
      <p>
        A tag <Code>{target.name}</Code> será removida do repositório.
      </p>
      {err && <div className="mt-2 text-[12px] text-fail-ink">{err}</div>}
    </Modal>
  )
}
