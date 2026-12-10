// Menu suspenso simples (botão "…" ou botão com texto) posicionado em fixed para não ser cortado por tabelas.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { MoreHorizontal } from 'lucide-react'
import { IconButton, Button, cx } from '@/components/ui'

export interface MenuItem {
  label: string
  icon?: ReactNode
  danger?: boolean
  disabled?: boolean
  onClick: () => void
  /** Linha separadora antes do item. */
  separator?: boolean
}

export function KebabMenu({ items, title = 'Mais ações', label, icon, variant = 'default' }: { items: MenuItem[]; title?: string; label?: string; icon?: ReactNode; variant?: 'default' | 'primary' }) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null)
  const ref = useRef<HTMLDivElement | null>(null)
  const open = pos !== null

  useEffect(() => {
    if (!open) return
    const down = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setPos(null)
    }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setPos(null)
    const close = () => setPos(null)
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', key)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', close, true)
    return () => {
      document.removeEventListener('mousedown', down)
      document.removeEventListener('keydown', key)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', close, true)
    }
  }, [open])

  const toggle = (el: HTMLElement) => {
    if (open) return setPos(null)
    const r = el.getBoundingClientRect()
    setPos({ top: r.bottom + 4, right: Math.max(8, window.innerWidth - r.right) })
  }

  return (
    <div ref={ref} className="relative inline-flex" onClick={(e) => e.stopPropagation()}>
      {label ? (
        <Button variant={variant} icon={icon} aria-haspopup="menu" aria-expanded={open} onClick={(e) => toggle(e.currentTarget)}>
          {label}
        </Button>
      ) : (
        <IconButton title={title} aria-haspopup="menu" aria-expanded={open} onClick={(e) => toggle(e.currentTarget)}>
          <MoreHorizontal className="size-4" />
        </IconButton>
      )}
      {pos && (
        <div
          role="menu"
          style={{ top: pos.top, right: pos.right }}
          className="fixed z-[60] min-w-48 rounded-sm border border-border bg-surface py-1 shadow-[0_8px_24px_rgba(0,0,0,0.18)]"
        >
          {items.map((it) => (
            <div key={it.label}>
              {it.separator && <div className="my-1 border-t border-border" />}
              <button
                type="button"
                role="menuitem"
                disabled={it.disabled}
                className={cx(
                  'flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50',
                  it.danger && 'text-fail-ink'
                )}
                onClick={() => {
                  setPos(null)
                  it.onClick()
                }}
              >
                {it.icon}
                {it.label}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
