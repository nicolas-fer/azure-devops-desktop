// Painéis laterais: Planejamento (sprints do time) e Mapeamento (pais do nível acima). Soltar um item atualiza iteração ou pai.
import { useState } from 'react'
import { useDroppable } from '@dnd-kit/core'
import { Empty, Input, Loading, ZoneSquare, cx } from '@/components/ui'
import { shortDate, typeIcon, type TeamIteration, type WorkItem } from '../lib'
import { pointsOf } from './model'
import { AdoIcon } from '@/components/AdoIcon'

function SprintDrop({ it, items }: { it: TeamIteration; items: WorkItem[] }) {
  const { setNodeRef, isOver } = useDroppable({ id: `sp-${it.id}`, data: { kind: 'sprint', path: it.path } })
  const mine = items.filter((w) => w.fields['System.IterationPath'] === it.path)
  const pts = mine.reduce((s, w) => s + pointsOf(w), 0)
  const tf = it.attributes?.timeFrame
  return (
    <div ref={setNodeRef} className={cx('flex flex-col gap-0.5 border-b border-border px-3 py-2 transition-colors', isOver && 'bg-surface-2 shadow-[inset_0_0_0_2px_var(--color-focus)]')}>
      <div className="flex items-center gap-2">
        {tf === 'current' && <ZoneSquare zone="progress" />}
        <span className="min-w-0 flex-1 truncate font-semibold">{it.name}</span>
        <span className="narrow text-[12px] text-muted">{mine.length} {mine.length === 1 ? 'item' : 'itens'}</span>
      </div>
      <div className="flex items-center gap-2 text-[12px] text-muted">
        <span>{it.attributes?.startDate ? `${shortDate(it.attributes.startDate)} – ${shortDate(it.attributes.finishDate)}` : 'Sem datas'}</span>
        <span className="flex-1" />
        <span className="narrow">{pts} pts</span>
      </div>
    </div>
  )
}

export function PlanningPanel({ iterations, items, loading }: { iterations: TeamIteration[]; items: WorkItem[]; loading: boolean }) {
  const sorted = [...iterations].sort((a, b) => String(a.attributes?.startDate ?? '').localeCompare(String(b.attributes?.startDate ?? '')))
  return (
    <aside className="flex w-80 shrink-0 flex-col overflow-auto border-l border-border bg-surface" aria-label="Planejamento">
      <div className="text-base font-semibold border-b border-border px-3 py-2">Planejamento</div>
      <div className="border-b border-border px-3 py-2 text-[12px] text-muted">Arraste um item para um sprint para mudar a iteração dele.</div>
      {loading ? <Loading label="Carregando sprints…" /> : sorted.length === 0 ? <Empty title="Nenhum sprint">O time não tem iterações selecionadas.</Empty> : sorted.map((it) => <SprintDrop key={it.id} it={it} items={items} />)}
    </aside>
  )
}

function ParentDrop({ w, count }: { w: WorkItem; count: number }) {
  const { setNodeRef, isOver } = useDroppable({ id: `mp-${w.id}`, data: { kind: 'parent', id: w.id } })
  const ico = typeIcon(w.fields['System.WorkItemType'])
  return (
    <div ref={setNodeRef} className={cx('flex items-center gap-2 border-b border-border px-3 py-2 text-sm', isOver && 'bg-surface-2 shadow-[inset_0_0_0_2px_var(--color-focus)]')}>
      <AdoIcon name={ico.icon} size={14} className="shrink-0" style={{ color: ico.color }} />
      <span className="narrow text-muted">#{w.id}</span>
      <span className="min-w-0 flex-1 truncate" title={w.fields['System.Title']}>
        {w.fields['System.Title']}
      </span>
      <span className="narrow text-[12px] text-muted">{count}</span>
    </div>
  )
}

export function MappingPanel({ parents, children, hasLevelAbove, loading }: { parents: WorkItem[]; children: WorkItem[]; hasLevelAbove: boolean; loading: boolean }) {
  const [q, setQ] = useState('')
  const counts = new Map<number, number>()
  for (const c of children) {
    const p = Number(c.fields['System.Parent'])
    if (p) counts.set(p, (counts.get(p) ?? 0) + 1)
  }
  const list = parents.filter((p) => `${p.id} ${p.fields['System.Title']}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <aside className="flex w-80 shrink-0 flex-col overflow-auto border-l border-border bg-surface" aria-label="Mapeamento">
      <div className="text-base font-semibold border-b border-border px-3 py-2">Mapeamento</div>
      <div className="border-b border-border px-3 py-2 text-[12px] text-muted">Arraste um item para um pai do nível acima para mudar o pai dele.</div>
      {!hasLevelAbove ? (
        <Empty title="Nível mais alto">Não há nível acima para mapear.</Empty>
      ) : (
        <>
          <div className="border-b border-border p-2">
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar pai" aria-label="Buscar pai" />
          </div>
          {loading ? <Loading label="Carregando pais…" /> : list.length === 0 ? <Empty title="Nenhum pai" /> : list.map((p) => <ParentDrop key={p.id} w={p} count={counts.get(p.id) ?? 0} />)}
        </>
      )}
    </aside>
  )
}
