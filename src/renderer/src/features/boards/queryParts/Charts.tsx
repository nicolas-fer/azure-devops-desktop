import { useMemo, useState } from 'react'
import { BarChart3 } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
import { Button, Empty, Field, Input, Modal, Select } from '@/components/ui'
import type { WorkItem } from '../lib'
import { cid, type ChartDef, type ChartType, type FieldInfo } from './model'
import { fieldText } from './Results'

const PALETTE = ['#0d3b44', '#2f6fde', '#e3a008', '#1e9e5a', '#7a3fe0', '#d93a3a', '#3fd1b5', '#a3aba8', '#8a5a2b', '#2d6e8a']
export const CHART_TYPES: { key: ChartType; label: string }[] = [
  { key: 'pie', label: 'Pizza' },
  { key: 'bar', label: 'Barras' },
  { key: 'column', label: 'Colunas' },
  { key: 'stacked', label: 'Barras empilhadas' },
  { key: 'pivot', label: 'Tabela dinâmica' }
]

export function chartFields(charts: ChartDef[]): string[] {
  return [...new Set(charts.flatMap((c) => [c.groupBy, c.stackBy, c.sumField].filter((x): x is string => !!x)))]
}

function aggregate(items: WorkItem[], d: ChartDef) {
  const useStack = (d.type === 'stacked' || d.type === 'pivot') && !!d.stackBy
  const cell = new Map<string, number>()
  const groupTotals = new Map<string, number>()
  const seriesSet = new Set<string>()
  for (const w of items) {
    const g = fieldText(w.fields[d.groupBy]) || '(vazio)'
    const s = useStack ? fieldText(w.fields[d.stackBy!]) || '(vazio)' : 'Total'
    const n = d.agg === 'sum' ? Number(w.fields[d.sumField ?? '']) || 0 : 1
    cell.set(g + '\u0000' + s, (cell.get(g + '\u0000' + s) ?? 0) + n)
    groupTotals.set(g, (groupTotals.get(g) ?? 0) + n)
    seriesSet.add(s)
  }
  const groups = [...groupTotals.entries()].sort((a, b) => b[1] - a[1]).map(([g]) => g)
  const series = [...seriesSet].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  const total = [...groupTotals.values()].reduce((a, b) => a + b, 0)
  return { groups, series, cell, groupTotals, total, get: (g: string, s: string) => cell.get(g + '\u0000' + s) ?? 0 }
}

