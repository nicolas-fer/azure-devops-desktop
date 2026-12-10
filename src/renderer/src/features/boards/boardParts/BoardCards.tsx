// Cartões do quadro: campos por tipo (cardsettings), cores (cardrulesettings), checklist de filhos e menu "…".
import { useState, type ReactNode } from 'react'
import { useDraggable, useDroppable } from '@dnd-kit/core'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
import { Badge, IdCell, Person, StateLabel, ZoneStripe, type Zone } from '@/components/ui'
import { asIdentity, isBlocked, typeIcon, type TeamIteration, type WorkItem } from '../lib'
import { Popover, menuItemCls } from './Popover'
import { DEFAULT_CARD_FIELDS, fillFor, splitTags, tagColor, type BoardCol, type BoardRow, type CardRuleSettings, type CardSettings, type FieldDef } from './boardApi'

export interface DisplayOptions {
  id: boolean
  assignee: boolean
  tags: boolean
  effort: boolean
  fields: boolean
  checklist: boolean
  emptyLanes: boolean
}
export const DEFAULT_DISPLAY: DisplayOptions = { id: true, assignee: true, tags: true, effort: true, fields: true, checklist: true, emptyLanes: true }

export interface CardActions {
  onOpen: (id: number) => void
  onRename: (w: WorkItem, title: string) => void
  onMoveIteration: (w: WorkItem, path: string) => void
  onMoveColumn: (w: WorkItem, col: BoardCol) => void
  onMoveTop: (w: WorkItem) => void
  onAddChild: (w: WorkItem, title: string) => Promise<unknown> | void
  onToggleChild: (child: WorkItem, done: boolean) => void
  onDelete: (w: WorkItem) => void
  /** Criar branch não tem fluxo próprio no app: abre o item no portal. */
  onNewBranch: (w: WorkItem) => void
}

export interface ChildInfo {
  item: WorkItem
  done: boolean
}

function Sub({ label, children }: { label: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button type="button" className={menuItemCls} onClick={() => setOpen((v) => !v)}>
        {open ? <AdoIcon name="ChevronDown" size={14} /> : <AdoIcon name="ChevronRight" size={14} />}
        {label}
      </button>
      {open && <div className="max-h-48 overflow-auto border-y border-border bg-surface-2/50 pl-3">{children(() => setOpen(false))}</div>}
    </div>
  )
}

function CardMenu({
  w,
  cols,
  iterations,
  canAddChild,
  actions,
  onEditTitle,
  onAddTask
}: {
  w: WorkItem
  cols: BoardCol[]
  iterations: TeamIteration[]
  canAddChild: boolean
  actions: CardActions
  onEditTitle: () => void
  onAddTask: () => void
}) {
  return (
    <Popover
      align="right"
      trigger={({ toggle }) => (
        <button
          type="button"
          title="Ações do cartão"
          aria-label="Ações do cartão"
          onClick={(e) => {
            e.stopPropagation()
            toggle()
          }}
          className="inline-flex size-6 items-center justify-center rounded-sm text-muted hover:bg-surface-2 hover:text-fg"
        >
          <AdoIcon name="More" className="size-4" />
        </button>
      )}
    >
      {(close) => {
        const run = (fn: () => void) => () => {
          close()
          fn()
        }
        return (
          <div onClick={(e) => e.stopPropagation()}>
            <button type="button" className={menuItemCls} onClick={run(() => actions.onOpen(w.id))}>
              Abrir
            </button>
            <button type="button" className={menuItemCls} onClick={run(onEditTitle)}>
              Editar título
            </button>
            <Sub label="Mover para iteração">
              {(c) => (
                <>
                  {iterations.length === 0 && <div className="px-3 py-1 text-[12px] text-muted">Sem iterações</div>}
                  {iterations.map((it) => (
                    <button
                      key={it.id}
                      type="button"
                      className={menuItemCls}
                      disabled={it.path === w.fields['System.IterationPath']}
                      onClick={run(() => {
                        c()
                        actions.onMoveIteration(w, it.path)
                      })}
                    >
                      {it.name}
                    </button>
                  ))}
                </>
              )}
            </Sub>
            <Sub label="Mover para coluna">
              {(c) => (
                <>
                  {cols.map((col) => (
                    <button
                      key={col.id}
                      type="button"
                      className={menuItemCls}
                      onClick={run(() => {
                        c()
                        actions.onMoveColumn(w, col)
                      })}
                    >
                      {col.name}
                    </button>
                  ))}
                </>
              )}
            </Sub>
            <button type="button" className={menuItemCls} onClick={run(() => actions.onMoveTop(w))}>
              Mover para o topo
            </button>
            {canAddChild && (
              <button type="button" className={menuItemCls} onClick={run(onAddTask)}>
                Adicionar tarefa
              </button>
            )}
            <button type="button" className={menuItemCls} title="Abre o item no portal para criar a branch" onClick={run(() => actions.onNewBranch(w))}>
              Nova branch
            </button>
            <button type="button" className={`${menuItemCls} text-fail-ink`} onClick={run(() => actions.onDelete(w))}>
              Excluir
            </button>
          </div>
        )
      }}
    </Popover>
  )
}

