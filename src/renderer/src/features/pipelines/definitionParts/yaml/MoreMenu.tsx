// Menu "…" com ações da tela de YAML (fecha ao clicar fora ou com Esc).
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AdoIcon } from '@/components/AdoIcon'
import { IconButton } from '@/components/ui'

export interface MenuItem {
  key: string
  label: string
  icon?: ReactNode
  disabled?: boolean
  onSelect: () => void
}

export function MoreMenu({ items, title = 'Mais ações' }: { items: MenuItem[]; title?: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={ref} className="relative">
      <IconButton title={title} onClick={() => setOpen((o) => !o)}>
        <AdoIcon name="More" className="size-4" />
      </IconButton>
      {open && (
        <div role="menu" className="absolute right-0 z-40 mt-1 min-w-[220px] rounded-md bg-surface py-1 shadow-callout">
          {items.map((it) => (
            <button
              key={it.key}
              type="button"
              role="menuitem"
              disabled={it.disabled}
              onClick={() => {
                setOpen(false)
                it.onSelect()
              }}
              className="flex w-full items-center gap-2 h-8 px-3 text-left text-sm text-fg hover:bg-fill disabled:cursor-not-allowed disabled:text-disabled"
            >
              {it.icon}
              {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
