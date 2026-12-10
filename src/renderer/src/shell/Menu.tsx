import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { AdoIcon } from '@/components/AdoIcon'
import { cx } from '@/components/ui'

const MenuCtx = createContext<() => void>(() => {})

/**
 * Menu flutuante (o menu contextual do portal): fecha com clique fora e Esc. O conteúdo só é
 * montado enquanto aberto (quem precisa de consulta lazy pode usar hooks nos filhos).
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
              'absolute top-full z-50 mt-1 max-h-[80vh] overflow-auto rounded-md bg-surface p-1 text-fg shadow-callout',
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

/** Item de ícone do cabeçalho (coluna de 48px) que abre um menu. */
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
          className={cx(
            'flex h-12 w-12 items-center justify-center transition-[background-color] duration-75 hover:bg-fill hover:text-fg',
            open ? 'bg-fill-hover text-fg' : 'text-muted'
          )}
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
      className={cx('flex h-8 w-full items-center gap-2 rounded-sm px-2 text-left text-sm', active ? 'bg-row-selected font-semibold' : 'hover:bg-fill')}
    >
      {icon && <span className="flex size-4 shrink-0 items-center justify-center text-muted">{icon}</span>}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {hint && <span className="text-[12px] text-muted">{hint}</span>}
      {external && <AdoIcon name="NavigateExternalInline" size={12} className="text-muted" />}
    </button>
  )
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <div className="px-2 pt-2 pb-1 text-[12px] font-semibold text-muted">{children}</div>
}

export function MenuSeparator() {
  return <div role="separator" className="mx-1 my-1 h-px bg-fill-active" />
}
