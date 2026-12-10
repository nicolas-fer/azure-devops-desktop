// Aba Analytics: burndown do sprint (Analytics/OData) e, mantido da antiga aba "Trabalho restante", o restante por pessoa.
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { adoList, openExternal, webUrl, seg } from '@/lib/api'
import { Button, Empty, ErrorBox, Loading, Select } from '@/components/ui'
import { asIdentity, sq, wiKey, type TeamIteration, type WorkItem } from '../lib'
import {
  day,
  eachDay,
  isWeekend,
  memberHours,
  offSet,
  remainingOf,
  todayDay,
  useCapacity,
  useTeamDaysOff,
  workingDaysBetween,
  type Capacity,
  type DayOff
} from './common'

export type Metric = 'restante' | 'contagem' | 'pontos'

const METRICS: { key: Metric; label: string; unit: string }[] = [
  { key: 'restante', label: 'Trabalho restante', unit: 'h' },
  { key: 'contagem', label: 'Contagem de itens', unit: '' },
  { key: 'pontos', label: 'Soma de story points', unit: ' pts' }
]

interface Row {
  DateValue: string
  Count?: number
  Remaining?: number
  Points?: number
}

/** Burndown vindo do Analytics (WorkItemSnapshot): um ponto por dia com o total do que ainda não foi concluído. */
export function useBurndown(org: string, project: string, sprint: TeamIteration | undefined, metric: Metric, taskTypes: string[], requirementTypes: string[]) {
  const types = metric === 'restante' ? taskTypes : requirementTypes.length ? requirementTypes : taskTypes
  return useQuery({
    queryKey: [...wiKey(org, project), 'burndown', sprint?.id, metric, types.join('|')],
    enabled: !!sprint && !!day(sprint.attributes?.startDate) && !!day(sprint.attributes?.finishDate),
    retry: false,
    queryFn: async () => {
      const s = sprint as TeamIteration
      const typeFilter = types.length ? '(' + types.map((t) => `WorkItemType eq '${sq(t)}'`).join(' or ') + ') and ' : ''
      const apply =
        `filter(${typeFilter}Iteration/IterationPath eq '${sq(s.path)}' and DateValue ge ${day(s.attributes?.startDate)}Z and DateValue le ${day(s.attributes?.finishDate)}Z and StateCategory ne 'Completed')` +
        '/groupby((DateValue), aggregate($count as Count, Microsoft_VSTS_Scheduling_RemainingWork with sum as Remaining, Microsoft_VSTS_Scheduling_StoryPoints with sum as Points))'
      const rows = await adoList<Row>({
        org,
        host: 'analytics',
        path: `${seg(project)}/_odata/v4.0-preview/WorkItemSnapshot`,
        query: { $apply: apply },
        apiVersion: null
      })
      const val = (r: Row) => Number(metric === 'restante' ? r.Remaining : metric === 'pontos' ? r.Points : r.Count) || 0
      return new Map(rows.map((r) => [day(r.DateValue), val(r)] as const))
    }
  })
}

export interface BurnPoint {
  date: string
  actual: number | null
  ideal: number
  capacity: number | null
}

/** Monta as séries do gráfico: real, ideal e (só para trabalho restante) capacidade restante. */
export function buildSeries(
  sprint: TeamIteration,
  data: Map<string, number>,
  includeNonWorking: boolean,
  teamOff: DayOff[],
  capacity?: Capacity
): BurnPoint[] {
  const s = day(sprint.attributes?.startDate)
  const f = day(sprint.attributes?.finishDate)
  const off = offSet(teamOff)
  const days = eachDay(s, f).filter((d) => includeNonWorking || (!isWeekend(d) && !off.has(d)))
  if (days.length === 0) return []
  const t = todayDay()
  const start = data.get(days[0]) ?? [...data.entries()].sort(([a], [b]) => a.localeCompare(b))[0]?.[1] ?? 0
  const nWork = Math.max(1, workingDaysBetween(s, f, off))
  const perDay = (capacity?.teamMembers ?? []).reduce((sum, m) => sum + (m.activities ?? []).reduce((a, x) => a + (x.capacityPerDay || 0), 0), 0)
  let last: number | null = null
  let worked = 0
  return days.map((d, i) => {
    const isWork = !isWeekend(d) && !off.has(d)
    if (i > 0 && isWork) worked++
    const v = data.get(d)
    if (v !== undefined) last = v
    const actual = d <= t ? (v ?? last) : null
    return {
      date: d,
      actual,
      ideal: Math.max(0, start * (1 - Math.min(1, worked / nWork))),
      capacity: capacity ? Math.max(0, perDay * (nWork - worked)) : null
    }
  })
}