function Pie({ data }: { data: { label: string; value: number }[] }) {
  const total = data.reduce((a, b) => a + b.value, 0) || 1
  let acc = 0
  const arcs = data.map((d, i) => {
    const a0 = (acc / total) * Math.PI * 2
    acc += d.value
    const a1 = (acc / total) * Math.PI * 2
    const p = (a: number) => [100 + 90 * Math.sin(a), 100 - 90 * Math.cos(a)]
    const [x0, y0] = p(a0)
    const [x1, y1] = p(a1)
    const full = data.length === 1
    return full ? <circle key={d.label} cx="100" cy="100" r="90" fill={PALETTE[i % PALETTE.length]} /> : <path key={d.label} d={'M100,100 L' + x0 + ',' + y0 + ' A90,90 0 ' + (a1 - a0 > Math.PI ? 1 : 0) + ' 1 ' + x1 + ',' + y1 + ' Z'} fill={PALETTE[i % PALETTE.length]} stroke="#fff" strokeWidth="1" />
  })
  return (
    <div className="flex items-center gap-4">
      <svg viewBox="0 0 200 200" className="size-44 shrink-0" role="img" aria-label="Gráfico de pizza">
        {arcs}
      </svg>
      <ul className="min-w-0 text-[12px]">
        {data.map((d, i) => (
          <li key={d.label} className="flex items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-sm" style={{ background: PALETTE[i % PALETTE.length] }} />
            <span className="truncate">{d.label}</span>
            <span className="ml-auto pl-3 font-semibold">{d.value}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function ChartBody({ def, items }: { def: ChartDef; items: WorkItem[] }) {
  const a = useMemo(() => aggregate(items, def), [items, def])
  if (!a.groups.length) return <p className="text-[12px] text-muted">Sem dados para este gráfico.</p>
  const max = Math.max(1, ...a.groups.map((g) => a.groupTotals.get(g) ?? 0))
  if (def.type === 'pie') return <Pie data={a.groups.map((g) => ({ label: g, value: a.groupTotals.get(g) ?? 0 }))} />
  if (def.type === 'pivot') {
    return (
      <div className="overflow-auto">
        <table className="w-full text-[12px]">
          <thead>
            <tr className="border-b border-border text-left text-muted">
              <th className="px-2 py-1">{def.groupBy}</th>
              {a.series.map((s) => (
                <th key={s} className="px-2 py-1 text-right">
                  {def.stackBy ? s : def.agg === 'sum' ? 'Soma' : 'Contagem'}
                </th>
              ))}
              {def.stackBy && <th className="px-2 py-1 text-right">Total</th>}
            </tr>
          </thead>
          <tbody>
            {a.groups.map((g) => (
              <tr key={g} className="border-b border-border">
                <td className="px-2 py-1">{g}</td>
                {a.series.map((s) => (
                  <td key={s} className="px-2 py-1 text-right tabular-nums">
                    {a.get(g, s) || ''}
                  </td>
                ))}
                {def.stackBy && <td className="px-2 py-1 text-right font-semibold tabular-nums">{a.groupTotals.get(g)}</td>}
              </tr>
            ))}
            <tr className="font-semibold">
              <td className="px-2 py-1">Total</td>
              {a.series.map((s) => (
                <td key={s} className="px-2 py-1 text-right tabular-nums">
                  {a.groups.reduce((n, g) => n + a.get(g, s), 0)}
                </td>
              ))}
              {def.stackBy && <td className="px-2 py-1 text-right tabular-nums">{a.total}</td>}
            </tr>
          </tbody>
        </table>
      </div>
    )
  }
  const colorOf = (s: string) => PALETTE[Math.max(0, a.series.indexOf(s)) % PALETTE.length]
  if (def.type === 'column') {
    return (
      <div className="flex h-48 items-end gap-2" role="img" aria-label="Gráfico de colunas">
        {a.groups.slice(0, 20).map((g, i) => {
          const v = a.groupTotals.get(g) ?? 0
          return (
            <div key={g} className="flex h-full min-w-0 flex-1 flex-col justify-end text-center" title={g + ': ' + v}>
              <span className="text-[11px] font-semibold">{v}</span>
              <div style={{ height: (v / max) * 85 + '%', background: PALETTE[i % PALETTE.length] }} />
              <span className="truncate text-[11px] text-muted">{g}</span>
            </div>
          )
        })}
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-1" role="img" aria-label="Gráfico de barras">
      {a.groups.slice(0, 20).map((g, i) => (
        <div key={g} className="flex items-center gap-2 text-[12px]">
          <span className="w-32 shrink-0 truncate text-right text-muted" title={g}>
            {g}
          </span>
          <div className="flex h-4 flex-1 items-center">
            {def.type === 'stacked' ? (
              <div className="flex h-4" style={{ width: ((a.groupTotals.get(g) ?? 0) / max) * 100 + '%' }}>
                {a.series.map((s) => (a.get(g, s) ? <div key={s} title={s + ': ' + a.get(g, s)} style={{ width: (a.get(g, s) / (a.groupTotals.get(g) || 1)) * 100 + '%', background: colorOf(s) }} /> : null))}
              </div>
            ) : (
              <div className="h-4" style={{ width: ((a.groupTotals.get(g) ?? 0) / max) * 100 + '%', background: PALETTE[i % PALETTE.length] }} />
            )}
            <span className="ml-2 font-semibold">{a.groupTotals.get(g)}</span>
          </div>
        </div>
      ))}
      {def.type === 'stacked' && a.series.length > 1 && (
        <div className="mt-1 flex flex-wrap gap-3 text-[11px]">
          {a.series.map((s) => (
            <span key={s} className="flex items-center gap-1">
              <span className="size-2.5 rounded-sm" style={{ background: colorOf(s) }} />
              {s}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

export function ChartsView({ items, fieldList, charts, onChange, loading }: { items: WorkItem[]; fieldList: FieldInfo[]; charts: ChartDef[]; onChange: (c: ChartDef[]) => void; loading?: boolean }) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<ChartDef>({ id: '', title: '', type: 'pie', groupBy: 'System.State', agg: 'count' })
  const numeric = fieldList.filter((f) => ['integer', 'double'].includes(f.type))
  const unique = [...new Map(items.map((w) => [w.id, w])).values()]
  const save = () => {
    const title = draft.title.trim() || 'Gráfico ' + (charts.length + 1)
    onChange([...charts, { ...draft, id: cid() + Date.now(), title, stackBy: draft.type === 'stacked' || draft.type === 'pivot' ? draft.stackBy || undefined : undefined, sumField: draft.agg === 'sum' ? draft.sumField ?? numeric[0]?.referenceName : undefined }])
    setOpen(false)
  }
  return (
    <div className="min-h-0 flex-1 overflow-auto p-3">
      <div className="mb-3 flex items-center gap-2">
        <span className="text-sm font-semibold flex-1">Gráficos da query ({unique.length} itens)</span>
        <Button size="sm" variant="primary" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={() => (setDraft({ id: '', title: '', type: 'pie', groupBy: 'System.State', agg: 'count' }), setOpen(true))}>
          Novo gráfico
        </Button>
      </div>
      {charts.length === 0 ? (
        <Empty title="Nenhum gráfico nesta query" icon={<BarChart3 className="size-5" />}>
          Crie um gráfico para agrupar os resultados por um campo. A definição fica salva neste computador.
        </Empty>
      ) : (
        <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
          {charts.map((c) => (
            <section key={c.id} className="border border-border bg-surface p-3">
              <div className="mb-2 flex items-center gap-2">
                <h3 className="flex-1 truncate text-sm font-semibold">{c.title}</h3>
                <span className="text-[11px] text-muted">
                  {CHART_TYPES.find((t) => t.key === c.type)?.label} · {fieldList.find((f) => f.referenceName === c.groupBy)?.name ?? c.groupBy}
                </span>
                <button type="button" title="Excluir gráfico" className="text-muted hover:text-fail-ink" onClick={() => onChange(charts.filter((x) => x.id !== c.id))}>
                  <AdoIcon name="Delete" size={14} />
                </button>
              </div>
              {loading ? <p className="text-[12px] text-muted">Carregando…</p> : <ChartBody def={c} items={unique} />}
            </section>
          ))}
        </div>
      )}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Novo gráfico"
        width={460}
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Cancelar</Button>
            <Button variant="primary" onClick={save}>
              Criar
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Field label="Título">
            <Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="Ex.: Itens por estado" />
          </Field>
          <Field label="Tipo de gráfico">
            <Select value={draft.type} onChange={(e) => setDraft({ ...draft, type: e.target.value as ChartType })}>
              {CHART_TYPES.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Agrupar por">
            <Select value={draft.groupBy} onChange={(e) => setDraft({ ...draft, groupBy: e.target.value })}>
              {fieldList.map((f) => (
                <option key={f.referenceName} value={f.referenceName}>
                  {f.name}
                </option>
              ))}
            </Select>
          </Field>
          {(draft.type === 'stacked' || draft.type === 'pivot') && (
            <Field label={draft.type === 'pivot' ? 'Colunas (campo)' : 'Empilhar por'}>
              <Select value={draft.stackBy ?? ''} onChange={(e) => setDraft({ ...draft, stackBy: e.target.value })}>
                <option value="">(nenhum)</option>
                {fieldList.map((f) => (
                  <option key={f.referenceName} value={f.referenceName}>
                    {f.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field label="Agregação">
            <Select value={draft.agg} onChange={(e) => setDraft({ ...draft, agg: e.target.value as 'count' | 'sum' })}>
              <option value="count">Contagem de work items</option>
              <option value="sum">Soma de um campo</option>
            </Select>
          </Field>
          {draft.agg === 'sum' && (
            <Field label="Campo para somar">
              <Select value={draft.sumField ?? numeric[0]?.referenceName ?? ''} onChange={(e) => setDraft({ ...draft, sumField: e.target.value })}>
                {numeric.map((f) => (
                  <option key={f.referenceName} value={f.referenceName}>
                    {f.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>
      </Modal>
    </div>
  )
}
