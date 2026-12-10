// Taskboard do sprint: linhas por História ou por Pessoa, cartões arrastáveis entre estados, edição no cartão,
// "+" para criar tarefa filha, recolher/expandir linhas, Opções de coluna e painel Detalhes do trabalho.
import { useMemo, useState, type ReactNode } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { ChevronDown, ChevronRight, PanelRight, Settings2 } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
import { ado, seg } from '@/lib/api'
import type { Zone } from '@/lib/zones'
import { Button, Empty, ErrorBox, IconButton, IdCell, Input, Person, Select, ZoneSquare, ZoneStripe } from '@/components/ui'
import { asIdentity, patchWorkItem, typeIcon, wiKey, type TeamIteration, type WiState, type WorkItem } from '../lib'
import { FilterBar, isFiltering, matchesFields, matchesText, type Filters } from './FilterBar'
import { MenuItem, Popover } from './Popover'
import { WorkDetails } from './WorkDetails'
import { NONE, REMAINING, errMsg, parentOf, personOf, remainingOf, useCapacity, useTeamDaysOff, type TeamMemberRef } from './common'

type GroupBy = 'historias' | 'pessoas'

const KEY_DONE = 'boards.sprint.taskboard.showDone'
const KEY_HIDDEN = 'boards.sprint.taskboard.hiddenColumns'
const KEY_GROUP = 'boards.sprint.taskboard.groupBy'
const read = <T,>(k: string, d: T): T => {
  try {
    const v = localStorage.getItem(k)
    return v === null ? d : (JSON.parse(v) as T)
  } catch {
    return d
  }
}
const write = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v))
  } catch {
    /* sem armazenamento: vale só nesta sessão */
  }
}

interface Lane {
  key: string
  /** Id do item pai (0 = sem pai); nulo nas linhas por pessoa. */
  pid: number | null
  title: string
  parent?: WorkItem
  tasks: WorkItem[]
  closed: boolean
}

function DropCell({ id, state, grow, children }: { id: string; state: string; grow: number; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id, data: { state } })
  return (
    <div
      ref={setNodeRef}
      style={{ flexGrow: grow }}
      className={`grid min-h-16 min-w-[220px] basis-0 grid-cols-[repeat(auto-fill,minmax(176px,1fr))] content-start gap-2 rounded-sm p-1 transition-colors ${isOver ? 'bg-surface-2 outline-2 outline-dashed outline-focus' : ''}`}
    >
      {children}
    </div>
  )
}

function CardMenu({ w, iterations, current, onOpen, onMoveIteration, onDelete }: { w: WorkItem; iterations: TeamIteration[]; current: string; onOpen: () => void; onMoveIteration: (path: string) => void; onDelete: () => void }) {
  const [sub, setSub] = useState(false)
  return (
    <Popover
      align="right"
      width={220}
      trigger={({ toggle }) => (
        <IconButton
          title="Menu do cartão"
          onClick={(e) => {
            e.stopPropagation()
            setSub(false)
            toggle()
          }}
          className="size-5"
        >
          <AdoIcon name="More" size={14} />
        </IconButton>
      )}
    >
      {(close) =>
        sub ? (
          <>
            <button type="button" className="h-8 w-full px-3 text-left text-[12px] text-muted hover:bg-surface-2" onClick={() => setSub(false)}>
              ← Voltar
            </button>
            {iterations.length === 0 && <div className="px-3 py-2 text-[12px] text-muted">Nenhuma iteração do time.</div>}
            {iterations.map((i) => (
              <MenuItem
                key={i.id}
                disabled={i.path === current}
                onClick={() => {
                  close()
                  onMoveIteration(i.path)
                }}
              >
                <span className="truncate">{i.name}</span>
              </MenuItem>
            ))}
          </>
        ) : (
          <>
            <MenuItem
              onClick={() => {
                close()
                onOpen()
              }}
            >
              Abrir
            </MenuItem>
            <MenuItem onClick={() => setSub(true)}>Mover para iteração…</MenuItem>
            <MenuItem
              danger
              onClick={() => {
                close()
                if (window.confirm(`Excluir #${w.id} "${w.fields['System.Title']}"? O item vai para a lixeira do Azure DevOps.`)) onDelete()
              }}
            >
              Excluir
            </MenuItem>
          </>
        )
      }
    </Popover>
  )
}