export function Sparkline({ values, className }: { values: number[]; className?: string }) {
  if (values.length < 2) return null
  const max = Math.max(1, ...values)
  const w = 72
  const h = 20
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - 2 - (v / max) * (h - 4)}`).join(' ')
  return (
    <svg width={w} height={h} className={className} role="img" aria-label="Burndown do sprint">
      <polyline points={pts} fill="none" stroke="currentColor" strokeWidth={1.5} />
    </svg>
  )
}

function Chart({ points, unit, showCapacity }: { points: BurnPoint[]; unit: string; showCapacity: boolean }) {
  const W = 760
  const H = 300
  const m = { l: 48, r: 16, t: 12, b: 28 }
  const max = Math.max(1, ...points.flatMap((p) => [p.actual ?? 0, p.ideal, showCapacity ? (p.capacity ?? 0) : 0]))
  const x = (i: number) => m.l + (points.length < 2 ? 0 : (i / (points.length - 1)) * (W - m.l - m.r))
  const y = (v: number) => m.t + (1 - v / max) * (H - m.t - m.b)
  const line = (get: (p: BurnPoint) => number | null) =>
    points
      .map((p, i) => ({ v: get(p), i }))
      .filter((q) => q.v !== null)
      .map((q) => `${x(q.i)},${y(q.v as number)}`)
      .join(' ')
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((r) => Math.round(max * r))
  const step = Math.max(1, Math.ceil(points.length / 10))
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-[860px]" role="img" aria-label="Burndown">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={m.l} x2={W - m.r} y1={y(t)} y2={y(t)} className="stroke-border" strokeWidth={1} />
          <text x={m.l - 6} y={y(t) + 4} textAnchor="end" className="fill-muted" fontSize={11}>
            {t}
            {unit}
          </text>
        </g>
      ))}
      {points.map((p, i) =>
        i % step === 0 ? (
          <text key={p.date} x={x(i)} y={H - 8} textAnchor="middle" className="fill-muted" fontSize={11}>
            {p.date.slice(8)}/{p.date.slice(5, 7)}
          </text>
        ) : null
      )}
      <polyline points={line((p) => p.ideal)} fill="none" className="stroke-zone-idle" strokeWidth={1.5} strokeDasharray="5 4" />
      {showCapacity && <polyline points={line((p) => p.capacity)} fill="none" className="stroke-zone-progress" strokeWidth={1.5} />}
      <polyline points={line((p) => p.actual)} fill="none" className="stroke-zone-new" strokeWidth={2.5} />
    </svg>
  )
}

function Burndown({
  org,
  project,
  team,
  sprint,
  taskTypes,
  requirementTypes
}: {
  org: string
  project: string
  team: string
  sprint: TeamIteration
  taskTypes: string[]
  requirementTypes: string[]
}) {
  const [metric, setMetric] = useState<Metric>('restante')
  const [nonWorking, setNonWorking] = useState(false)
  const q = useBurndown(org, project, sprint, metric, taskTypes, requirementTypes)
  const cap = useCapacity(org, project, team, sprint.id)
  const off = useTeamDaysOff(org, project, team, sprint.id)
  const series = useMemo(() => (q.data ? buildSeries(sprint, q.data, nonWorking, off.data ?? [], metric === 'restante' ? cap.data : undefined) : []), [q.data, sprint, nonWorking, off.data, cap.data, metric])
  const unit = METRICS.find((m) => m.key === metric)?.unit ?? ''
  const hasDates = !!day(sprint.attributes?.startDate) && !!day(sprint.attributes?.finishDate)
  return (
    <div className="min-h-0 flex-1 overflow-auto p-4">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <Select value={metric} onChange={(e) => setMetric(e.target.value as Metric)} className="w-56" aria-label="Métrica do burndown">
          {METRICS.map((m) => (
            <option key={m.key} value={m.key}>
              {m.label}
            </option>
          ))}
        </Select>
        <label className="inline-flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" checked={nonWorking} onChange={(e) => setNonWorking(e.target.checked)} />
          Mostrar dias não úteis
        </label>
        <span className="flex-1" />
        <Button size="sm" onClick={() => openExternal(webUrl(org, `${seg(project)}/${seg(team)}/_sprints/analytics/${seg(team)}/${seg(sprint.name)}`))}>
          Abrir no portal
        </Button>
      </div>
      {!hasDates ? (
        <Empty title="Sprint sem datas">Defina o início e o fim do sprint para ver o burndown.</Empty>
      ) : q.isLoading ? (
        <Loading label="Consultando o Analytics…" />
      ) : q.isError ? (
        <ErrorBox error={q.error} onRetry={() => q.refetch()} copy={{ title: 'Analytics indisponível', hint: 'O burndown usa a extensão Analytics da organização. Confira se ela está habilitada e se o PAT tem o escopo Analytics (leitura).' }} />
      ) : series.length === 0 || (q.data?.size ?? 0) === 0 ? (
        <Empty title="Sem dados de burndown neste sprint">O Analytics ainda não tem histórico para os itens deste sprint.</Empty>
      ) : (
        <>
          <Chart points={series} unit={unit} showCapacity={metric === 'restante' && !!cap.data} />
          <div className="mt-2 flex flex-wrap gap-4 text-[12px] text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-5 bg-zone-new" /> Restante
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-5 border-t border-dashed border-zone-idle" /> Linha ideal
            </span>
            {metric === 'restante' && (
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block h-0.5 w-5 bg-zone-progress" /> Capacidade
              </span>
            )}
          </div>
        </>
      )}
    </div>
  )
}

/** Trabalho restante por pessoa (tarefas) contra a capacidade do sprint, em barras. */
export function Restante({ org, project, team, sprint, items }: { org: string; project: string; team: string; sprint: TeamIteration; items: WorkItem[] }) {
  const cap = useCapacity(org, project, team, sprint.id)
  const teamOff = useTeamDaysOff(org, project, team, sprint.id)
  const rows = useMemo(() => {
    const m = new Map<string, { name: string; remaining: number; done: number; capacity: number }>()
    const key = (w: WorkItem) => asIdentity(w.fields['System.AssignedTo'])?.displayName ?? 'Não atribuído'
    for (const w of items) {
      const k = key(w)
      const r = m.get(k) ?? { name: k, remaining: 0, done: 0, capacity: 0 }
      r.remaining += remainingOf(w)
      r.done += Number(w.fields['Microsoft.VSTS.Scheduling.CompletedWork'] ?? 0)
      m.set(k, r)
    }
    for (const tm of cap.data?.teamMembers ?? []) {
      const k = tm.teamMember.displayName
      const r = m.get(k) ?? { name: k, remaining: 0, done: 0, capacity: 0 }
      r.capacity = memberHours(tm, sprint, teamOff.data ?? []).total
      m.set(k, r)
    }
    return [...m.values()].sort((a, b) => b.remaining - a.remaining)
  }, [items, cap.data, teamOff.data, sprint])
  const max = Math.max(1, ...rows.map((r) => Math.max(r.remaining, r.capacity)))
  const totalRemaining = rows.reduce((s, r) => s + r.remaining, 0)
  const totalCap = rows.reduce((s, r) => s + r.capacity, 0)
  const days = workingDaysBetween(day(sprint.attributes?.startDate), day(sprint.attributes?.finishDate))
  return (
    <div className="min-h-0 flex-1 overflow-auto p-4">
      <div className="mb-4 flex flex-wrap gap-6 text-[13px]">
        <span>
          Trabalho restante: <b className="narrow text-[15px]">{totalRemaining}h</b>
        </span>
        <span>
          Capacidade restante: <b className="narrow text-[15px]">{Math.round(totalCap * 10) / 10}h</b> ({days} dias úteis no sprint)
        </span>
        <span className="text-muted">Barra azul: restante · barra cinza: capacidade</span>
      </div>
      {cap.isError && <div className="mb-3 text-[12px] text-muted">Capacidade indisponível; mostrando só o trabalho restante.</div>}
      {rows.length === 0 ? (
        <Empty title="Sem tarefas neste sprint" />
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((r) => (
            <li key={r.name} className="grid grid-cols-[180px_minmax(0,1fr)_120px] items-center gap-3">
              <span className="truncate">{r.name}</span>
              <div className="flex flex-col gap-1">
                <div className="h-2 rounded-sm bg-surface-2">
                  <div className="h-2 rounded-sm bg-new-ink" style={{ width: `${(r.remaining / max) * 100}%` }} />
                </div>
                <div className="h-2 rounded-sm bg-surface-2">
                  <div className="h-2 rounded-sm bg-zone-idle" style={{ width: `${(r.capacity / max) * 100}%` }} />
                </div>
              </div>
              <span className="narrow text-right text-[12px]">
                {r.remaining}h / {Math.round(r.capacity * 10) / 10}h
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-[12px] text-muted">Soma de RemainingWork das tarefas do sprint por pessoa, contra a capacidade de hoje até o fim do sprint.</p>
    </div>
  )
}

export function AnalyticsTab({
  org,
  project,
  team,
  sprint,
  taskItems,
  taskTypes,
  requirementTypes
}: {
  org: string
  project: string
  team: string
  sprint: TeamIteration
  taskItems: WorkItem[]
  taskTypes: string[]
  requirementTypes: string[]
}) {
  const [view, setView] = useState<'burndown' | 'restante'>('burndown')
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex gap-1 border-b border-border px-4 pt-2">
        {(
          [
            ['burndown', 'Burndown'],
            ['restante', 'Trabalho restante']
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setView(k)}
            className={`h-8 border-b-2 px-3 text-sm ${view === k ? 'border-rule-strong font-semibold' : 'border-transparent text-muted hover:text-fg'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {view === 'burndown' ? (
        <Burndown org={org} project={project} team={team} sprint={sprint} taskTypes={taskTypes} requirementTypes={requirementTypes} />
      ) : (
        <Restante org={org} project={project} team={team} sprint={sprint} items={taskItems} />
      )}
    </div>
  )
}
