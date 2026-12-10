// Peças comuns de Commits, Pushes, Branches e Tags: menu "…", leitura de arquivo por versão e diálogos de escrita.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { MoreHorizontal } from 'lucide-react'
import { Button, Code, Field, IconButton, Input, Modal, Select, cx } from '@/components/ui'
import { ado, seg } from '@/lib/api'
import { useRefs, useReposBase } from '../repoParts'
import {
  ZERO,
  branchHead,
  refName,
  repoPath,
  shortHash,
  shortRef,
  updateRefs,
  useRepoMutation,
  versionQuery,
  versionToStr,
  type GitRepo,
  type Version
} from '../repoApi'

export const errMsg = (e: unknown): string => (e instanceof Error ? e.message : String(e))

/** Conteúdo de texto de um arquivo numa versão. Arquivo inexistente vira string vazia. */
export async function fileText(org: string, project: string, repo: string, path: string, v: Version): Promise<string> {
  try {
    const d = await ado<{ content?: string }>({
      org,
      path: `${repoPath(project, repo)}/items`,
      query: { path, includeContent: true, ...versionQuery(v) }
    })
    return d.content ?? ''
  } catch {
    return ''
  }
}

export const copyText = (text: string) => navigator.clipboard.writeText(text).catch(() => undefined)

/** Rota de Arquivos do repositório numa versão (branch, tag ou commit). */
export function useFilesLink(repoName: string) {
  const base = useReposBase()
  return (v: Version) => `${base}/files/${seg(repoName)}?v=${encodeURIComponent(versionToStr(v))}`
}

/** Rota de Commits do repositório numa versão. */
export function useHistoryLink(repoName: string) {
  const base = useReposBase()
  return (v: Version) => `${base}/commits/${seg(repoName)}?v=${encodeURIComponent(versionToStr(v))}`
}

// ---------------------------------------------------------------- Menu "…"

export interface MenuItem {
  key: string
  label: string
  icon?: ReactNode
  onClick: () => void
  danger?: boolean
  disabled?: boolean
  /** Linha separadora acima do item. */
  divider?: boolean
}

const MENU_W = 248

