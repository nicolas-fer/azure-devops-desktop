import { AdoIcon } from '@/components/AdoIcon'
// Diálogo de commit do portal: comentário, destino (branch atual ou nova branch, com PR opcional) e work items.
import { useEffect, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button, Code, Field, Input, Modal, Textarea, cx } from '@/components/ui'
import { useRepoMutation, type GitRepo, type Version } from '../repoApi'
import { errMsg } from './util'
import { pushChanges, searchWorkItems, type FileChange, type WorkItemHit } from './gitApi'

export interface CommitDone {
  branch: string
  prId?: number
}

function WorkItemPicker({
  org,
  project,
  value,
  onChange
}: {
  org: string
  project: string
  value: WorkItemHit[]
  onChange: (v: WorkItemHit[]) => void
}) {
  const [term, setTerm] = useState('')
  const [debounced, setDebounced] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setDebounced(term.trim()), 300)
    return () => clearTimeout(t)
  }, [term])
  const hits = useQuery({
    queryKey: ['repos', org, project, 'wi-search', debounced],
    enabled: debounced.length >= 2 || /^#?\d+$/.test(debounced),
    queryFn: () => searchWorkItems(org, project, debounced)
  })
  const picked = new Set(value.map((w) => w.id))
  return (
    <div className="flex flex-col gap-2">
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {value.map((w) => (
            <span key={w.id} className="inline-flex items-center gap-1 rounded-full bg-fill px-2 py-0.5 text-[12px]">
              #{w.id} {w.title}
              <button type="button" aria-label={'Remover #' + w.id} onClick={() => onChange(value.filter((x) => x.id !== w.id))}>
                <AdoIcon name="Cancel" className="size-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="relative">
        <AdoIcon name="Search" className="pointer-events-none absolute left-2 top-2 size-3.5 text-muted" />
        <Input className="pl-7" placeholder="Número ou título do work item" value={term} onChange={(e) => setTerm(e.target.value)} />
      </div>
      {hits.isFetching && <div className="text-[12px] text-muted">Buscando…</div>}
      {hits.isError && <div className="text-[12px] text-fail-ink">{errMsg(hits.error)}</div>}
      {hits.data && hits.data.length === 0 && <div className="text-[12px] text-muted">Nenhum work item encontrado.</div>}
      {hits.data && hits.data.length > 0 && (
        <ul className="max-h-36 overflow-auto rounded-sm border border-border">
          {hits.data
            .filter((w) => !picked.has(w.id))
            .map((w) => (
              <li key={w.id}>
                <button
                  type="button"
                  className="flex h-7 w-full items-center gap-2 px-2 text-left text-[12px] hover:bg-fill"
                  onClick={() => onChange([...value, w])}
                >
                  <span className="text-muted">{w.type}</span>
                  <span className="font-semibold">#{w.id}</span>
                  <span className="truncate">{w.title}</span>
                </button>
              </li>
            ))}
        </ul>
      )}
    </div>
  )
}

/**
 * Diálogo de commit. O chamador entrega as mudanças em build(); o diálogo cuida de branch, PR e work items.
 * Em tag/commit só é possível criar nova branch.
 */
export function CommitDialog({
  open,
  onClose,
  title,
  confirmLabel = 'Commitar',
  danger,
  org,
  project,
  repo,
  version,
  defaultMessage,
  build,
  onDone,
  children
}: {
  open: boolean
  onClose: () => void
  title: string
  confirmLabel?: string
  danger?: boolean
  org: string
  project: string
  repo: GitRepo
  version: Version
  defaultMessage: string
  build: () => FileChange[] | Promise<FileChange[]>
  onDone: (r: CommitDone) => void
  children?: ReactNode
}) {
  const canDirect = version.type === 'branch'
  const [message, setMessage] = useState(defaultMessage)
  const [description, setDescription] = useState('')
  const [target, setTarget] = useState<'direct' | 'new'>(canDirect ? 'direct' : 'new')
  const [newBranch, setNewBranch] = useState('')
  const [createPr, setCreatePr] = useState(true)
  const [items, setItems] = useState<WorkItemHit[]>([])
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setMessage(defaultMessage)
    setDescription('')
    setTarget(canDirect ? 'direct' : 'new')
    setNewBranch('')
    setCreatePr(true)
    setItems([])
    setErr(null)
  }, [open, defaultMessage, canDirect])

  const run = useRepoMutation(org, project, async () => {
    const changes = await build()
    const full = description.trim() ? message.trim() + '\n\n' + description.trim() : message.trim()
    return pushChanges(org, project, repo.name, {
      version,
      message: full,
      changes,
      newBranch: target === 'new' ? newBranch.trim() : undefined,
      createPr: target === 'new' && createPr,
      workItems: items.map((i) => i.id),
      defaultBranch: repo.defaultBranch
    })
  })

  const invalid = !message.trim() || (target === 'new' && !/^[^\s~^:?*[\\]+$/.test(newBranch.trim()))
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      width={560}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            variant={danger ? 'danger' : 'primary'}
            loading={run.isPending}
            disabled={invalid}
            onClick={() => {
              setErr(null)
              run.mutate(undefined, { onSuccess: (r) => onDone(r), onError: (e) => setErr(errMsg(e)) })
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {children}
        <Field label="Comentário do commit">
          <Input value={message} onChange={(e) => setMessage(e.target.value)} autoFocus />
        </Field>
        <Field label="Descrição (opcional)">
          <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-semibold">Branch</span>
          <label className={cx('flex items-center gap-2 text-sm', !canDirect && 'text-muted')}>
            <input type="radio" name="commit-target" disabled={!canDirect} checked={target === 'direct'} onChange={() => setTarget('direct')} />
            Commitar direto na branch <Code>{version.name}</Code>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="radio" name="commit-target" checked={target === 'new'} onChange={() => setTarget('new')} />
            Criar uma nova branch para este commit
          </label>
          {target === 'new' && (
            <div className="ml-6 flex flex-col gap-2">
              <Input placeholder="Nome da nova branch" value={newBranch} onChange={(e) => setNewBranch(e.target.value)} className="font-mono text-[12px]" />
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={createPr} onChange={(e) => setCreatePr(e.target.checked)} />
                Criar um pull request para esta alteração
              </label>
            </div>
          )}
        </div>
        <Field label="Work items para vincular">          <WorkItemPicker org={org} project={project} value={items} onChange={setItems} />
        </Field>
        {err && <div className="text-[12px] text-fail-ink">{err}</div>}
      </div>
    </Modal>
  )
}
