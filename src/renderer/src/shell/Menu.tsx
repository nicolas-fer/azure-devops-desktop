import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { ExternalLink } from 'lucide-react'
import { cx } from '@/components/ui'

const MenuCtx = createContext<() => void>(() => {})

/**
 * Menu flutuante: fecha com clique fora e Esc. O conteúdo só é montado enquanto aberto
 * (quem precisa de consulta lazy pode usar hooks nos filhos).
 */
export function PopMenu({
  trigger,
  children,
  align = 'left',
  width = 240
}: {
  trigger: (s: { open: boolean; toggle: () => void }) => ReactNode
  children: (close: () => void) => ReactNode
  align?: 'left' | 'right'
  width?: number
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const close = () => setOpen(false)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={ref} className="relative">
      {trigger({ open, toggle: () => setOpen((o) => !o) })}
      {open && (
        <MenuCtx.Provider value={close}>
          <div
            role="menu"
            style={{ width }}
            className={cx(
              'absolute top-full z-50 mt-1 max-h-[80vh] overflow-auto rounded-sm border border-border bg-surface py-1 text-fg shadow-[0_8px_24px_rgba(0,0,0,0.18)]',
              align === 'right' ? 'right-0' : 'left-0'
            )}
          >
            {children(close)}
          </div>
        </MenuCtx.Provider>
      )}
    </div>
  )
}

/** Botão de ícone do cabeçalho que abre um menu. */
export function HeaderMenu({
  title,
  icon,
  children,
  width
}: {
  title: string
  icon: ReactNode
  children: (close: () => void) => ReactNode
  width?: number
}) {
  return (
    <PopMenu
      align="right"
      width={width}
      trigger={({ open, toggle }) => (
        <button
          title={title}
          aria-label={title}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={toggle}
          className={cx('rounded-sm p-1.5 hover:bg-shell-hover', open && 'bg-shell-hover')}
        >
          {icon}
        </button>
      )}
    >
      {children}
    </PopMenu>
  )
}

export function MenuItem({
  icon,
  children,
  hint,
  external,
  active,
  onSelect
}: {
  icon?: ReactNode
  children: ReactNode
  hint?: ReactNode
  /** Abre fora do app (navegador). */
  external?: boolean
  active?: boolean
  onSelect: () => void
}) {
  const close = useContext(MenuCtx)
  return (
    <button
      role="menuitem"
      onClick={() => {
        close()
        onSelect()
      }}
      className={cx(
        'flex h-8 w-full items-center gap-2 border-l-[3px] px-3 text-left text-sm hover:bg-surface-2',
        active ? 'border-shell-accent font-semibold' : 'border-transparent'
      )}
    >
      {icon && <span className="flex size-4 shrink-0 items-center justify-center text-muted">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {hint && <span className="narrow text-2xs text-muted">{hint}</span>}
      {external && <ExternalLink className="size-3 shrink-0 text-muted" />}
    </button>
  )
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <div className="colhead px-3 pt-2 pb-1">{children}</div>
}

export function MenuSeparator() {
  return <div role="separator" className="my-1 border-t border-border" />
}