function fieldText(v: unknown): string {
  if (v === null || v === undefined || v === '') return ''
  if (typeof v === 'object') return (v as { displayName?: string }).displayName ?? ''
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return new Date(v).toLocaleDateString('pt-BR')
  return String(v)
}

export function BoardCard({
  w,
  zone,
  mine,
  cols,
  col,
  lane,
  done,
  iterations,
  cardSettings,
  rules,
  fieldDefs,
  display,
  subtasks,
  canAddChild,
  actions
}: {
  w: WorkItem
  zone: Zone
  mine: boolean
  cols: BoardCol[]
  col: BoardCol | undefined
  lane: BoardRow | undefined
  done: boolean
  iterations: TeamIteration[]
  cardSettings?: CardSettings
  rules?: CardRuleSettings
  fieldDefs?: FieldDef[]
  display: DisplayOptions
  subtasks: ChildInfo[]
  canAddChild: boolean
  actions: CardActions
}) {
  const { attributes, listeners, setNodeRef: dragRef, transform, isDragging } = useDraggable({ id: `wi-${w.id}`, data: { item: w } })
  const { setNodeRef: dropRef } = useDroppable({ id: `card-${w.id}`, data: { col, lane, done, before: w } })
  const f = w.fields
  const type = f['System.WorkItemType']
  const ico = typeIcon(type)
  const Icon = ico.icon
  const configured = (cardSettings?.cards?.[type] ?? []).map((x) => x.fieldIdentifier)
  const shownFields = configured.length ? configured : DEFAULT_CARD_FIELDS
  const has = (ref: string) => shownFields.includes(ref)
  const nameOf = (ref: string) => fieldDefs?.find((d) => d.referenceName === ref)?.name ?? ref.split('.').pop() ?? ref
  const tags = splitTags(f['System.Tags'])
  const effortRef = ['Microsoft.VSTS.Scheduling.Effort', 'Microsoft.VSTS.Scheduling.StoryPoints'].find((r) => has(r) && f[r] !== undefined && f[r] !== null)
  const who = asIdentity(f['System.AssignedTo'])
  const fill = fillFor(w, rules)
  const extra = shownFields.filter(
    (r) => !['System.Id', 'System.Title', 'System.AssignedTo', 'System.Tags', 'Microsoft.VSTS.Scheduling.Effort', 'Microsoft.VSTS.Scheduling.StoryPoints', 'System.WorkItemType'].includes(r) && fieldText(f[r])
  )
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState('')
  const [open, setOpen] = useState(false)
  const [adding, setAdding] = useState(false)
  const [newTask, setNewTask] = useState('')
  const doneCount = subtasks.filter((c) => c.done).length
  const showList = display.checklist && (subtasks.length > 0 || adding)

  const submitChild = async () => {
    const t = newTask.trim()
    if (!t) return setAdding(false)
    setNewTask('')
    await actions.onAddChild(w, t)
  }
  const style = {
    transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
    opacity: isDragging ? 0.5 : 1,
    backgroundColor: fill?.['background-color'],
    color: fill?.['title-color']
  }
  return (
    <div
      ref={(n) => {
        dragRef(n)
        dropRef(n)
      }}
      {...listeners}
      {...attributes}
      role="button"
      tabIndex={0}
      onClick={() => !editing && actions.onOpen(w.id)}
      onKeyDown={(e) => e.target === e.currentTarget && e.key === 'Enter' && actions.onOpen(w.id)}
      style={style}
      className={`relative flex cursor-pointer rounded-sm border border-border transition-colors hover:border-[#b9bfb8] active:cursor-grabbing ${fill ? '' : 'bg-surface'}`}
    >
      <ZoneStripe zone={zone} mine={mine} />
      <div className="min-w-0 flex-1 p-2">
        <div className="mb-1 flex items-center gap-1.5">
          <Icon className="size-3.5 shrink-0" style={{ color: ico.color }} />
          {display.id && has('System.Id') && <IdCell className="text-sm">#{w.id}</IdCell>}
          <span className="flex-1" />
          {isBlocked(f) && <StateLabel zone="fail">Bloqueado</StateLabel>}
          {done && col?.isSplit && <StateLabel zone="done">Concluído</StateLabel>}
          <CardMenu
            w={w}
            cols={cols}
            iterations={iterations}
            canAddChild={canAddChild}
            actions={actions}
            onEditTitle={() => {
              setTitle(String(f['System.Title'] ?? ''))
              setEditing(true)
            }}
            onAddTask={() => {
              setOpen(true)
              setAdding(true)
            }}
          />
        </div>
        {editing ? (
          <input
            autoFocus
            value={title}
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => setEditing(false)}
            onKeyDown={(e) => {
              e.stopPropagation()
              if (e.key === 'Escape') setEditing(false)
              if (e.key === 'Enter') {
                const t = title.trim()
                setEditing(false)
                if (t && t !== f['System.Title']) actions.onRename(w, t)
              }
            }}
            aria-label="Título do item"
            className="mb-2 h-7 w-full rounded-sm border border-focus bg-surface px-2 text-sm text-fg outline-none"
          />
        ) : (
          <div className="mb-2 line-clamp-3 leading-[18px]">{f['System.Title']}</div>
        )}
        {display.fields && extra.length > 0 && (
          <div className="mb-2 flex flex-col gap-0.5 text-[12px] text-muted">
            {extra.map((r) => (
              <div key={r} className="flex gap-1 truncate">
                <span className="shrink-0">{nameOf(r)}:</span>
                <span className="truncate text-fg">{fieldText(f[r])}</span>
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-1">
          {display.tags && has('System.Tags') && tags.slice(0, 3).map((t) => {
            const bg = tagColor(t, rules)
            return bg ? (
              <span key={t} className="rounded-sm px-1 text-[12px] leading-[18px] text-white" style={{ backgroundColor: bg }}>
                {t}
              </span>
            ) : (
              <Badge key={t}>{t}</Badge>
            )
          })}
          <span className="flex-1" />
          {display.checklist && subtasks.length > 0 && (
            <button
              type="button"
              title="Mostrar tarefas filhas"
              aria-expanded={open}
              onClick={(e) => {
                e.stopPropagation()
                setOpen((v) => !v)
              }}
              onPointerDown={(e) => e.stopPropagation()}
              className="narrow inline-flex items-center gap-0.5 rounded-sm border border-border px-1 text-[12px] font-semibold hover:bg-surface-2"
            >
              {open ? <AdoIcon name="ChevronDown" className="size-3" /> : <AdoIcon name="ChevronRight" className="size-3" />}
              {doneCount}/{subtasks.length}
            </button>
          )}
          {display.effort && effortRef && (
            <span className="narrow min-w-5 rounded-sm border border-border px-1 text-center text-[12px] leading-[16px] font-semibold" title={nameOf(effortRef)}>
              {f[effortRef]}
            </span>
          )}
          {display.assignee &&
            has('System.AssignedTo') &&
            (who ? (
              <Person identity={who} size={20} />
            ) : (
              <span className="inline-flex size-5 items-center justify-center rounded-full border border-dashed border-[#b9bfb8] text-[10px] text-muted" title="Não atribuído">
                —
              </span>
            ))}
        </div>
        {showList && (open || adding) && (
          <div className="mt-2 flex flex-col gap-1 border-t border-border pt-2" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
            {subtasks.map((c) => (
              <label key={c.item.id} className="flex items-center gap-2 text-[12px]">
                <input type="checkbox" checked={c.done} onChange={(e) => actions.onToggleChild(c.item, e.target.checked)} aria-label={`Concluir tarefa #${c.item.id}`} />
                <button type="button" className={`min-w-0 flex-1 truncate text-left hover:underline ${c.done ? 'text-muted line-through' : ''}`} onClick={() => actions.onOpen(c.item.id)}>
                  {c.item.fields['System.Title']}
                </button>
              </label>
            ))}
            {adding && (
              <input
                autoFocus
                value={newTask}
                onChange={(e) => setNewTask(e.target.value)}
                onBlur={() => !newTask.trim() && setAdding(false)}
                onKeyDown={(e) => {
                  e.stopPropagation()
                  if (e.key === 'Escape') setAdding(false)
                  if (e.key === 'Enter') void submitChild()
                }}
                placeholder="Título da tarefa"
                aria-label="Título da nova tarefa"
                className="h-7 w-full rounded-sm border border-border bg-surface px-2 text-[12px] text-fg outline-none focus:border-focus"
              />
            )}
          </div>
        )}
        {display.checklist && canAddChild && !adding && open && (
          <button
            type="button"
            className="mt-1 inline-flex items-center gap-1 text-[12px] text-muted hover:text-fg"
            onClick={(e) => {
              e.stopPropagation()
              setAdding(true)
            }}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <AdoIcon name="CalculatorAddition" className="size-3" /> Adicionar tarefa
          </button>
        )}
      </div>
    </div>
  )
}

export function CompactRow({ w, zone, mine, onOpen }: { w: WorkItem; zone: Zone; mine: boolean; onOpen: (id: number) => void }) {
  return (
    <button type="button" onClick={() => onOpen(w.id)} className="flex h-8 items-center gap-2 border-b border-border text-left text-muted hover:bg-surface-2">
      <ZoneStripe zone={zone} mine={mine} />
      <span className="narrow w-12 shrink-0 text-right text-muted">#{w.id}</span>
      <span className="truncate pr-2 text-[12px]">{w.fields['System.Title']}</span>
    </button>
  )
}
