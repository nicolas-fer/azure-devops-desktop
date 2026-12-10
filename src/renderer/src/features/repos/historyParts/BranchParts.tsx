import { ArrowLeftRight, FilePlus2, FolderOpen, GitBranchPlus, History, ShieldCheck, Scale } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
// Peças da tela Branches: branch de comparação, favoritos no servidor, barra atrás | à frente,
// menu "…" da branch, definir padrão e busca de branch excluída com restauração.
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Code, Field, Input, Modal, formatDate } from '@/components/ui'
import { ado, adoList, openExternal, seg, webUrl } from '@/lib/api'
import { useReposBase } from '../repoParts'
import { ZERO, branchHead, refName, repoKey, repoPath, shortHash, updateRefs, useRepoMutation, type GitPush, type GitRepo } from '../repoApi'
import { ActionMenu, errMsg, useFilesLink, useHistoryLink } from './common'

// ---------------------------------------------------------------- Branch de comparação

const CMP_KEY = 'devops-desktop:repos:compareBranch'

export function useCompareBranch(org: string, project: string, repo: GitRepo, fallback: string): [string, (b: string) => void] {
  const key = `${CMP_KEY}:${org}/${project}/${repo.id}`
  const [v, setV] = useState(() => localStorage.getItem(key) ?? '')
  const set = (b: string) => {
    setV(b)
    try {
      localStorage.setItem(key, b)
    } catch {
      /* sem localStorage */
    }
  }
  return [v || fallback, set]
}

// ---------------------------------------------------------------- Favoritos (servidor)

