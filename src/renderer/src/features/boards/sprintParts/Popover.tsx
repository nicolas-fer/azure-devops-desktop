// Popover simples ancorado em um botão: posição fixa (não é cortado por overflow) e fecha ao clicar fora.
import { useRef, useState, type ReactNode } from 'react'

export function Popover({
  trigger,
  children,
  align = 'left',
  width = 240
}: {
  trigger: (p: { open: boolean; toggle: () => void }) => ReactNode
  children: (close: () => void) => ReactNode
  align?: 'left' | 'right'
  width?: number
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLSpanElement>(null)
  const [pos, setPos] = useState({ top: 0, left: 0 })
  const toggle = () => {
    const r = ref.current?.getBoundingClientRect()
    if (r) setPos({ top: r.bottom + 4, left: align === 'right' ? Math.max(8, r.right - width) : Math.min(r.left, window.innerWidth - width - 8) })
    setOpen((o) => !o)
  }
  return (
    <span ref={ref} className="inline-flex" onPointerDown={(e) => e.stopPropagation()}>
      {trigger({ open, toggle })}
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div
            className="fixed z-50 max-h-80 overflow-auto rounded-sm border border-border bg-surface py-1 text-sm shadow-[0_8px_24px_rgba(0,0,0,0.18)]"
            style={{ top: pos.top, left: pos.left, width }}
          >
            {children(() => setOpen(false))}
          </div>
        </>
      )}
    </span>
  )
}

export function MenuItem({ children, onClick, danger, disabled }: { children: ReactNode; onClick: () => void; danger?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`flex h-8 w-full items-center gap-2 px-3 text-left hover:bg-surface-2 disabled:opacity-50 ${danger ? 'text-fail-ink' : ''}`}
    >
      {children}
    </button>
  )
}
