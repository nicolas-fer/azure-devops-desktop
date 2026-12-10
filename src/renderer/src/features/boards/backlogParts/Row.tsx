// Linha do backlog e linhas auxiliares (grupo "Itens sem pai" e linha de previsão).
import type { MouseEvent as ReactMouseEvent } from 'react'
import { useDraggable, useDroppable } from '@dnd-kit/core'
import { ChevronDown, ChevronRight, GripVertical, MoreHorizontal } from 'lucide-react'
import { IconButton, IdCell, Person, Select, StateLabel, ZoneStripe, cx, formatDate, type Zone } from '@/components/ui'
import { asIdentity, isBlocked, typeIcon, type TeamIteration } from '../lib'
import { assignedLabel, colDef, tagsOf, type BNode } from './model'

export const rowTemplate = (cols: string[]) => `4px 52px ${cols.map((k) => colDef(k)?.width ?? '120px').join(' ')} 36px`

export type DropHint = { id: number; mode: 'before' | 'into' } | null

export function HeaderRow({ cols, allSelected, onToggleAll }: { cols: string[]; allSelected: boolean; onToggleAll: () => void }) {
  return (
    <div style={{ gridTemplateColumns: rowTemplate(cols) }} className="sticky top-0 z-[1] grid h-8 items-center border-b-2 border-rule-strong bg-surface colhead">
      <span />
      <span className="flex justify-end pr-2">
        <input type="checkbox" aria-label="Selecionar todos" checked={allSelected} onChange={onToggleAll} />
      </span>
      {cols.map((k) => {
        const c = colDef(k)!
        return (
          <span key={k} className={cx('truncate px-3', c.align === 'right' && 'text-right')}>
            {c.label}
          </span>
        )
      })}
      <span />
    </div>
  )
}