interface RefFavorite {
  id: number
  name: string
}
const norm = (n: string) => n.replace(/^refs\//, '').replace(/^heads\//, '')

/** Favoritos de branch do usuário no servidor (GET/POST/DELETE _apis/git/favorites/refs). */
export function useBranchFavorites(org: string, project: string, repo: GitRepo, meId?: string) {
  const qc = useQueryClient()
  const path = `${seg(project)}/_apis/git/favorites/refs`
  const key = repoKey(org, project, 'ref-favorites', repo.id, meId)
  const list = useQuery({
    queryKey: key,
    enabled: !!meId,
    queryFn: () => adoList<RefFavorite>({ org, path, query: { repositoryId: repo.id, identityId: meId } })
  })
  const toggle = useRepoMutation(org, project, async (name: string) => {
    const fav = list.data?.find((f) => norm(f.name) === name)
    if (fav) await ado({ org, method: 'DELETE', path: `${path}/${fav.id}` })
    else await ado({ org, method: 'POST', path, body: { name: refName(name), repositoryId: repo.id, identityId: meId, type: 'ref' } })
    await qc.invalidateQueries({ queryKey: key })
  })
  return { favs: new Set((list.data ?? []).map((f) => norm(f.name))), toggle: (n: string) => toggle.mutate(n), error: toggle.error ?? list.error }
}

export function FavStar({ on, onClick }: { on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      className="shrink-0 text-muted hover:text-fg"
      title={on ? 'Remover dos favoritos' : 'Favoritar'}
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
    >
      <AdoIcon name={on ? 'FavoriteStarFill' : 'FavoriteStar'} size={14} />
    </button>
  )
}

// ---------------------------------------------------------------- Atrás | À frente

const bar = (n: number) => `${Math.min(100, Math.round(Math.sqrt(n) * 12))}%`

export function AheadBehindBar({ behind, ahead }: { behind: number; ahead: number }) {
  return (
    <span className="narrow inline-flex items-center gap-1.5 text-[12px]" title={`${behind} atrás | ${ahead} à frente`}>
      <span className="w-9 text-right text-fail-ink">{behind}</span>
      <span className="flex h-2 w-24 overflow-hidden rounded-sm bg-surface-2">
        <span className="flex w-1/2 justify-end">
          <span className="h-full bg-zone-fail" style={{ width: bar(behind) }} />
        </span>
        <span className="w-px bg-border" />
        <span className="flex w-1/2">
          <span className="h-full bg-zone-done" style={{ width: bar(ahead) }} />
        </span>
      </span>
      <span className="w-9 text-done-ink">{ahead}</span>
    </span>
  )
}

// ---------------------------------------------------------------- Menu "…"

export interface BranchMenuRow {
  name: string
  locked: boolean
  isDefault: boolean
}

export function BranchMenu({
  org,
  project,
  repo,
  row,
  isCompare,
  onNewBranch,
  onDelete,
  onLock,
  onCompare,
  onSetCompare,
  onSetDefault
}: {
  org: string
  project: string
  repo: GitRepo
  row: BranchMenuRow
  isCompare: boolean
  onNewBranch: () => void
  onDelete: () => void
  onLock: () => void
  onCompare: () => void
  onSetCompare: () => void
  onSetDefault: () => void
}) {
  const navigate = useNavigate()
  const base = useReposBase()
  const files = useFilesLink(repo.name)
  const history = useHistoryLink(repo.name)
  const v = { type: 'branch' as const, name: row.name }
  const settings = (hub: string) =>
    openExternal(webUrl(org, `${seg(project)}/_settings/repositories?repo=${repo.id}&_a=${hub}&refs=${encodeURIComponent(refName(row.name))}`))
  return (
    <ActionMenu
      title="Mais ações da branch"
      items={[
        { key: 'new', label: 'Nova branch', icon: <GitBranchPlus className="size-3.5" />, onClick: onNewBranch },
        {
          key: 'pr',
          label: 'Nova pull request',
          icon: <AdoIcon name="BranchPullRequest" className="size-3.5" />,
          disabled: row.isDefault,
          onClick: () => navigate(`${base}/pullrequest/${seg(repo.name)}/new?source=${encodeURIComponent(row.name)}`)
        },
        { key: 'del', label: 'Excluir', icon: <AdoIcon name="Delete" className="size-3.5" />, danger: true, disabled: row.isDefault, onClick: onDelete },
        { key: 'files', label: 'Ver arquivos', icon: <FolderOpen className="size-3.5" />, divider: true, onClick: () => navigate(files(v)) },
        { key: 'hist', label: 'Ver histórico', icon: <History className="size-3.5" />, onClick: () => navigate(history(v)) },
        { key: 'cmp', label: 'Comparar branches', icon: <ArrowLeftRight className="size-3.5" />, disabled: isCompare, onClick: onCompare },
        { key: 'setcmp', label: 'Definir como branch de comparação', icon: <Scale className="size-3.5" />, disabled: isCompare, onClick: onSetCompare },
        { key: 'setdef', label: 'Definir como padrão', icon: <FilePlus2 className="size-3.5" />, disabled: row.isDefault, onClick: onSetDefault },
        { key: 'lock', label: row.locked ? 'Desbloquear' : 'Bloquear', icon: row.locked ? <AdoIcon name="Unlock" className="size-3.5" /> : <AdoIcon name="Lock" className="size-3.5" />, divider: true, onClick: onLock },
        { key: 'pol', label: 'Políticas da branch', icon: <ShieldCheck className="size-3.5" />, onClick: () => settings('policiesMid') },
        { key: 'sec', label: 'Segurança', icon: <AdoIcon name="EyeShow" className="size-3.5" />, onClick: () => settings('permissionsMid') }
      ]}
    />
  )
}

// ---------------------------------------------------------------- Definir como padrão

export function SetDefaultDialog({ org, project, repo, branch, onClose }: { org: string; project: string; repo: GitRepo; branch: string | null; onClose: () => void }) {
  const [err, setErr] = useState<string | null>(null)
  const act = useRepoMutation(org, project, () =>
    ado({ org, method: 'PATCH', path: `${seg(project)}/_apis/git/repositories/${repo.id}`, body: { defaultBranch: refName(branch ?? '') } })
  )
  if (!branch) return null
  return (
    <Modal
      open
      onClose={onClose}
      title="Definir como branch padrão"
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" loading={act.isPending} onClick={() => act.mutate(undefined, { onSuccess: onClose, onError: (e) => setErr(errMsg(e)) })}>
            Definir como padrão
          </Button>
        </>
      }
    >
      <p>
        A branch <Code>{branch}</Code> passará a ser a padrão de <b>{repo.name}</b> (destino padrão das pull requests).
      </p>
      {err && <div className="mt-2 text-[12px] text-fail-ink">{err}</div>}
    </Modal>
  )
}

