import { useEffect, useRef, useState, type ReactNode } from 'react'
import { MoreHorizontal } from 'lucide-react'
import { IconButton } from '@/components/ui'

export function RowMenu({ label, items }: { label: string; items: { key: string; label: string; danger?: boolean; disabled?: boolean; onSelect: () => void }[] }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [open])
  return (
    <div className="relative" ref={ref} onClick={(e) => e.stopPropagation()}>
      <IconButton title={label} onClick={() => setOpen((v) => !v)}>
        <MoreHorizontal className="size-4" />
      </IconButton>
      {open && (
        <div className="absolute right-0 z-30 mt-1 min-w-56 rounded-sm border border-border bg-surface py-1 shadow-[0_8px_24px_rgba(0,0,0,0.12)]">
          {items.map((item) => (
            <button
              key={item.key}
              type="button"
              disabled={item.disabled}
              className={`block w-full px-3 py-1.5 text-left text-sm hover:bg-surface-2 disabled:opacity-40 ${item.danger ? 'text-fail-ink' : ''}`}
              onClick={() => {
                setOpen(false)
                item.onSelect()
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function Note({ children }: { children: ReactNode }) {
  return <p className="text-[12px] text-muted">{children}</p>
}
