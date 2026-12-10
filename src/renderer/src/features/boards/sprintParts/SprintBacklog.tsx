// Backlog do sprint: filtros do portal, + Novo work item, reordenar por arrastar, tarefas filhas em hierarquia
// e painel Planejamento para mover itens a outro sprint.
import { useMemo, useState, type ReactNode } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { GripVertical } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
import type { Zone } from '@/lib/zones'
import { Button, Empty, ErrorBox, IdCell, Person, StateLabel } from '@/components/ui'
import { asIdentity, isBlocked, patchWorkItem, typeIcon, wiKey, type TeamIteration, type WorkItem } from '../lib'
import { NewWorkItemModal } from '../NewWorkItemModal'
import { FilterBar, matchesFields, matchesText, type Filters } from './FilterBar'
import { REMAINING, STACK_RANK, errMsg, parentOf, range } from './common'

interface Row {
  w: WorkItem
  depth: number
  top: boolean
}

function SortableRow({ row, selected, checked, zone, onToggle, onOpen, children }: { row: Row; selected: boolean; checked: boolean; zone: Zone; onToggle: (id: number) => void; onOpen: (id: number) => void; children?: ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: row.w.id, disabled: !row.top })
  const f = row.w.fields
  const ico = typeIcon(f['System.WorkItemType'])
  const Icon = ico.icon
  return (
    <tr
      ref={setNodeRef}
      style={{ transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined, transition, opacity: isDragging ? 0.5 : 1 }}
      onClick={() => onOpen(row.w.id)}
      className={`h-9 cursor-pointer border-b border-border hover:bg-surface-2 ${selected ? 'bg-surface-2' : 'bg-surface'}`}
    >
      <td className="w-24 px-2" onClick={(e) => e.stopPropagation()}>
        <span className="flex items-center gap-1">
          {row.top ? (
            <button type="button" aria-label="Arrastar para reordenar" className="cursor-grab text-muted active:cursor-grabbing" {...attributes} {...listeners}>
              <GripVertical className="size-4" />
            </button>
          ) : (
            <span className="inline-block size-4" />
          )}
          <input type="checkbox" aria-label={`Selecionar #${row.w.id}`} checked={checked} onChange={() => onToggle(row.w.id)} />
          <span className="narrow text-[12px] text-muted">{children}</span>
        </span>
      </td>
      <td className="min-w-0 px-3">
        <span className="flex items-center gap-2" style={{ paddingLeft: row.depth * 20 }}>
          <Icon className="size-3.5 shrink-0" style={{ color: ico.color }} />
          <IdCell className="text-[12px]">#{row.w.id}</IdCell>
          <span className="truncate">{f['System.Title']}</span>
          {isBlocked(f) && <StateLabel zone="fail">Bloqueado</StateLabel>}
        </span>
      </td>
      <td className="w-36 px-3">
        <StateLabel zone={zone}>{f['System.State']}</StateLabel>
      </td>
      <td className="w-48 px-3">
        <Person identity={asIdentity(f['System.AssignedTo'])} />
      </td>
      <td className="narrow w-32 px-3 text-right">{f[REMAINING] ?? ''}</td>
    </tr>
  )
}