export function GroupRow({ label, count, open, cols, onToggle }: { label: string; count: number; open: boolean; cols: string[]; onToggle: () => void }) {
  return (
    <div style={{ gridTemplateColumns: rowTemplate(cols) }} className="grid h-8 items-center border-b border-border bg-surface-2">
      <span />
      <span />
      <button type="button" onClick={onToggle} className="col-span-full flex items-center gap-1.5 px-3 text-left font-semibold" style={{ gridColumn: '3 / -1' }}>
        {open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
        {label}
        <span className="narrow text-[12px] text-muted">{count}</span>
      </button>
    </div>
  )
}

export function ForecastRow({ label, dates, pts, velocity, cols }: { label: string; dates: string; pts: number; velocity: number; cols: string[] }) {
  return (
    <div style={{ gridTemplateColumns: rowTemplate(cols) }} className="grid h-7 items-center border-y border-dashed border-rule-strong bg-surface-2">
      <span />
      <span />
      <span className="flex items-center gap-3 px-3 text-[12px] font-semibold" style={{ gridColumn: '3 / -1' }}>
        <span className="narrow tracking-[0.04em] uppercase">Previsão · {label}</span>
        {dates && <span className="font-normal text-muted">{dates}</span>}
        <span className="narrow font-normal text-muted">
          {pts} / {velocity} pts
        </span>
      </span>
    </div>
  )
}

export interface RowProps {
  node: BNode
  zone: Zone
  mine: boolean
  cols: string[]
  selected: boolean
  canDrag: boolean
  hint: DropHint
  iterations: TeamIteration[]
  onToggle: () => void
  onOpen: (id: number) => void
  onSelect: (e: ReactMouseEvent) => void
  onCheck: () => void
  onMenu: (x: number, y: number) => void
  onMoveIteration: (path: string) => void
}

export function BacklogRow({ node, zone, mine, cols, selected, canDrag, hint, iterations, onToggle, onOpen, onSelect, onCheck, onMenu, onMoveIteration }: RowProps) {
  const w = node.item
  const f = w.fields
  const { attributes, listeners, setNodeRef: setDragRef, transform, isDragging } = useDraggable({ id: `bl-${w.id}`, data: { item: w, node }, disabled: !canDrag })
  const { setNodeRef: setDropRef } = useDroppable({ id: `bl-drop-${w.id}`, data: { kind: 'row', node } })
  const setRef = (el: HTMLDivElement | null) => {
    setDragRef(el)
    setDropRef(el)
  }
  const ico = typeIcon(f['System.WorkItemType'])
  const Icon = ico.icon
  const who = asIdentity(f['System.AssignedTo'])
  const sp = f['Microsoft.VSTS.Scheduling.StoryPoints'] ?? f['Microsoft.VSTS.Scheduling.Effort']
  const iterPath = String(f['System.IterationPath'] ?? '')
  const iterName = iterPath.split('\\').pop() ?? ''
  const mark = hint && hint.id === w.id ? hint.mode : null
  const muted = node.role === 'parent'

  const cell = (k: string) => {
    switch (k) {
      case 'order':
        return <span className="narrow px-3 text-right text-muted">{node.order ?? ''}</span>
      case 'id':
        return <IdCell className="px-3 text-right text-[13px]">#{w.id}</IdCell>
      case 'type':
        return <span className="truncate px-3 text-[12px] text-muted">{f['System.WorkItemType']}</span>
      case 'title':
        return (
          <div className="flex min-w-0 items-center gap-1.5 px-3" style={{ paddingLeft: 12 + node.depth * 20 }}>
            {node.kids > 0 ? (
              <button type="button" aria-label={node.open ? 'Recolher' : 'Expandir'} onClick={(e) => (e.stopPropagation(), onToggle())} className="text-muted hover:text-fg">
                {node.open ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
              </button>
            ) : (
              <span className="w-3.5 shrink-0" />
            )}
            <Icon className="size-3.5 shrink-0" style={{ color: ico.color }} />
            <button type="button" onClick={(e) => (e.stopPropagation(), onOpen(w.id))} className={cx('truncate text-left hover:underline', muted && 'font-semibold')}>
              {f['System.Title']}
            </button>
            {isBlocked(f) && <StateLabel zone="fail">Bloqueado</StateLabel>}
          </div>
        )
      case 'state':
        return (
          <div className="px-3">
            <StateLabel zone={zone}>{f['System.State']}</StateLabel>
          </div>
        )
      case 'points':
        return <span className="narrow px-3 text-right font-semibold">{sp ?? ''}</span>
      case 'valueArea':
        return <span className="truncate px-3 text-[12px] text-muted">{f['Microsoft.VSTS.Common.ValueArea'] ?? ''}</span>
      case 'iteration':
        return (
          <div className="px-3">
            <Select
              value={iterPath}
              onChange={(e) => e.target.value !== iterPath && onMoveIteration(e.target.value)}
              onClick={(e) => e.stopPropagation()}
              className="h-6 w-full text-[12px]"
              aria-label={`Mover #${w.id} para iteração`}
              title={iterName}
            >
              {iterations.length === 0 && <option value={iterPath}>{iterName}</option>}
              {iterations.length > 0 && !iterations.some((i) => i.path === iterPath) && <option value={iterPath}>{iterName}</option>}
              {iterations.map((i) => (
                <option key={i.id} value={i.path}>
                  {i.name}
                </option>
              ))}
            </Select>
          </div>
        )
      case 'tags':
        return (
          <span className="truncate px-3 text-[12px] text-muted" title={tagsOf(w).join('; ')}>
            {tagsOf(w).join('; ')}
          </span>
        )
      case 'assigned':
        return <div className="flex min-w-0 items-center px-3">{who ? <Person identity={who} /> : <span className="truncate text-muted">{assignedLabel(w)}</span>}</div>
      case 'area':
        return <span className="truncate px-3 text-[12px] text-muted">{String(f['System.AreaPath'] ?? '').split('\\').pop()}</span>
      case 'priority':
        return <span className="narrow px-3 text-right">{f['Microsoft.VSTS.Common.Priority'] ?? ''}</span>
      case 'changed':
        return <span className="px-3 text-[12px] text-muted">{formatDate(f['System.ChangedDate'], 'dd/MM/yyyy')}</span>
      case 'created':
        return <span className="px-3 text-[12px] text-muted">{formatDate(f['System.CreatedDate'], 'dd/MM/yyyy')}</span>
      default:
        return <span />
    }
  }

  return (
    <div
      ref={setRef}
      data-row-id={w.id}
      style={{ gridTemplateColumns: rowTemplate(cols), transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined, opacity: isDragging ? 0.5 : 1 }}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest('button,select,input,a')) return
        onSelect(e)
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        onMenu(e.clientX, e.clientY)
      }}
      className={cx(
        'grid h-8 items-center border-b border-border transition-colors duration-100 hover:bg-surface-2',
        selected && 'bg-surface-2 shadow-[inset_0_0_0_1px_var(--color-focus)]',
        mark === 'into' && 'bg-surface-2 shadow-[inset_0_0_0_2px_var(--color-focus)]',
        mark === 'before' && 'shadow-[inset_0_2px_0_var(--color-focus)]',
        muted && 'bg-surface-2/50'
      )}
    >
      <span className="flex h-8 self-stretch">
        <ZoneStripe zone={zone} mine={mine} />
      </span>
      <span className="flex items-center justify-end gap-1 pr-2">
        <button
          type="button"
          {...(canDrag ? listeners : {})}
          {...(canDrag ? attributes : {})}
          disabled={!canDrag}
          title={canDrag ? 'Arraste para reordenar, mudar o pai ou mover para um sprint' : undefined}
          aria-label="Arrastar"
          className={cx('text-muted', canDrag ? 'cursor-grab hover:text-fg active:cursor-grabbing' : 'invisible')}
        >
          <GripVertical className="size-3.5" />
        </button>
        <input type="checkbox" aria-label={`Selecionar #${w.id}`} checked={selected} onChange={onCheck} />
      </span>
      {cols.map((k) => (
        <div key={k} className="min-w-0">
          {cell(k)}
        </div>
      ))}
      <IconButton
        title="Mais ações"
        className="size-6"
        onClick={(e) => {
          e.stopPropagation()
          const r = e.currentTarget.getBoundingClientRect()
          onMenu(r.left, r.bottom)
        }}
      >
        <MoreHorizontal className="size-4" />
      </IconButton>
    </div>
  )
}

