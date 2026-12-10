import { useEffect, useRef, useState, type ReactNode } from 'react'
import { MoreHorizontal } from 'lucide-react'
import { IconButton } from '@/components/ui'

export function RowMenu({ title, items }: { title: string; items: { key: string; label: string; danger?: boolean; onSelect: () => void }[] }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])
  return (
    <div ref={ref} className="relative inline-flex">
      <IconButton title={title} aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((value) => !value)}>
        <MoreHorizontal className="size-3.5" />
      </IconButton>
      {open && (
        <div role="menu" className="absolute top-full right-0 z-20 mt-1 min-w-56 rounded-sm border border-border bg-surface py-1 shadow-[0_8px_24px_rgba(0,0,0,0.18)]">
          {items.map((item) => (
            <button
              key={item.key}
              role="menuitem"
              type="button"
              onClick={() => {
                setOpen(false)
                item.onSelect()
              }}
              className={`flex w-full items-center px-3 py-1.5 text-left text-sm whitespace-nowrap hover:bg-surface-2 ${item.danger ? 'text-fail-ink' : ''}`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function CheckLine({ checked, onChange, children }: { checked: boolean; onChange: (value: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      {children}
    </label>
  )
}
