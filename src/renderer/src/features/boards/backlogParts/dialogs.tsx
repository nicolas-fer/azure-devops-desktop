// Diálogos das ações de linha: mover para posição, mudar pai, atribuir, nova branch, excluir e opções de coluna.
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { Button, ErrorBox, Field, Input, Loading, Modal, Person, Select } from '@/components/ui'
import { typeIcon, type WorkItem } from '../lib'
import { COLUMNS, colDef, DEFAULT_COLUMNS, errMsg, eachItem, createBranch, searchPeople, useRepos, type Repo } from './model'

const itemsLabel = (n: number) => (n === 1 ? '1 item' : `${n} itens`)

export function PositionDialog({ open, count, total, onClose, onConfirm }: { open: boolean; count: number; total: number; onClose: () => void; onConfirm: (pos: number) => void }) {
  const [pos, setPos] = useState('1')
  const n = Math.floor(Number(pos))
  const ok = Number.isFinite(n) && n >= 1 && n <= Math.max(total, 1)
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Mover para posição"
      width={420}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" disabled={!ok} onClick={() => ok && onConfirm(n)}>
            Mover
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (ok) onConfirm(n)
        }}
      >
        <Field label={`Posição no backlog (1 a ${total}) para ${itemsLabel(count)}`}>
          <Input autoFocus type="number" min={1} max={total} value={pos} onChange={(e) => setPos(e.target.value)} />
        </Field>
      </form>
    </Modal>
  )
}

