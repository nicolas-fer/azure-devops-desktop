// Menu suspenso e botão dividido usados no cabeçalho da pull request.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { Button, cx } from '@/components/ui'

export interface MenuItem {
  key: string
  label: ReactNode
  onSelect: () => void
  danger?: boolean
  disabled?: boolean
  title?: string
  /** Linha separadora antes do item. */
  separator?: boolean
}

function useOutsideClose(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) close()
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, close])
  return ref
}

function MenuList({ items, onPick }: { items: MenuItem[]; onPick: () => void }) {
  return (
    <div role="menu" className="absolute top-full right-0 z-20 mt-1 min-w-56 rounded-sm border border-border bg-surface py-1 shadow-[0_8px_24px_rgba(0,0,0,0.18)]">
      {items.map((it) => (
        <div key={it.key}>
          {it.separator && <div className="my-1 border-t border-border" />}
          <button
            role="menuitem"
            type="button"
            disabled={it.disabled}
            title={it.title}
            onClick={() => {
              onPick()
              it.onSelect()
            }}
            className={cx(
              'flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm whitespace-nowrap hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50',
              it.danger && 'text-fail-ink'
            )}
          >
            {it.label}
          </button>
        </div>
      ))}
    </div>
  )
}

/** Botão que abre um menu suspenso de ações (fecha ao clicar fora). */
export function MenuDropdown({
  label,
  icon,
  loading,
  disabled,
  title,
  ariaLabel,
  className,
  items
}: {
  label?: string
  icon?: ReactNode
  loading?: boolean
  disabled?: boolean
  title?: string
  ariaLabel?: string
  className?: string
  items: MenuItem[]
}) {
  const [open, setOpen] = useState(false)
  const ref = useOutsideClose(open, () => setOpen(false))
  return (
    <div ref={ref} className="relative">
      <Button icon={icon} loading={loading} disabled={disabled} title={title} aria-label={ariaLabel} aria-expanded={open} className={className} onClick={() => setOpen((o) => !o)}>
        {label}
      </Button>
      {open && <MenuList items={items} onPick={() => setOpen(false)} />}
    </div>
  )
}

/** Botão dividido: ação principal à esquerda e seta com as demais opções à direita. */
export function SplitButton({
  label,
  icon,
  variant,
  loading,
  disabled,
  title,
  onClick,
  items,
  menuTitle
}: {
  label: string
  icon?: ReactNode
  variant?: 'primary' | 'default' | 'ghost' | 'danger' | 'success'
  loading?: boolean
  disabled?: boolean
  title?: string
  onClick: () => void
  items: MenuItem[]
  menuTitle?: string
}) {
  const [open, setOpen] = useState(false)
  const ref = useOutsideClose(open, () => setOpen(false))
  return (
    <div ref={ref} className="relative inline-flex">
      <Button variant={variant} icon={icon} loading={loading} disabled={disabled} title={title} className="rounded-r-none" onClick={onClick}>
        {label}
      </Button>
      <Button
        variant={variant}
        aria-label={menuTitle ?? `Mais opções de ${label}`}
        title={menuTitle ?? `Mais opções de ${label}`}
        aria-expanded={open}
        disabled={loading}
        className="-ml-px rounded-l-none border-l border-l-white/30 px-1.5"
        onClick={() => setOpen((o) => !o)}
      >
        <ChevronDown className="size-3.5" />
      </Button>
      {open && <MenuList items={items} onPick={() => setOpen(false)} />}
    </div>
  )
}
