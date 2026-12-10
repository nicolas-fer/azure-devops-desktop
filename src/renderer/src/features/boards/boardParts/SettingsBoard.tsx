// Configurações > Quadro: Colunas (nome, WIP, divisão, mapeamento de estado, definição de pronto), Raias e Reordenação de cartões.
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
import { ado, webUrl, seg } from '@/lib/api'
import { Button, ExternalButton, Field, IconButton, Input, Loading, ErrorBox, Select, Textarea } from '@/components/ui'
import { boardPath, ZERO_GUID, type BoardCol, type BoardDetail, type BoardRow } from './boardApi'
import { errMsg, SaveBar, SectionTitle, type SettingsCtx } from './SettingsShared'

const typeKey = (t?: string) => (t === 'incoming' ? 'Incoming' : t === 'outgoing' ? 'Outgoing' : 'InProgress')

function swap<T>(l: T[], i: number, d: number): T[] {
  const j = i + d
  if (j < 0 || j >= l.length) return l
  const n = [...l]
  ;[n[i], n[j]] = [n[j]!, n[i]!]
  return n
}

// ---------------------------------------------------------------- Colunas

function ColumnsEditor({ ctx, detail }: { ctx: SettingsCtx; detail: BoardDetail }) {
  const qc = useQueryClient()
  const [cols, setCols] = useState<BoardCol[]>(() => JSON.parse(JSON.stringify(detail.columns)))
  const [open, setOpen] = useState<string | null>(null)
  const kinds = (i: number) => (i === 0 ? 'incoming' : i === cols.length - 1 ? 'outgoing' : 'inProgress')
  const upd = (i: number, patch: Partial<BoardCol>) => setCols(cols.map((c, k) => (k === i ? { ...c, ...patch } : c)))
  const types = ctx.types
  const save = useMutation({
    mutationFn: () =>
      ado({
        org: ctx.org,
        path: `${boardPath(ctx.project, ctx.team, ctx.board.id)}/columns`,
        method: 'PUT',
        body: cols.map((c, i) => ({
          id: c.id.startsWith(ZERO_GUID) ? ZERO_GUID : c.id,
          name: c.name.trim(),
          order: i + 1,
          itemLimit: c.itemLimit ?? 0,
          columnType: kinds(i),
          isSplit: kinds(i) === 'inProgress' ? !!c.isSplit : false,
          description: c.description ?? '',
          stateMappings: c.stateMappings ?? {}
        }))
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: [ctx.org, ctx.project] })
  })
  const invalid = cols.some((c) => !c.name.trim()) || cols.length < 2
  return (
    <div>
      <SectionTitle title="Colunas" hint="A primeira coluna é de entrada e a última de saída. Colunas do meio podem ser divididas em Fazendo / Concluído." />
      <ul className="mb-3 flex flex-col border-y border-border">
        {cols.map((c, i) => {
          const isOpen = open === c.id
          const allowed = detail.allowedMappings?.[typeKey(kinds(i))] ?? {}
          return (
            <li key={c.id} className="border-b border-border last:border-b-0">
              <div className="flex items-center gap-2 px-1 py-1.5">
                <IconButton title={isOpen ? 'Recolher' : 'Expandir'} onClick={() => setOpen(isOpen ? null : c.id)}>
                  {isOpen ? <AdoIcon name="ChevronDown" size={14} /> : <AdoIcon name="ChevronRight" size={14} />}
                </IconButton>
                <Input value={c.name} onChange={(e) => upd(i, { name: e.target.value })} className="w-44" aria-label="Nome da coluna" />
                <label className="flex items-center gap-1 text-[12px] text-muted">
                  WIP
                  <Input
                    type="number"
                    min={0}
                    value={c.itemLimit ?? 0}
                    onChange={(e) => upd(i, { itemLimit: Math.max(0, Number(e.target.value) || 0) })}
                    className="w-16"
                    aria-label="Limite de WIP"
                  />
                </label>
                <label className="flex items-center gap-1 text-sm">
                  <input type="checkbox" checked={!!c.isSplit && kinds(i) === 'inProgress'} disabled={kinds(i) !== 'inProgress'} onChange={(e) => upd(i, { isSplit: e.target.checked })} />
                  Dividir (Fazendo / Concluído)
                </label>
                <span className="flex-1" />
                <span className="text-[12px] text-muted">{kinds(i) === 'incoming' ? 'Entrada' : kinds(i) === 'outgoing' ? 'Saída' : 'Em andamento'}</span>
                <IconButton title="Mover para a esquerda" onClick={() => setCols(swap(cols, i, -1))} disabled={i === 0}>
                  <ArrowUp className="size-3.5" />
                </IconButton>
                <IconButton title="Mover para a direita" onClick={() => setCols(swap(cols, i, 1))} disabled={i === cols.length - 1}>
                  <ArrowDown className="size-3.5" />
                </IconButton>
                <IconButton title="Excluir coluna" disabled={cols.length <= 2 || i === 0 || i === cols.length - 1} onClick={() => setCols(cols.filter((_, k) => k !== i))}>
                  <AdoIcon name="Delete" size={14} />
                </IconButton>
              </div>
              {isOpen && (
                <div className="grid grid-cols-2 gap-4 bg-surface-2/40 px-4 py-3">
                  <div className="flex flex-col gap-2">
                    <span className="text-sm font-semibold">Mapeamento de estado por tipo</span>
                    {types.map((t) => {
                      const states = allowed[t] ?? []
                      return (
                        <label key={t} className="flex items-center gap-2 text-sm">
                          <span className="w-32 shrink-0 truncate">{t}</span>
                          <Select
                            value={c.stateMappings?.[t] ?? ''}
                            onChange={(e) => upd(i, { stateMappings: { ...(c.stateMappings ?? {}), [t]: e.target.value } })}
                            className="min-w-0 flex-1"
                            aria-label={`Estado de ${t} na coluna ${c.name}`}
                          >
                            {!c.stateMappings?.[t] && <option value="">—</option>}
                            {[...new Set([...(c.stateMappings?.[t] ? [c.stateMappings[t]!] : []), ...states])].map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </Select>
                        </label>
                      )
                    })}
                  </div>
                  <Field label="Definição de pronto">
                    <Textarea value={c.description ?? ''} onChange={(e) => upd(i, { description: e.target.value })} placeholder="Critérios para um item sair desta coluna" />
                  </Field>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      <Button
        icon={<AdoIcon name="CalculatorAddition" size={14} />}
        onClick={() => {
          const mid = Math.max(1, cols.length - 1)
          const last = cols[cols.length - 1]
          const base = cols[mid - 1] ?? last
          const n: BoardCol = { id: ZERO_GUID + ':' + Date.now(), name: 'Nova coluna', itemLimit: 0, columnType: 'inProgress', stateMappings: { ...(base?.stateMappings ?? {}) } }
          setCols([...cols.slice(0, mid), n, ...cols.slice(mid)])
          setOpen(n.id)
        }}
      >
        Nova coluna
      </Button>
      <SaveBar
        onSave={() => save.mutate()}
        saving={save.isPending}
        error={save.isError ? errMsg(save.error) : null}
        saved={save.isSuccess}
        disabled={invalid}
      />
    </div>
  )
}

// ---------------------------------------------------------------- Raias

function RowsEditor({ ctx, detail }: { ctx: SettingsCtx; detail: BoardDetail }) {
  const qc = useQueryClient()
  const [rows, setRows] = useState<BoardRow[]>(() => JSON.parse(JSON.stringify(detail.rows)))
  const save = useMutation({
    mutationFn: () =>
      ado({
        org: ctx.org,
        path: `${boardPath(ctx.project, ctx.team, ctx.board.id)}/rows`,
        method: 'PUT',
        body: rows.map((r) => ({ id: r.id.startsWith(ZERO_GUID) ? ZERO_GUID : r.id, name: r.name }))
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: [ctx.org, ctx.project] })
  })
  const upd = (i: number, name: string) => setRows(rows.map((r, k) => (k === i ? { ...r, name } : r)))
  return (
    <div>
      <SectionTitle title="Raias" hint="A raia padrão não tem nome e fica sempre por último na ordem de criação. Itens sem raia caem nela." />
      <ul className="mb-3 flex flex-col border-y border-border">
        {rows.map((r, i) => (
          <li key={r.id} className="flex items-center gap-2 border-b border-border px-1 py-1.5 last:border-b-0">
            {r.name === null ? (
              <span className="min-w-0 flex-1 text-muted">Raia padrão</span>
            ) : (
              <Input value={r.name} onChange={(e) => upd(i, e.target.value)} className="flex-1" aria-label="Nome da raia" />
            )}
            <IconButton title="Subir" onClick={() => setRows(swap(rows, i, -1))} disabled={i === 0}>
              <ArrowUp className="size-3.5" />
            </IconButton>
            <IconButton title="Descer" onClick={() => setRows(swap(rows, i, 1))} disabled={i === rows.length - 1}>
              <ArrowDown className="size-3.5" />
            </IconButton>
            <IconButton title="Excluir raia" disabled={r.name === null} onClick={() => setRows(rows.filter((_, k) => k !== i))}>
              <AdoIcon name="Delete" size={14} />
            </IconButton>
          </li>
        ))}
      </ul>
      <Button icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={() => setRows([...rows, { id: ZERO_GUID + ':' + Date.now(), name: 'Nova raia' }])}>
        Nova raia
      </Button>
      <SaveBar onSave={() => save.mutate()} saving={save.isPending} error={save.isError ? errMsg(save.error) : null} saved={save.isSuccess} disabled={rows.some((r) => r.name !== null && !r.name.trim())} />
    </div>
  )
}

export function BoardStructureSection({ ctx, kind }: { ctx: SettingsCtx; kind: 'columns' | 'rows' }) {
  if (!ctx.detail) return <Loading />
  return kind === 'columns' ? <ColumnsEditor ctx={ctx} detail={ctx.detail} /> : <RowsEditor ctx={ctx} detail={ctx.detail} />
}

// ---------------------------------------------------------------- Reordenação de cartões

export function ReorderSection({ ctx, reorder, onChange }: { ctx: SettingsCtx; reorder: boolean; onChange: (v: boolean) => void }) {
  return (
    <div>
      <SectionTitle title="Reordenação de cartões" hint="A API pública não expõe a configuração de reordenação do quadro: o ajuste abaixo vale só neste app, e o do time fica no portal." />
      <label className="mb-3 flex items-center gap-2 text-sm">
        <input type="checkbox" checked={reorder} onChange={(e) => onChange(e.target.checked)} />
        Permitir reordenar cartões dentro da coluna (arrastar e soltar sobre outro cartão)
      </label>
      <ExternalButton url={webUrl(ctx.org, `${seg(ctx.project)}/${seg(ctx.team)}/_boards/board/t/${seg(ctx.team)}/${seg(ctx.board.name)}`)} label="Abrir configurações no portal" />
    </div>
  )
}

export function BoardLoadError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return <ErrorBox error={error} onRetry={onRetry} />
}
