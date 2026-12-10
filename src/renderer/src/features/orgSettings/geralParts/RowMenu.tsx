import { useEffect, useRef, useState, type ReactNode } from 'react'
import { AdoIcon } from '@/components/AdoIcon'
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
        <AdoIcon name="More" size={14} />
      </IconButton>
      {open && (
        <div role="menu" className="absolute top-full right-0 z-20 mt-1 min-w-56 rounded-md bg-surface py-1 shadow-callout">
          {items.map((item) => (
            <button
              key={item.key}
              role="menuitem"
              type="button"
              onClick={() => {
                setOpen(false)
                item.onSelect()
              }}
              className={`flex w-full items-center px-3 py-1.5 text-left text-sm whitespace-nowrap hover:bg-fill ${item.danger ? 'text-fail-ink' : ''}`}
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