// ---------------------------------------------------------------- Branch excluída

interface Deleted {
  name: string
  lastCommit: string
  deletedAt: string
  deletedBy: string
  exists: boolean}async function findDeleted(org: string, project: string, repo: string, name: string): Promise<Deleted | null> {  const ref = refName(name)
  const pushes = await adoList<GitPush>({
    org,
    path: `${repoPath(project, repo)}/pushes`,
    query: { 'searchCriteria.includeRefUpdates': true, 'searchCriteria.refName': ref, $top: 100 }
  })
  const updates = pushes.flatMap((p) => p.refUpdates.filter((r) => r.name === ref).map((r) => ({ p, r })))
  const last = updates[0]
  if (!last) return null
  const exists = (await branchHead(org, project, repo, name)) !== null
  const prev = updates.find((u) => u.r.newObjectId !== ZERO)
  if (!prev) return null
  return { name, lastCommit: prev.r.newObjectId, deletedAt: last.p.date, deletedBy: last.p.pushedBy.displayName, exists }
}

export function DeletedBranchDialog({ open, onClose, org, project, repo }: { open: boolean; onClose: () => void; org: string; project: string; repo: string }) {
  const [name, setName] = useState('')
  const [res, setRes] = useState<Deleted | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const restore = useRepoMutation(org, project, async (d: Deleted) => updateRefs(org, project, repo, [{ name: refName(d.name), oldObjectId: ZERO, newObjectId: d.lastCommit }]))
  const search = async () => {
    setBusy(true)
    setErr(null)
    setRes(undefined)
    try {
      setRes(await findDeleted(org, project, repo, name.trim()))
    } catch (e) {
      setErr(errMsg(e))
    }
    setBusy(false)
  }
  return (
    <Modal open={open} onClose={onClose} title="Pesquisar branch excluída">
      <div className="flex flex-col gap-3">
        <Field label="Nome da branch" hint="A busca usa o histórico de pushes: o nome precisa ser exato.">
          <div className="flex gap-2">
            <Input value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && name.trim() && void search()} className="font-mono text-[12px]" placeholder="feature/minha-branch" autoFocus />
            <Button variant="primary" loading={busy} disabled={!name.trim()} onClick={() => void search()}>
              Pesquisar
            </Button>
          </div>
        </Field>
        {err && <div className="text-[12px] text-fail-ink">{err}</div>}
        {res === null && <div className="text-muted">Nenhum registro de push encontrado para essa branch.</div>}
        {res && (
          <div className="flex flex-col gap-2 rounded-md bg-surface-2 p-3">
            <div>
              <Code>{res.name}</Code> {res.exists ? 'existe no repositório.' : `foi excluída por ${res.deletedBy} em ${formatDate(res.deletedAt)}.`}
            </div>
            <div className="text-[12px] text-muted">
              Último commit: <Code>{shortHash(res.lastCommit)}</Code>
            </div>
            {!res.exists && (
              <div>
                <Button variant="primary" loading={restore.isPending} onClick={() => restore.mutate(res, { onSuccess: () => { setRes(undefined); setName(''); onClose() }, onError: (e) => setErr(errMsg(e)) })}>
                  Restaurar
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  )
}
