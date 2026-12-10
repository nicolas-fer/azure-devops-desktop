// Menu suspenso simples (clique fora e Esc fecham).
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { cx } from '@/components/ui'

export function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const down = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close()
    }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close()
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('mousedown', down)
      document.removeEventListener('keydown', key)
    }
  }, [open, close])
  return ref
}

export interface MenuItem {
  key: string
  label: ReactNode
  icon?: ReactNode
  onClick: () => void
  danger?: boolean
  disabled?: boolean
  separatorBefore?: boolean
}

export function DropMenu({
  trigger,
  items,
  align = 'right',
  title
}: {
  trigger: ReactNode
  items: MenuItem[]
  align?: 'left' | 'right'
  title: string
}) {
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, () => setOpen(false))
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        title={title}
        aria-label={title}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-6 items-center gap-1 rounded-sm border border-transparent px-2 text-[12px] font-medium text-fg hover:bg-surface-2"
      >
        {trigger}
      </button>
      {open && (
        <div role="menu" className={cx('absolute z-40 mt-1 min-w-52 rounded-sm border border-border bg-surface py-1 shadow-[0_8px_24px_rgba(0,0,0,0.18)]', align === 'right' ? 'right-0' : 'left-0')}>
          {items.map((it) => (
            <div key={it.key}>
              {it.separatorBefore && <div className="my-1 border-t border-border" />}
              <button
                type="button"
                role="menuitem"
                disabled={it.disabled}
                onClick={() => {
                  setOpen(false)
                  it.onClick()
                }}
                className={cx('flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-surface-2 disabled:opacity-50', it.danger && 'text-fail-ink')}
              >
                <span className="w-4 shrink-0">{it.icon}</span>
                {it.label}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** Botão dividido: ação principal + seta com ações extras. */
export function SplitButton({
  label,
  icon,
  onMain,
  items,
  disabled,
  loading
}: {
  label: string
  icon?: ReactNode
  onMain: () => void
  items: MenuItem[]
  disabled?: boolean
  loading?: boolean
}) {
  const [open, setOpen] = useState(false)
  const ref = useDismiss(open, () => setOpen(false))
  const base = 'inline-flex h-6 items-center gap-1.5 border border-accent bg-accent text-[12px] font-medium text-accent-fg hover:bg-shell-active disabled:cursor-not-allowed disabled:opacity-50'
  return (
    <div ref={ref} className="relative inline-flex">
      <button type="button" disabled={disabled || loading} onClick={onMain} className={cx(base, 'rounded-l-sm px-2')}>
        {icon}
        {loading ? 'Salvando…' : label}
      </button>
      <button type="button" aria-label="Mais opções de salvar" aria-haspopup="menu" aria-expanded={open} disabled={disabled || loading} onClick={() => setOpen((o) => !o)} className={cx(base, 'rounded-r-sm border-l-white/30 px-1')}>
        <ChevronDown className="size-3.5" />
      </button>
      {open && (
        <div role="menu" className="absolute top-full right-0 z-40 mt-1 min-w-44 rounded-sm border border-border bg-surface py-1 text-fg shadow-[0_8px_24px_rgba(0,0,0,0.18)]">
          {items.map((it) => (
            <button
              key={it.key}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                it.onClick()
              }}
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-surface-2"
            >
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