/** Botão "…" que abre um menu flutuante (posição fixa, não é cortado por tabelas com rolagem). */
export function ActionMenu({ items, title = 'Mais ações', className }: { items: MenuItem[]; title?: string; className?: string }) {
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  const btn = useRef<HTMLSpanElement>(null)
  const menu = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!pos) return
    const close = () => setPos(null)
    const onDown = (e: MouseEvent) => {
      if (menu.current?.contains(e.target as Node) || btn.current?.contains(e.target as Node)) return
      close()
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', close, true)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', close, true)
    }
  }, [pos])

  const open = () => {
    const r = btn.current?.getBoundingClientRect()
    if (!r) return
    const h = items.length * 28 + 12
    const x = Math.max(8, Math.min(window.innerWidth - MENU_W - 8, r.right - MENU_W))
    const y = r.bottom + 2 + h > window.innerHeight ? Math.max(8, r.top - 2 - h) : r.bottom + 2
    setPos({ x, y })
  }

  return (
    <span ref={btn} className={cx('inline-flex', className)} onClick={(e) => e.stopPropagation()}>
      <IconButton title={title} onClick={() => (pos ? setPos(null) : open())} aria-haspopup="menu" aria-expanded={!!pos}>
        <MoreHorizontal className="size-4" />
      </IconButton>
      {pos && (
        <div
          ref={menu}
          role="menu"
          style={{ left: pos.x, top: pos.y, width: MENU_W }}
          className="fixed z-[60] max-h-[80vh] overflow-auto rounded-sm border border-border bg-surface py-1 shadow-[0_8px_24px_rgba(0,0,0,0.18)]"
        >
          {items.map((it) => (
            <div key={it.key}>
              {it.divider && <div className="my-1 border-t border-border" />}
              <button
                type="button"
                role="menuitem"
                disabled={it.disabled}
                onClick={() => {
                  setPos(null)
                  it.onClick()
                }}
                className={cx(
                  'flex h-7 w-full items-center gap-2 px-3 text-left text-sm hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50',
                  it.danger && 'text-fail-ink'
                )}
              >
                <span className="flex size-4 shrink-0 items-center justify-center text-muted">{it.icon}</span>
                <span className="truncate">{it.label}</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </span>
  )
}

// ---------------------------------------------------------------- Diálogos

interface Scope {
  org: string
  project: string
  repo: string
}

/** Nova branch a partir de um commit (sha) ou de outra branch (from). */
export function NewBranchDialog({
  open,
  onClose,
  org,
  project,
  repo,
  sha,
  from
}: Scope & { open: boolean; onClose: () => void; sha?: string; from?: string }) {
  const [name, setName] = useState('')
  const [base, setBase] = useState(from ?? '')
  const [err, setErr] = useState<string | null>(null)
  const heads = useRefs(org, project, repo, 'heads')
  useEffect(() => {
    if (open) {
      setErr(null)
      setBase(from ?? '')
    }
  }, [open, from])
  const create = useRepoMutation(org, project, async () => {
    const newObjectId = sha ?? (await branchHead(org, project, repo, base))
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
          <Button
            variant="primary"
            loading={create.isPending}
            disabled={!name.trim() || (!sha && !base)}
            onClick={() => {
              setErr(null)
              create.mutate(undefined, {
                onSuccess: () => {
                  setName('')
                  onClose()
                },
                onError: (e) => setErr(errMsg(e))
              })
            }}
          >
            Criar branch
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Nome">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="feature/minha-branch" autoFocus />
        </Field>
        {sha ? (
          <Field label="Base">
            <div className="text-sm">
              Commit <Code>{shortHash(sha)}</Code>
            </div>
          </Field>
        ) : (
          <Field label="Base (branch)">
            <Select value={base} onChange={(e) => setBase(e.target.value)}>
              <option value="">Escolha…</option>
              {heads.data?.map((r) => (
                <option key={r.name} value={shortRef(r.name)}>
                  {shortRef(r.name)}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {err && <div className="text-[12px] text-fail-ink">{err}</div>}
      </div>
    </Modal>
  )
}

/** Criar tag (leve ou anotada, se houver mensagem) apontando para um commit. */
export function CreateTagDialog({ open, onClose, org, project, repo, sha }: Scope & { open: boolean; onClose: () => void; sha: string }) {
  const [name, setName] = useState('')
  const [message, setMessage] = useState('')
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    if (open) setErr(null)
  }, [open])
  const create = useRepoMutation(org, project, async () => {
    if (message.trim()) {
      return ado({
        org,
        method: 'POST',
        path: `${repoPath(project, repo)}/annotatedtags`,
        body: { name: name.trim(), taggedObject: { objectId: sha }, message: message.trim() }
      })
    }
    return updateRefs(org, project, repo, [{ name: refName(name.trim(), 'tag'), oldObjectId: ZERO, newObjectId: sha }])
  })
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Criar tag"
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            variant="primary"
            loading={create.isPending}
            disabled={!name.trim()}
            onClick={() => {
              setErr(null)
              create.mutate(undefined, {
                onSuccess: () => {
                  setName('')
                  setMessage('')
                  onClose()
                },
                onError: (e) => setErr(errMsg(e))
              })
            }}
          >
            Criar tag
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Nome">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="v1.2.0" autoFocus />
        </Field>
        <Field label="Commit">
          <div className="text-sm">
            <Code>{shortHash(sha)}</Code>
          </div>
        </Field>
        <Field label="Mensagem" hint="Com mensagem, a tag é anotada. Sem mensagem, é leve.">
          <Input value={message} onChange={(e) => setMessage(e.target.value)} />
        </Field>
        {err && <div className="text-[12px] text-fail-ink">{err}</div>}
      </div>
    </Modal>
  )
}

type RefOpKind = 'cherry-pick' | 'revert'

interface RefOpResult {
  status: string
  cherryPickId?: number
  revertId?: number
  detailedStatus?: { failureMessage?: string; conflict?: boolean; currentCommitId?: string }
}

const OP_FAIL = ['failed', 'conflicts', 'abandoned', 'rejectedByPolicy']
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/**
 * Cherry-pick ou reverter de um commit: cria uma branch nova a partir da escolhida
 * (POST cherryPicks/reverts da REST 7.1) e, concluída, oferece abrir a pull request.
 */
export function RefOperationDialog({
  open,
  onClose,
  kind,
  repo,
  org,
  project,
  sha,
  defaultTarget
}: {
  open: boolean
  onClose: () => void
  kind: RefOpKind
  repo: GitRepo
  org: string
  project: string
  sha: string
  defaultTarget: string
}) {
  const navigate = useNavigate()
  const base = useReposBase()
  const heads = useRefs(org, project, repo.name, 'heads')
  const prefix = kind === 'cherry-pick' ? 'cherry-pick' : 'revert'
  const [target, setTarget] = useState(defaultTarget)
  const [topic, setTopic] = useState(`${prefix}-${shortHash(sha)}`)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState<{ topic: string; target: string } | null>(null)
  useEffect(() => {
    if (!open) return
    setTarget(defaultTarget)
    setTopic(`${prefix}-${shortHash(sha)}`)
    setErr(null)
    setDone(null)
  }, [open, defaultTarget, sha, prefix])

  const run = useRepoMutation(org, project, async () => {
    const t = topic.trim()
    const kindPath = kind === 'cherry-pick' ? 'cherryPicks' : 'reverts'
    const root = `${repoPath(project, repo.name)}/${kindPath}`
    let cur = await ado<RefOpResult>({
      org,
      method: 'POST',
      path: root,
      body: {
        ontoRefName: refName(target),
        generatedRefName: refName(t),
        source: { commitList: [{ commitId: sha }] },
        repository: { id: repo.id }
      }
    })
    const id = cur.cherryPickId ?? cur.revertId
    for (let i = 0; i < 40 && id !== undefined && cur.status !== 'completed' && !OP_FAIL.includes(cur.status); i++) {
      await wait(1500)
      cur = await ado<RefOpResult>({ org, path: `${root}/${id}` })
    }
    if (cur.status !== 'completed') {
      const why = cur.detailedStatus?.failureMessage
      const conflict = cur.detailedStatus?.conflict || cur.status === 'conflicts'
      throw new Error(
        conflict
          ? 'A operação gerou conflitos e não foi concluída. Faça-a localmente ou resolva os conflitos pelo portal.'
          : why || `A operação terminou com o estado "${cur.status}".`
      )
    }
    return { topic: t, target }
  })

  const title = kind === 'cherry-pick' ? 'Cherry-pick' : 'Reverter commit'
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        done ? (
          <>
            <Button onClick={onClose}>Fechar</Button>
            <Button
              variant="primary"
              onClick={() => {
                onClose()
                navigate(`${base}/pullrequest/${seg(repo.name)}/new?source=${encodeURIComponent(done.topic)}&target=${encodeURIComponent(done.target)}`)
              }}
            >
              Abrir pull request
            </Button>
          </>
        ) : (
          <>
            <Button onClick={onClose}>Cancelar</Button>
            <Button
              variant="primary"
              loading={run.isPending}
              disabled={!target || !topic.trim()}
              onClick={() => {
                setErr(null)
                run.mutate(undefined, { onSuccess: (r) => setDone(r), onError: (e) => setErr(errMsg(e)) })
              }}
            >
              {kind === 'cherry-pick' ? 'Aplicar cherry-pick' : 'Reverter'}
            </Button>
          </>
        )
      }
    >
      {done ? (
        <div className="flex flex-col gap-2">
          <p>
            {kind === 'cherry-pick' ? 'Cherry-pick' : 'Reversão'} concluído. A branch <Code>{done.topic}</Code> foi criada a partir de <Code>{done.target}</Code>.
          </p>
          <p className="text-[12px] text-muted">Abra uma pull request para levar a mudança de volta para {done.target}.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-[12px] text-muted">
            O commit <Code>{shortHash(sha)}</Code> será {kind === 'cherry-pick' ? 'aplicado' : 'revertido'} em uma nova branch criada a partir da branch de destino.
          </p>
          <Field label="Branch de destino">
            <Select value={target} onChange={(e) => setTarget(e.target.value)}>
              {!heads.data?.some((r) => shortRef(r.name) === target) && <option value={target}>{target}</option>}
              {heads.data?.map((r) => (
                <option key={r.name} value={shortRef(r.name)}>
                  {shortRef(r.name)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Nome da nova branch">
            <Input value={topic} onChange={(e) => setTopic(e.target.value)} className="font-mono text-[12px]" />
          </Field>
          {run.isPending && <div className="text-[12px] text-muted">Aguardando o Azure DevOps concluir a operação…</div>}
          {err && <div className="text-[12px] text-fail-ink">{err}</div>}
        </div>
      )}
    </Modal>
  )
}
