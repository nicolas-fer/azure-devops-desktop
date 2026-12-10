// Menu suspenso simples (fecha ao clicar fora ou com Esc), usado nos filtros, opções e menu do cartão.
import { useEffect, useRef, useState, type ReactNode } from 'react'

export function Popover({
  trigger,
  children,
  align = 'left',
  width,
  className
}: {
  trigger: (p: { open: boolean; toggle: () => void }) => ReactNode
  children: (close: () => void) => ReactNode
  align?: 'left' | 'right'
  width?: number
  className?: string
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const down = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', down)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('mousedown', down)
      window.removeEventListener('keydown', key)
    }
  }, [open])
  return (
    <div ref={ref} className={`relative ${className ?? ''}`} onPointerDown={(e) => e.stopPropagation()}>
      {trigger({ open, toggle: () => setOpen((v) => !v) })}
      {open && (
        <div
          style={{ width }}
          className={`absolute top-full z-30 mt-1 max-h-80 min-w-44 overflow-auto rounded-sm border border-border bg-surface py-1 shadow-[0_8px_24px_rgba(0,0,0,0.18)] ${align === 'right' ? 'right-0' : 'left-0'}`}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  )
}

export const menuItemCls = 'flex h-7 w-full items-center gap-2 px-3 text-left text-sm whitespace-nowrap hover:bg-surface-2 disabled:opacity-50'
