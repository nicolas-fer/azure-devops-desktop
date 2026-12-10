// Menu flutuante (botão de comandos, "…" da linha e botão direito).
import { useLayoutEffect, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { ChevronDown } from 'lucide-react'
import { Button, cx } from '@/components/ui'

export interface MenuItem {
  key: string
  label?: string
  icon?: ReactNode
  onClick?: () => void
  danger?: boolean
  disabled?: boolean
  separator?: boolean
}

export function FloatingMenu({ x, y, items, onClose, ignoreRef }: { x: number; y: number; items: MenuItem[]; onClose: () => void; ignoreRef?: RefObject<HTMLElement | null> }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ left: x, top: y })

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const r = el.getBoundingClientRect()
    setPos({
      left: Math.max(4, Math.min(x, window.innerWidth - r.width - 4)),
      top: Math.max(4, Math.min(y, window.innerHeight - r.height - 4))
    })
  }, [x, y, items.length])

  useEffect(() => {
    const down = (e: MouseEvent) => {
      const t = e.target as Node
      if (ref.current?.contains(t) || ignoreRef?.current?.contains(t)) return
      onClose()
    }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('mousedown', down, true)
    document.addEventListener('keydown', key)
    window.addEventListener('blur', onClose)
    window.addEventListener('resize', onClose)
    return () => {
      document.removeEventListener('mousedown', down, true)
      document.removeEventListener('keydown', key)
      window.removeEventListener('blur', onClose)
      window.removeEventListener('resize', onClose)
    }
  }, [onClose, ignoreRef])

  return (
    <div
      ref={ref}
      role="menu"
      style={{ left: pos.left, top: pos.top }}
      className="fixed z-[60] min-w-[220px] rounded-sm border border-border bg-surface py-1 shadow-[0_8px_24px_rgba(0,0,0,0.18)]"
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((it) =>
        it.separator ? (
          <div key={it.key} className="my-1 h-px bg-border" />
        ) : (
          <button
            key={it.key}
            type="button"
            role="menuitem"
            disabled={it.disabled}
            onClick={() => {
              onClose()
              it.onClick?.()
            }}
            className={cx(
              'flex h-8 w-full items-center gap-2 px-3 text-left text-sm hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50',
              it.danger && 'text-fail-ink'
            )}
          >
            <span className="flex size-4 shrink-0 items-center justify-center">{it.icon}</span>
            <span className="truncate">{it.label}</span>
          </button>
        )
      )}
    </div>
  )
}

/** Botão da barra de comandos que abre um menu logo abaixo. */
export function MenuButton({
  label,
  icon,
  items,
  variant = 'default',
  disabled
}: {
  label: string
  icon?: ReactNode
  items: MenuItem[]
  variant?: 'default' | 'primary' | 'ghost'
  disabled?: boolean
}) {
  const wrap = useRef<HTMLSpanElement>(null)
  const [pt, setPt] = useState<{ x: number; y: number } | null>(null)
  return (
    <span ref={wrap} className="inline-flex">
      <Button
        variant={variant}
        icon={icon}
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={!!pt}
        onClick={(e) => {
          if (pt) return setPt(null)
          const r = e.currentTarget.getBoundingClientRect()
          setPt({ x: r.left, y: r.bottom + 2 })
        }}
      >
        {label}
        <ChevronDown className="size-3.5" />
      </Button>
      {pt && <FloatingMenu x={pt.x} y={pt.y} items={items} ignoreRef={wrap} onClose={() => setPt(null)} />}
    </span>
  )
}
