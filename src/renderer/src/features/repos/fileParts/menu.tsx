// Popover ancorado (portal, para não ser cortado por overflow) e menu "…" de ações.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { MoreHorizontal } from 'lucide-react'
import { cx } from '@/components/ui'

export function Popover({
  anchor,
  open,
  onClose,
  width,
  align = 'left',
  children
}: {
  anchor: RefObject<HTMLElement | null>
  open: boolean
  onClose: () => void
  width?: number
  align?: 'left' | 'right'
  children: ReactNode
}) {
  const [pos, setPos] = useState<{ top: number; left: number; maxH: number; w: number } | null>(null)
  const ref = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (!open) return
    const r = anchor.current?.getBoundingClientRect()
    if (!r) return
    const w = width ?? Math.max(r.width, 240)
    const left = align === 'right' ? r.right - w : r.left
    setPos({
      top: r.bottom + 4,
      left: Math.max(8, Math.min(left, window.innerWidth - w - 8)),
      maxH: Math.max(160, window.innerHeight - r.bottom - 16),
      w
    })
  }, [open, anchor, width, align])

  useEffect(() => {
    if (!open) return
    const down = (e: MouseEvent) => {
      const t = e.target as Node
      if (ref.current?.contains(t) || anchor.current?.contains(t)) return
      onClose()
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', key, true)
    window.addEventListener('resize', onClose)
    return () => {
      document.removeEventListener('mousedown', down)
      document.removeEventListener('keydown', key, true)
      window.removeEventListener('resize', onClose)
    }
  }, [open, anchor, onClose])

  if (!open || !pos) return null
  return createPortal(
    <div
      ref={ref}
      style={{ position: 'fixed', top: pos.top, left: pos.left, width: pos.w, maxHeight: pos.maxH }}
      className="z-[70] flex flex-col overflow-hidden rounded-sm border border-border bg-surface shadow-lg"
    >
      {children}
    </div>,
    document.body
  )
}

export interface MenuEntry {
  key: string
  label: string
  icon?: ReactNode
  onSelect: () => void
  danger?: boolean
  /** Linha separadora antes do item. */
  sep?: boolean
}

export function MenuList({ entries, onDone }: { entries: MenuEntry[]; onDone: () => void }) {
  return (
    <div className="scroll flex flex-col overflow-auto py-1">
      {entries.map((e) => (
        <div key={e.key}>
          {e.sep && <div className="my-1 border-t border-border" />}
          <button
            type="button"
            className={cx(
              'flex h-8 w-full items-center gap-2 px-3 text-left text-[13px] hover:bg-surface-2',
              e.danger && 'text-fail-ink'
            )}
            onClick={() => {
              onDone()
              e.onSelect()
            }}
          >
            <span className="flex size-4 shrink-0 items-center justify-center text-muted">{e.icon}</span>
            {e.label}
          </button>
        </div>
      ))}
    </div>
  )
}

/** Botão "…" que abre uma lista de ações. */
export function DotsMenu({ entries, title = 'Mais ações', className }: { entries: MenuEntry[]; title?: string; className?: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLButtonElement>(null)
  return (
    <>
      <button
        ref={ref}
        type="button"
        title={title}
        aria-label={title}
        className={cx('inline-flex size-6 shrink-0 items-center justify-center rounded-sm text-muted hover:bg-border hover:text-fg', open && 'bg-border text-fg', className)}
        onClick={(e) => {
          e.stopPropagation()
          setOpen((o) => !o)
        }}
      >
        <MoreHorizontal className="size-4" />
      </button>
      <Popover anchor={ref} open={open} onClose={() => setOpen(false)} width={220} align="right">
        <MenuList entries={entries} onDone={() => setOpen(false)} />
      </Popover>
    </>
  )
}
