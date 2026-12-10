// Menu "…" suspenso. Posição fixa para não ser cortado por tabelas com rolagem.
import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react'
import { MoreHorizontal } from 'lucide-react'
import { cx } from '@/components/ui'

export interface MenuItem {
  key: string
  label: string
  icon?: ReactNode
  onClick: () => void
  danger?: boolean
  disabled?: boolean
  /** Linha divisória antes do item. */
  divider?: boolean
}

export function Menu({
  items,
  title = 'Mais ações',
  label,
  icon,
  className,
  align = 'right'
}: {
  items: MenuItem[]
  title?: string
  /** Texto do botão; sem ele o botão é só o ícone "…". */
  label?: ReactNode
  icon?: ReactNode
  className?: string
  align?: 'left' | 'right'
}) {
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const btn = useRef<HTMLButtonElement | null>(null)
  const panel = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!pos) return
    const close = (e: Event) => {
      if (e instanceof MouseEvent && (panel.current?.contains(e.target as Node) || btn.current?.contains(e.target as Node))) return
      setPos(null)
    }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setPos(null)
    document.addEventListener('mousedown', close)
    window.addEventListener('keydown', key)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', close, true)
    return () => {
      document.removeEventListener('mousedown', close)
      window.removeEventListener('keydown', key)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', close, true)
    }
  }, [pos])

  const toggle = (e: ReactMouseEvent) => {
    e.stopPropagation()
    if (pos) return setPos(null)
    const r = btn.current?.getBoundingClientRect()
    if (!r) return
    const w = 232
    const left = align === 'right' ? Math.max(8, r.right - w) : Math.min(r.left, window.innerWidth - w - 8)
    setPos({ top: r.bottom + 2, left })
  }

  return (
    <>
      <button
        ref={btn}
        type="button"
        title={title}
        aria-label={title}
        aria-haspopup="menu"
        aria-expanded={!!pos}
        onClick={toggle}
        className={cx(
          label
            ? 'inline-flex h-7 items-center gap-1.5 rounded-sm border border-border bg-surface px-3 text-sm font-medium whitespace-nowrap hover:bg-surface-2'
            : 'inline-flex size-7 items-center justify-center rounded-sm text-muted hover:bg-surface-2 hover:text-fg',
          className
        )}
      >
        {icon ?? (label ? null : <MoreHorizontal className="size-4" />)}
        {label}
      </button>
      {pos && (
        <div
          ref={panel}
          role="menu"
          style={{ position: 'fixed', top: pos.top, left: pos.left, width: 232 }}
          className="z-[60] rounded-sm border border-border bg-surface py-1 text-sm shadow-lg"
          onClick={(e) => e.stopPropagation()}
        >
          {items.map((it) => (
            <div key={it.key}>
              {it.divider && <div className="my-1 border-t border-border" />}
              <button
                type="button"
                role="menuitem"
                disabled={it.disabled}
                onClick={() => {
                  setPos(null)
                  it.onClick()
                }}
                className={cx(
                  'flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50',
                  it.danger && 'text-fail-ink'
                )}
              >
                {it.icon}
                <span className="truncate">{it.label}</span>
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  )
}
