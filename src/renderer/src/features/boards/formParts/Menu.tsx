// Menu suspenso simples (clique fora e Esc fecham).
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AdoIcon } from '@/components/AdoIcon'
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
        className="inline-flex h-7 items-center gap-1 rounded-sm bg-transparent px-2 text-sm font-semibold text-fg hover:bg-fill"
      >
        {trigger}
      </button>
      {open && (
        <div role="menu" className={cx('absolute z-40 mt-1 min-w-52 rounded-md bg-surface py-1 shadow-callout', align === 'right' ? 'right-0' : 'left-0')}>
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
                className={cx('flex h-8 w-full items-center gap-2 px-3 text-left text-sm hover:bg-fill disabled:text-disabled', it.danger && 'text-fail-ink')}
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
  const base = 'inline-flex h-7 items-center gap-1.5 bg-accent text-sm font-semibold text-accent-fg hover:bg-accent-hover disabled:cursor-not-allowed disabled:text-disabled'
  return (
    <div ref={ref} className="relative inline-flex">
      <button type="button" disabled={disabled || loading} onClick={onMain} className={cx(base, 'rounded-l-sm px-2')}>
        {icon}
        {loading ? 'Salvando…' : label}
      </button>
      <button type="button" aria-label="Mais opções de salvar" aria-haspopup="menu" aria-expanded={open} disabled={disabled || loading} onClick={() => setOpen((o) => !o)} className={cx(base, 'rounded-r-sm border-l-white/30 px-1')}>
        <AdoIcon name="ChevronDown" className="size-3.5" />
      </button>
      {open && (
        <div role="menu" className="absolute top-full right-0 z-40 mt-1 min-w-44 rounded-md bg-surface py-1 text-fg shadow-callout">
          {items.map((it) => (
            <button
              key={it.key}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                it.onClick()
              }}
              className="flex h-8 w-full items-center gap-2 px-3 text-left text-sm hover:bg-fill"
            >
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}