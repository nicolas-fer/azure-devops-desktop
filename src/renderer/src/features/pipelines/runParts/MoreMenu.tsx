// Menu "…" do cabeçalho da execução.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui'
import { AdoIcon } from '@/components/AdoIcon'

export interface MenuItem {
  key: string
  label: string
  icon?: ReactNode
  danger?: boolean
  disabled?: boolean
  separatorBefore?: boolean
  onSelect: () => void
}

export function MoreMenu({ items }: { items: MenuItem[] }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  return (
    <div ref={ref} className="relative">
      <Button aria-label="Mais ações" title="Mais ações" aria-haspopup="menu" aria-expanded={open} icon={<AdoIcon name="More" size={16} />} onClick={() => setOpen((o) => !o)} />
      {open && (
        <div role="menu" className="absolute right-0 z-30 mt-1 min-w-56 rounded-md bg-surface py-1 shadow-callout">
          {items.map((it) => (
            <div key={it.key}>
              {it.separatorBefore && <div className="my-1 border-t border-border" />}
              <button
                type="button"
                role="menuitem"
                disabled={it.disabled}
                onClick={() => {
                  setOpen(false)
                  it.onSelect()
                }}
                className={`flex w-full items-center gap-2 h-8 px-3 text-left text-sm hover:bg-fill disabled:cursor-not-allowed disabled:text-disabled ${it.danger ? 'text-fail-ink' : ''}`}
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