function TaskCard({
  w,
  zone,
  mine,
  members,
  iterations,
  onOpen,
  onPatch,
  onDelete
}: {
  w: WorkItem
  zone: Zone
  mine: boolean
  members: TeamMemberRef[]
  iterations: TeamIteration[]
  onOpen: (id: number) => void
  onPatch: (w: WorkItem, ops: { op: string; path: string; value: unknown }[]) => void
  onDelete: (w: WorkItem) => void
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: `task-${w.id}`, data: { item: w } })
  const f = w.fields
  const ico = typeIcon(f['System.WorkItemType'])
  const Icon = ico.icon
  const who = asIdentity(f['System.AssignedTo'])
  const [editRem, setEditRem] = useState<string | null>(null)
  const [editWho, setEditWho] = useState(false)
  const rem = f[REMAINING]
  const commitRem = () => {
    if (editRem === null) return
    const n = editRem.trim() === '' ? null : Number(editRem)
    setEditRem(null)
    if (n !== null && Number.isNaN(n)) return
    if ((n ?? undefined) === (rem ?? undefined)) return
    onPatch(w, [n === null ? { op: 'remove', path: `/fields/${REMAINING}`, value: undefined } : { op: 'add', path: `/fields/${REMAINING}`, value: n }])
  }
  const stop = { onPointerDown: (e: React.PointerEvent) => e.stopPropagation(), onClick: (e: React.MouseEvent) => e.stopPropagation() }
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      role="button"
      tabIndex={0}
      onClick={() => onOpen(w.id)}
      style={{ transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined, opacity: isDragging ? 0.5 : 1 }}
      className="relative flex cursor-pointer overflow-hidden rounded-md bg-surface shadow-sm hover:bg-row-hover active:cursor-grabbing"
    >
      <ZoneStripe zone={zone} mine={mine} />
      <div className="min-w-0 flex-1 p-2">
        <div className="mb-1 flex items-center gap-1.5">
          <Icon className="size-3.5 shrink-0" style={{ color: ico.color }} />
          <IdCell className="text-[12px]">#{w.id}</IdCell>
          <span className="flex-1" />
          {editRem !== null ? (
            <span {...stop}>
              <Input
                type="number"
                min={0}
                step="0.5"
                autoFocus
                value={editRem}
                aria-label="Trabalho restante (h)"
                className="h-6 w-16 px-1 text-right text-[12px]"
                onChange={(e) => setEditRem(e.target.value)}
                onBlur={commitRem}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRem()
                  if (e.key === 'Escape') setEditRem(null)
                }}
              />
            </span>
          ) : (
            <button type="button" title="Editar trabalho restante" className="narrow rounded-sm px-1 text-[12px] font-semibold hover:bg-surface-2" {...stop} onClick={(e) => { e.stopPropagation(); setEditRem(rem === undefined ? '' : String(rem)) }}>
              {rem !== undefined ? `${rem}h` : '– h'}
            </button>
          )}
          <CardMenu
            w={w}
            iterations={iterations}
            current={f['System.IterationPath']}
            onOpen={() => onOpen(w.id)}
            onMoveIteration={(path) => onPatch(w, [{ op: 'add', path: '/fields/System.IterationPath', value: path }])}
            onDelete={() => onDelete(w)}
          />
        </div>
        {/* Título sempre ocupa 2 linhas e a linha de responsável sempre existe: todos os cards ficam da mesma altura */}
        <div className="line-clamp-2 min-h-9 leading-[18px]">{f['System.Title']}</div>
        <div className="mt-1 flex h-6 items-center" {...stop}>
          {editWho ? (
            <Select
              autoFocus
              value={who?.uniqueName ?? ''}
              aria-label="Atribuído a"
              className="h-6 w-full text-[12px]"
              onBlur={() => setEditWho(false)}
              onChange={(e) => {
                setEditWho(false)
                if (e.target.value !== (who?.uniqueName ?? '')) onPatch(w, [{ op: 'add', path: '/fields/System.AssignedTo', value: e.target.value }])
              }}
            >
              <option value="">Não atribuído</option>
              {members.map((m) => (
                <option key={m.id} value={m.uniqueName ?? m.displayName}>
                  {m.displayName}
                </option>
              ))}
            </Select>
          ) : (
            <button type="button" title="Alterar responsável" className="flex min-w-0 flex-1 items-center rounded-sm text-left hover:bg-surface-2" onClick={() => setEditWho(true)}>
              {who ? <Person identity={who} size={18} /> : <span className="text-[12px] text-muted">Não atribuído</span>}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

export function Taskboard({
  org,
  project,
  team,
  sprint,
  items,
  taskTypes,
  requirementTypes,
  states,
  zone,
  stateZone,
  mine,
  members,
  iterations,
  onOpen,
  onMove
}: {
  org: string
  project: string
  team: string
  sprint: TeamIteration
  items: WorkItem[]
  taskTypes: string[]
  requirementTypes: string[]
  states: WiState[]
  zone: (w: WorkItem) => Zone
  stateZone: (s: string) => Zone
  mine: (w: WorkItem) => boolean
  members: TeamMemberRef[]
  iterations: TeamIteration[]
  onOpen: (id: number) => void
  onMove: (w: WorkItem, state: string) => void
}) {
  const qc = useQueryClient()
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))
  const [filters, setFilters] = useState<Filters>({ text: '', types: [], people: [], states: [], tags: [], areas: [], mine: false })
  const [groupBy, setGroupByState] = useState<GroupBy>(() => read<GroupBy>(KEY_GROUP, 'historias'))
  const [showDone, setShowDoneState] = useState<boolean>(() => read(KEY_DONE, false))
  const [hiddenCols, setHiddenColsState] = useState<string[]>(() => read(KEY_HIDDEN, []))
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [details, setDetails] = useState(false)
  const [adding, setAdding] = useState<string | null>(null)
  const [newTitle, setNewTitle] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const cap = useCapacity(org, project, team, sprint.id)
  const teamOff = useTeamDaysOff(org, project, team, sprint.id)

  const setGroupBy = (g: GroupBy) => { setGroupByState(g); write(KEY_GROUP, g) }
  const setShowDone = (v: boolean) => { setShowDoneState(v); write(KEY_DONE, v) }
  const setHiddenCols = (v: string[]) => { setHiddenColsState(v); write(KEY_HIDDEN, v) }

  const invalidate = () => qc.invalidateQueries({ queryKey: wiKey(org, project) })
  const patch = useMutation({
    mutationFn: ({ w, ops }: { w: WorkItem; ops: { op: string; path: string; value: unknown }[] }) => patchWorkItem(org, project, w.id, ops as never),
    onSuccess: () => { setErr(null); invalidate() },
    onError: (e) => setErr(errMsg(e))
  })
  const del = useMutation({
    mutationFn: (w: WorkItem) => ado({ org, method: 'DELETE', path: `${seg(project)}/_apis/wit/workitems/${w.id}` }),
    onSuccess: () => { setErr(null); invalidate() },
    onError: (e) => setErr(errMsg(e))
  })
  const addChild = useMutation({
    mutationFn: ({ parent, title }: { parent: WorkItem; title: string }) =>
      ado({
        org,
        method: 'POST',
        path: `${seg(project)}/_apis/wit/workitems/$${seg(taskTypes[0] ?? 'Task')}`,
        contentType: 'application/json-patch+json',
        body: [
          { op: 'add', path: '/fields/System.Title', value: title },
          { op: 'add', path: '/fields/System.IterationPath', value: sprint.path },
          ...(parent.fields['System.AreaPath'] ? [{ op: 'add', path: '/fields/System.AreaPath', value: parent.fields['System.AreaPath'] }] : []),
          { op: 'add', path: '/relations/-', value: { rel: 'System.LinkTypes.Hierarchy-Reverse', url: parent.url } }
        ]
      }),
    onSuccess: () => { setErr(null); setAdding(null); setNewTitle(''); invalidate() },
    onError: (e) => setErr(errMsg(e))
  })

  const allTasks = useMemo(() => items.filter((w) => taskTypes.includes(w.fields['System.WorkItemType'])), [items, taskTypes])
  const byId = useMemo(() => new Map(items.map((w) => [w.id, w])), [items])
  const isClosed = (w: WorkItem) => {
    const z = zone(w)
    return z === 'done' || z === 'idle'
  }
  const cardFiltered = filters.types.length + filters.people.length + filters.states.length + filters.tags.length + filters.areas.length > 0 || filters.mine
  const hasText = filters.text.trim() !== ''
  const tasks = allTasks.filter((t) => matchesFields(t, filters, mine) && (!hasText || matchesText(t, filters.text) || matchesText(byId.get(parentOf(t)), filters.text)))

  const allLanes: Lane[] = useMemo(() => {
    if (groupBy === 'pessoas') {
      const names = [...new Set(allTasks.map(personOf))].sort((a, b) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b, 'pt-BR')))
      return names.map((n) => {
        const children = allTasks.filter((t) => personOf(t) === n)
        return { key: `p:${n || NONE}`, pid: null, title: n || 'Não atribuído', tasks: children, closed: children.every(isClosed) }
      })
    }
    const ids = [...new Set([...items.filter((w) => requirementTypes.includes(w.fields['System.WorkItemType'])).map((w) => w.id), ...allTasks.map(parentOf)])].sort((a, b) => (a === 0 ? 1 : 0) - (b === 0 ? 1 : 0))
    return ids.map((pid) => {
      const p = pid ? byId.get(pid) : undefined
      const children = allTasks.filter((t) => parentOf(t) === pid)
      return {
        key: `s:${pid}`,
        pid,
        title: pid ? (p?.fields['System.Title'] ?? `Item #${pid}`) : 'Sem item pai',
        parent: p,
        tasks: children,
        // Linha concluída: pai fechado (Done/Removed) e nenhum filho em aberto
        closed: !!p && isClosed(p) && children.every(isClosed)
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupBy, items, allTasks, byId, requirementTypes, zone])

  const visibleTask = (t: WorkItem, l: Lane) => showDone || l.pid !== 0 || !isClosed(t)
  const lanes = allLanes.filter((l) => {
    if (!showDone && l.closed) return false
    const has = tasks.some((t) => l.tasks.includes(t) && visibleTask(t, l))
    if (cardFiltered) return has
    if (hasText) return has || matchesText(l.parent, filters.text)
    return l.pid !== 0 || has
  })
  const shown = (l: Lane) => l.tasks.filter((t) => tasks.includes(t) && visibleTask(t, l))
  const cols = states.filter((s) => !hiddenCols.includes(s.name))
  const grow = Object.fromEntries(cols.map((s) => [s.name, Math.min(4, Math.max(1, ...lanes.map((l) => shown(l).filter((t) => t.fields['System.State'] === s.name).length)))]))
  const hiddenClosed = showDone ? 0 : allLanes.filter((l) => l.closed).length
  const anyFilter = isFiltering(filters)

  const onDragEnd = (e: DragEndEvent) => {
    const w = e.active.data.current?.item as WorkItem | undefined
    const drop = e.over?.data.current as { state?: string } | undefined
    if (!w || !drop?.state || w.fields['System.State'] === drop.state) return
    onMove(w, drop.state)
  }
  const toggle = (k: string) => setCollapsed((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n })

  if (allLanes.length === 0) return <Empty title="Nenhum item neste sprint">Os itens do sprint ({taskTypes.join(', ')}) aparecem agrupados pelo item pai.</Empty>

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <FilterBar
        items={allTasks}
        value={filters}
        onChange={setFilters}
        mineCount={allTasks.filter(mine).length}
        extra={
          <>
            <Select value={groupBy} onChange={(e) => setGroupBy(e.target.value as GroupBy)} className="w-40" aria-label="Agrupar por">
              <option value="historias">Agrupar: Histórias</option>
              <option value="pessoas">Agrupar: Pessoas</option>
            </Select>
            <Button size="sm" onClick={() => setCollapsed(new Set(lanes.map((l) => l.key)))}>Recolher tudo</Button>
            <Button size="sm" onClick={() => setCollapsed(new Set())}>Expandir tudo</Button>
            <Popover
              align="right"
              width={240}
              trigger={({ toggle }) => (
                <Button size="sm" icon={<Settings2 className="size-3.5" />} onClick={toggle}>
                  Opções de coluna
                </Button>
              )}
            >
              {() => (
                <>
                  <div className="text-sm font-semibold px-3 py-1">Colunas</div>
                  {states.map((s) => (
                    <label key={s.name} className="flex h-8 cursor-pointer items-center gap-2 px-3 hover:bg-surface-2">
                      <input type="checkbox" checked={!hiddenCols.includes(s.name)} onChange={(e) => setHiddenCols(e.target.checked ? hiddenCols.filter((c) => c !== s.name) : [...hiddenCols, s.name])} />
                      <ZoneSquare zone={stateZone(s.name)} />
                      <span className="truncate">{s.name}</span>
                    </label>
                  ))}
                  <div className="my-1 border-t border-border" />
                  <label className="flex h-8 cursor-pointer items-center gap-2 px-3 hover:bg-surface-2">
                    <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} />
                    <span>Mostrar concluídos{hiddenClosed > 0 ? ` (${hiddenClosed} ocultos)` : ''}</span>
                  </label>
                </>
              )}
            </Popover>
            <Button size="sm" variant={details ? 'primary' : 'default'} icon={<PanelRight className="size-3.5" />} onClick={() => setDetails((d) => !d)}>
              Detalhes do trabalho
            </Button>
          </>
        }
      />
      {err && <ErrorBox error={err} onRetry={() => setErr(null)} />}
      <div className="flex min-h-0 flex-1">
        {lanes.length === 0 ? (
          <div className="flex-1">
            <Empty title={anyFilter ? 'Nenhum item com esses filtros' : 'Tudo concluído neste sprint'}>
              {anyFilter ? 'Ajuste ou limpe os filtros.' : 'Marque "Mostrar concluídos" em Opções de coluna para ver os itens fechados.'}
            </Empty>
          </div>
        ) : (
          <div className="min-h-0 min-w-0 flex-1 overflow-auto px-4 pb-4">
            <DndContext sensors={sensors} onDragEnd={onDragEnd}>
              {/* Colunas de estado dividem a largura disponível; abaixo do mínimo a área rola na horizontal */}
              <div className="flex flex-col" style={{ minWidth: 240 + cols.length * (220 + 12) }}>
                <div className="sticky top-0 z-20 flex gap-3 border-b border-border bg-bg pt-4 pb-1">
                  <div className="w-[240px] shrink-0 colhead">{groupBy === 'pessoas' ? 'Pessoa' : 'Item'}</div>
                  {cols.map((s) => (
                    <div key={s.name} className="flex min-w-[220px] basis-0 items-center gap-2 colhead" style={{ flexGrow: grow[s.name] }}>
                      <ZoneSquare zone={stateZone(s.name)} />
                      <span>{s.name}</span>
                      <span className="narrow text-sm font-semibold text-fg">{lanes.reduce((n, l) => n + shown(l).filter((t) => t.fields['System.State'] === s.name).length, 0)}</span>
                    </div>
                  ))}
                </div>
                {lanes.map((l) => {
                  const open = !collapsed.has(l.key)
                  const laneTasks = shown(l)
                  const remaining = laneTasks.reduce((s, t) => s + remainingOf(t), 0)
                  const ico = l.parent ? typeIcon(l.parent.fields['System.WorkItemType']) : null
                  const Ico = ico?.icon
                  return (
                    <div key={l.key} className="flex gap-3 border-b border-border py-2">
                      <div className="w-[240px] shrink-0">
                        <div className="flex items-start gap-1">
                          <button type="button" aria-label={open ? 'Recolher linha' : 'Expandir linha'} aria-expanded={open} onClick={() => toggle(l.key)} className="mt-0.5 shrink-0 rounded-sm hover:bg-surface-2">
                            {open ? <AdoIcon name="ChevronDown" className="size-4" /> : <AdoIcon name="ChevronRight" className="size-4" />}
                          </button>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              {Ico && ico && <Ico className="size-3.5 shrink-0" style={{ color: ico.color }} />}
                              {l.parent && <IdCell className="text-[12px]">#{l.parent.id}</IdCell>}
                            </div>
                            {l.parent ? (
                              <button type="button" className="line-clamp-2 text-left font-semibold hover:underline" onClick={() => onOpen((l.parent as WorkItem).id)}>
                                {l.title}
                              </button>
                            ) : (
                              <div className="line-clamp-2 font-semibold">{l.title}</div>
                            )}
                            <div className="narrow text-[12px] text-muted">
                              {laneTasks.length} {laneTasks.length === 1 ? 'tarefa' : 'tarefas'} · {remaining}h
                            </div>
                          </div>
                          {l.parent && (
                            <IconButton title="Nova tarefa filha" className="size-6" onClick={() => { setAdding(l.key); setNewTitle('') }}>
                              <AdoIcon name="CalculatorAddition" className="size-4" />
                            </IconButton>
                          )}
                        </div>
                        {adding === l.key && l.parent && (
                          <div className="mt-1 flex gap-1 pl-5">
                            <Input
                              autoFocus
                              value={newTitle}
                              placeholder="Título da tarefa"
                              aria-label="Título da nova tarefa"
                              onChange={(e) => setNewTitle(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && newTitle.trim()) addChild.mutate({ parent: l.parent as WorkItem, title: newTitle.trim() })
                                if (e.key === 'Escape') setAdding(null)
                              }}
                            />
                            <Button size="sm" variant="primary" loading={addChild.isPending} disabled={!newTitle.trim()} onClick={() => addChild.mutate({ parent: l.parent as WorkItem, title: newTitle.trim() })}>
                              Criar
                            </Button>
                          </div>
                        )}
                      </div>
                      {open ? (
                        cols.map((s) => (
                          <DropCell key={s.name} id={`${l.key}|${s.name}`} state={s.name} grow={grow[s.name]}>
                            {laneTasks
                              .filter((t) => t.fields['System.State'] === s.name)
                              .map((t) => (
                                <TaskCard key={t.id} w={t} zone={zone(t)} mine={mine(t)} members={members} iterations={iterations} onOpen={onOpen} onPatch={(w, ops) => patch.mutate({ w, ops })} onDelete={(w) => del.mutate(w)} />
                              ))}
                          </DropCell>
                        ))
                      ) : (
                        <div className="flex-1 self-center text-[12px] text-muted">Linha recolhida</div>
                      )}
                    </div>
                  )
                })}
              </div>
            </DndContext>
          </div>
        )}
        {details && <WorkDetails tasks={tasks} capacity={cap.data} teamOff={teamOff.data ?? []} sprint={sprint} />}
      </div>
    </div>
  )
}
