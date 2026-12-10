// Menu "…" de linha: dropdown acessível (fecha ao clicar fora ou com Esc; setas movem o foco).
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { MoreHorizontal } from 'lucide-react'
import { cx } from '@/components/ui'

export interface RowMenuItem {
  key: string
  label: string
  icon?: ReactNode
  danger?: boolean
  /** Separador visual antes deste item. */
  separated?: boolean
  onSelect: () => void
}

export function RowMenu({ label, items, className }: { label: string; items: RowMenuItem[]; className?: string }) {
  const [open, setOpen] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  const btn = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        btn.current?.focus()
      }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const onMenuKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const els = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
    const i = els.indexOf(document.activeElement as HTMLButtonElement)
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const n = e.key === 'ArrowDown' ? (i + 1) % els.length : (i - 1 + els.length) % els.length
      els[n]?.focus()
    }
  }

  return (
    <div ref={wrap} className={cx('relative inline-flex', className)} onClick={(e) => e.stopPropagation()}>
      <button
        ref={btn}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex size-7 items-center justify-center rounded-sm text-muted hover:bg-surface-2 hover:text-fg"
      >
        <MoreHorizontal className="size-4" />
      </button>
      {open && (
        <div
          role="menu"
          aria-label={label}
          onKeyDown={onMenuKey}
          className="absolute top-full right-0 z-20 mt-1 min-w-52 rounded-sm border border-border bg-surface py-1 text-left text-sm shadow-lg"
        >
          {items.map((it) => (
            <div key={it.key}>
              {it.separated && <div role="separator" className="my-1 border-t border-border" />}
              <button
                role="menuitem"
                type="button"
                onClick={() => {
                  setOpen(false)
                  it.onSelect()
                }}
                className={cx(
                  'flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-surface-2 focus:bg-surface-2 focus:outline-none',
                  it.danger ? 'text-zone-fail' : 'text-fg'
                )}
              >
                {it.icon && <span className="inline-flex size-3.5 items-center justify-center">{it.icon}</span>}
                {it.label}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