export function ParentDialog({
  open,
  candidates,
  loading,
  hasLevelAbove,
  count,
  onClose,
  onPick
}: {
  open: boolean
  candidates: WorkItem[]
  loading: boolean
  hasLevelAbove: boolean
  count: number
  onClose: () => void
  onPick: (parentId: number | null) => void
}) {
  const [q, setQ] = useState('')
  const list = candidates.filter((c) => `${c.id} ${c.fields['System.Title']}`.toLowerCase().includes(q.toLowerCase())).slice(0, 100)
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Mudar pai"
      width={560}
      footer={
        <>
          <Button onClick={() => onPick(null)}>Remover pai</Button>
          <Button onClick={onClose}>Cancelar</Button>
        </>
      }
    >
      <div className="flex flex-col gap-2">
        <div className="text-[12px] text-muted">Novo pai para {itemsLabel(count)}.</div>
        {!hasLevelAbove ? (
          <div className="text-sm text-muted">Este é o nível mais alto: não há itens pai possíveis.</div>
        ) : (
          <>
            <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar pelo ID ou título" aria-label="Buscar pai" />
            {loading && <Loading label="Carregando itens do nível acima…" />}
            <div className="flex max-h-80 flex-col overflow-auto rounded-sm border border-border">
              {!loading && list.length === 0 && <div className="px-3 py-2 text-[12px] text-muted">Nenhum item encontrado</div>}
              {list.map((c) => {
                const ico = typeIcon(c.fields['System.WorkItemType'])
                const Icon = ico.icon
                return (
                  <button key={c.id} type="button" onClick={() => onPick(c.id)} className="flex h-8 items-center gap-2 border-b border-grid-line px-3 text-left text-sm last:border-b-0 hover:bg-row-hover">
                    <Icon className="size-3.5 shrink-0" style={{ color: ico.color }} />
                    <span className="narrow text-muted">#{c.id}</span>
                    <span className="truncate">{c.fields['System.Title']}</span>
                  </button>
                )
              })}
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}

export function AssignDialog({
  open,
  org,
  me,
  count,
  onClose,
  onPick
}: {
  open: boolean
  org: string
  me?: { displayName: string; uniqueName: string }
  count: number
  onClose: () => void
  onPick: (uniqueName: string | null) => void
}) {
  const [text, setText] = useState('')
  const [term, setTerm] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setTerm(text.trim()), 300)
    return () => clearTimeout(t)
  }, [text])
  const found = useQuery({ queryKey: [org, 'wi-people', term], enabled: open && term.length >= 2, staleTime: 60_000, queryFn: () => searchPeople(org, term) })
  return (
    <Modal open={open} onClose={onClose} title="Atribuir a" width={480} footer={<Button onClick={onClose}>Cancelar</Button>}>
      <div className="flex flex-col gap-2">
        <div className="text-[12px] text-muted">Responsável de {itemsLabel(count)}.</div>
        <div className="flex gap-2">
          {me && (
            <Button size="sm" onClick={() => onPick(me.uniqueName || me.displayName)}>
              Atribuir a mim
            </Button>
          )}
          <Button size="sm" onClick={() => onPick(null)}>
            Remover atribuição
          </Button>
        </div>
        <Input autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Buscar pessoa…" aria-label="Buscar pessoa" />
        {term.length >= 2 && found.isLoading && <Loading label="Buscando…" />}
        {found.isError && <div className="text-[12px] text-fail-ink">Busca indisponível.</div>}
        {term.length >= 2 && found.data && (
          <div className="flex max-h-60 flex-col overflow-auto rounded-sm border border-border">
            {found.data.length === 0 && <div className="px-3 py-2 text-[12px] text-muted">Ninguém encontrado</div>}
            {found.data.map((p) => (
              <button key={p.uniqueName} type="button" onClick={() => onPick(p.uniqueName)} className="flex h-8 items-center gap-2 border-b border-grid-line px-3 text-left text-sm last:border-b-0 hover:bg-row-hover">
                <Person identity={{ id: '', displayName: p.displayName, uniqueName: p.uniqueName }} />
                <span className="truncate text-[12px] text-muted">{p.uniqueName}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </Modal>
  )
}

const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)

export function BranchDialog({
  open,
  org,
  project,
  items,
  onClose,
  onDone
}: {
  open: boolean
  org: string
  project: string
  items: WorkItem[]
  onClose: () => void
  onDone: () => void
}) {
  const repos = useRepos(org, project, open)
  const [repoId, setRepoId] = useState('')
  const [base, setBase] = useState('')
  const [prefix, setPrefix] = useState('feature/')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const repo: Repo | undefined = repos.data?.find((r) => r.id === repoId) ?? repos.data?.[0]
  const baseName = base || (repo?.defaultBranch ?? 'refs/heads/main').replace('refs/heads/', '')
  const nameOf = (w: WorkItem) => `${prefix}${w.id}-${slug(String(w.fields['System.Title'] ?? '')) || 'item'}`
  const go = async () => {
    if (!repo) return
    setBusy(true)
    setErr(null)
    try {
      await eachItem(items, (w) => createBranch(org, project, repo, baseName, nameOf(w), w.id))
      onDone()
    } catch (e) {
      setErr(errMsg(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nova branch"
      width={520}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" disabled={!repo} loading={busy} onClick={go}>
            Criar {items.length > 1 ? `${items.length} branches` : 'branch'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {repos.isLoading && <Loading label="Carregando repositórios…" />}
        {repos.isError && <ErrorBox error={repos.error} onRetry={() => repos.refetch()} />}
        {repos.data && (
          <>
            <Field label="Repositório">
              <Select className="w-full" value={repo?.id ?? ''} onChange={(e) => (setRepoId(e.target.value), setBase(''))}>
                {repos.data.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Branch base">
              <Input value={baseName} onChange={(e) => setBase(e.target.value)} />
            </Field>
            <Field label="Prefixo do nome" hint={`Exemplo: ${items[0] ? nameOf(items[0]) : ''}`}>
              <Input value={prefix} onChange={(e) => setPrefix(e.target.value)} />
            </Field>
          </>
        )}
        {err && <div className="text-[12px] text-fail-ink">{err}</div>}
      </div>
    </Modal>
  )
}

export function DeleteDialog({ open, items, busy, onClose, onConfirm }: { open: boolean; items: WorkItem[]; busy: boolean; onClose: () => void; onConfirm: () => void }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Excluir"
      width={460}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="danger" loading={busy} onClick={onConfirm}>
            Excluir
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2 text-sm">
        <div>Excluir {itemsLabel(items.length)}? Eles vão para a lixeira do projeto.</div>
        <ul className="max-h-40 overflow-auto text-[12px] text-muted">
          {items.slice(0, 20).map((w) => (
            <li key={w.id} className="truncate">
              #{w.id} {w.fields['System.Title']}
            </li>
          ))}
          {items.length > 20 && <li>… e mais {items.length - 20}</li>}
        </ul>
      </div>
    </Modal>
  )
}

export function ColumnOptionsDialog({ open, value, onClose, onSave }: { open: boolean; value: string[]; onClose: () => void; onSave: (cols: string[]) => void }) {
  const [cols, setCols] = useState(value)
  useEffect(() => {
    if (open) setCols(value)
  }, [open, value])
  const rest = COLUMNS.filter((c) => !cols.includes(c.key))
  const move = (i: number, d: -1 | 1) =>
    setCols((c) => {
      const n = [...c]
      const j = i + d
      if (j < 0 || j >= n.length) return c
      ;[n[i], n[j]] = [n[j]!, n[i]!]
      return n
    })
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Opções de coluna"
      width={480}
      footer={
        <>
          <Button onClick={() => setCols(DEFAULT_COLUMNS)}>Restaurar padrão</Button>
          <span className="flex-1" />
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" onClick={() => onSave(cols)}>
            Salvar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="text-[12px] text-muted">As colunas ficam salvas para este time e nível de backlog.</div>
        <div className="flex flex-col rounded-sm border border-border">
          {cols.map((k, i) => {
            const c = colDef(k)!
            return (
              <div key={k} className="flex h-8 items-center gap-2 border-b border-border px-3 text-sm last:border-b-0">
                <span className="flex-1 truncate">{c.label}</span>
                <button type="button" aria-label={`Subir ${c.label}`} className="text-muted hover:text-fg disabled:text-disabled" disabled={i === 0} onClick={() => move(i, -1)}>
                  <AdoIcon name="ArrowUp" size={14} />
                </button>
                <button type="button" aria-label={`Descer ${c.label}`} className="text-muted hover:text-fg disabled:text-disabled" disabled={i === cols.length - 1} onClick={() => move(i, 1)}>
                  <AdoIcon name="ArrowDown" size={14} />
                </button>
                <button type="button" className="text-[12px] font-semibold text-link hover:text-link-hover hover:underline disabled:text-muted disabled:no-underline" disabled={!!c.required} onClick={() => setCols((x) => x.filter((y) => y !== k))}>
                  Remover
                </button>
              </div>
            )
          })}
        </div>
        {rest.length > 0 && (
          <div className="flex flex-col gap-1">
            <span className="text-sm font-semibold">Adicionar coluna</span>
            <div className="flex flex-wrap gap-1.5">
              {rest.map((c) => (
                <Button key={c.key} size="sm" onClick={() => setCols((x) => [...x, c.key])}>
                  + {c.label}
                </Button>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}