export function SprintBacklog({
  org,
  project,
  sprint,
  items,
  iterations,
  zone,
  mine,
  openId,
  onOpen
}: {
  org: string
  project: string
  sprint: TeamIteration
  items: WorkItem[]
  iterations: TeamIteration[]
  zone: (w: WorkItem) => Zone
  mine: (w: WorkItem) => boolean
  openId: number | null
  onOpen: (id: number) => void
}) {
  const qc = useQueryClient()
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))
  const [filters, setFilters] = useState<Filters>({ text: '', types: [], people: [], states: [], tags: [], areas: [], mine: false })
  const [newOpen, setNewOpen] = useState(false)
  const [planning, setPlanning] = useState(false)
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [err, setErr] = useState<string | null>(null)
  // Ordem local enquanto a gravação do novo StackRank não volta
  const [order, setOrder] = useState<number[] | null>(null)

  const ids = useMemo(() => new Set(items.map((w) => w.id)), [items])
  const sorted = useMemo(() => {
    if (!order) return items
    const pos = new Map(order.map((id, i) => [id, i] as const))
    return [...items].sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9))
  }, [items, order])

  const passes = (w: WorkItem) => matchesFields(w, filters, mine) && matchesText(w, filters.text)
  const rows: Row[] = useMemo(() => {
    const kids = new Map<number, WorkItem[]>()
    for (const w of sorted) {
      const p = parentOf(w)
      if (p && ids.has(p)) kids.set(p, [...(kids.get(p) ?? []), w])
    }
    const out: Row[] = []
    const walk = (w: WorkItem, depth: number) => {
      const children = kids.get(w.id) ?? []
      // Mostra o item se ele ou algum descendente passa nos filtros
      const anyDesc = (x: WorkItem): boolean => passes(x) || (kids.get(x.id) ?? []).some(anyDesc)
      if (!anyDesc(w)) return
      out.push({ w, depth, top: depth === 0 })
      for (const c of children) walk(c, depth + 1)
    }
    for (const w of sorted) {
      const p = parentOf(w)
      if (!p || !ids.has(p)) walk(w, 0)
    }
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sorted, ids, filters])

  const topIds = rows.filter((r) => r.top).map((r) => r.w.id)
  const rank = (w: WorkItem) => Number(w.fields[STACK_RANK])
  const reorder = useMutation({
    mutationFn: async ({ id, rank: r }: { id: number; rank: number }) => patchWorkItem(org, project, id, [{ op: 'add', path: `/fields/${STACK_RANK}`, value: r }]),
    onSuccess: () => {
      setErr(null)
      qc.invalidateQueries({ queryKey: wiKey(org, project) }).then(() => setOrder(null))
    },
    onError: (e) => {
      setOrder(null)
      setErr(errMsg(e))
    }
  })
  const onDragEnd = (e: DragEndEvent) => {
    const from = topIds.indexOf(Number(e.active.id))
    const to = e.over ? topIds.indexOf(Number(e.over.id)) : -1
    if (from < 0 || to < 0 || from === to) return
    const next = [...topIds]
    next.splice(to, 0, next.splice(from, 1)[0])
    const byId = new Map(items.map((w) => [w.id, w]))
    const prev = byId.get(next[to - 1])
    const after = byId.get(next[to + 1])
    const pr = prev ? rank(prev) : NaN
    const nr = after ? rank(after) : NaN
    // Novo StackRank: entre os vizinhos; nas pontas, um passo além do vizinho
    const value = !Number.isNaN(pr) && !Number.isNaN(nr) ? (pr + nr) / 2 : !Number.isNaN(nr) ? nr - 1 : !Number.isNaN(pr) ? pr + 1 : NaN
    setOrder([...next, ...items.map((w) => w.id).filter((id) => !next.includes(id))])
    if (Number.isNaN(value)) {
      setOrder(null)
      setErr('Não foi possível calcular a nova posição: os itens vizinhos não têm ordem (StackRank).')
      return
    }
    reorder.mutate({ id: Number(e.active.id), rank: value })
  }

  const moveTo = useMutation({
    mutationFn: async (path: string) => {
      for (const id of picked) await patchWorkItem(org, project, id, [{ op: 'add', path: '/fields/System.IterationPath', value: path }])
    },
    onSuccess: () => {
      setErr(null)
      setPicked(new Set())
      qc.invalidateQueries({ queryKey: wiKey(org, project) })
    },
    onError: (e) => setErr(errMsg(e))
  })
  const toggle = (id: number) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  let n = 0
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <FilterBar
        items={items}
        value={filters}
        onChange={setFilters}
        mineCount={items.filter(mine).length}
        extra={
          <>
            <Button size="sm" variant="primary" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={() => setNewOpen(true)}>
              Novo work item
            </Button>
            <Button size="sm" variant={planning ? 'primary' : 'default'} onClick={() => setPlanning((p) => !p)}>
              Planejamento
            </Button>
          </>
        }
      />
      {err && <ErrorBox error={err} onRetry={() => setErr(null)} />}
      <div className="flex min-h-0 flex-1">
        <div className="min-h-0 min-w-0 flex-1 overflow-auto">
          {items.length === 0 ? (
            <Empty title="Nenhum item neste sprint">Use "Novo work item" para criar o primeiro.</Empty>
          ) : rows.length === 0 ? (
            <Empty title="Nenhum item com esses filtros">Ajuste ou limpe os filtros.</Empty>
          ) : (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
              <SortableContext items={topIds} strategy={verticalListSortingStrategy}>
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-border colhead">
                      <th className="h-8 px-2 text-left">Ordem</th>
                      <th className="h-8 px-3 text-left">Título</th>
                      <th className="h-8 px-3 text-left">Estado</th>
                      <th className="h-8 px-3 text-left">Atribuído a</th>
                      <th className="h-8 px-3 text-right">Trabalho restante</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <SortableRow key={r.w.id} row={r} selected={openId === r.w.id} checked={picked.has(r.w.id)} zone={zone(r.w)} onToggle={toggle} onOpen={onOpen}>
                        {r.top ? ++n : ''}
                      </SortableRow>
                    ))}
                  </tbody>
                </table>
              </SortableContext>
            </DndContext>
          )}
        </div>
        {planning && (
          <aside className="flex w-72 shrink-0 flex-col gap-2 overflow-auto border-l border-border bg-surface p-3" aria-label="Planejamento">
            <h3 className="text-base font-semibold border-b border-border pb-1">Planejamento</h3>
            <p className="text-[12px] text-muted">
              {picked.size === 0 ? 'Marque itens na lista para movê-los a outro sprint.' : `${picked.size} ${picked.size === 1 ? 'item selecionado' : 'itens selecionados'}. Escolha o sprint de destino:`}
            </p>
            <ul className="flex flex-col">
              {iterations.map((i) => (
                <li key={i.id}>
                  <button
                    type="button"
                    disabled={picked.size === 0 || i.id === sprint.id || moveTo.isPending}
                    onClick={() => moveTo.mutate(i.path)}
                    className="flex w-full flex-col items-start border-l-[3px] border-transparent px-3 py-1.5 text-left hover:bg-surface-2 disabled:opacity-50"
                  >
                    <span className="truncate">
                      {i.name}
                      {i.id === sprint.id ? ' (atual)' : ''}
                    </span>
                    <span className="narrow text-[12px] text-muted">{range(i.attributes?.startDate, i.attributes?.finishDate) || 'Sem datas'}</span>
                  </button>
                </li>
              ))}
            </ul>
            {picked.size > 0 && (
              <Button size="sm" variant="ghost" onClick={() => setPicked(new Set())}>
                Limpar seleção
              </Button>
            )}
          </aside>
        )}
      </div>
      <NewWorkItemModal org={org} project={project} open={newOpen} onClose={() => setNewOpen(false)} onCreated={(id) => { setNewOpen(false); onOpen(id) }} iterationPath={sprint.path} />
    </div>
  )
}
