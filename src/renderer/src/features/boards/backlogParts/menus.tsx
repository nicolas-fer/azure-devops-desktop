// Menu de contexto (botão direito e "…" da linha) e popover simples para opções de exibição.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { cx } from '@/components/ui'

export interface MenuEntry {
  key: string
  label?: string
  icon?: ReactNode
  onClick?: () => void
  danger?: boolean
  disabled?: boolean
  children?: MenuEntry[]
  separator?: boolean
}

export function ContextMenu({ x, y, entries, onClose }: { x: number; y: number; entries: MenuEntry[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ x, y })
  useLayoutEffect(() => {
    const r = ref.current?.getBoundingClientRect()
    if (!r) return
    setPos({ x: Math.max(4, Math.min(x, window.innerWidth - r.width - 4)), y: Math.max(4, Math.min(y, window.innerHeight - r.height - 4)) })
  }, [x, y])
  useEffect(() => {
    const down = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose()
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', key)
    window.addEventListener('blur', onClose)
    window.addEventListener('resize', onClose)
    return () => {
      document.removeEventListener('mousedown', down)
      document.removeEventListener('keydown', key)
      window.removeEventListener('blur', onClose)
      window.removeEventListener('resize', onClose)
    }
  }, [onClose])
  const flip = pos.x > window.innerWidth - 480
  return (
    <div
      ref={ref}
      role="menu"
      style={{ left: pos.x, top: pos.y }}
      className="fixed z-[60] min-w-52 rounded-sm border border-border bg-surface py-1 text-sm shadow-[0_8px_24px_rgba(0,0,0,0.18)]"
      onContextMenu={(e) => e.preventDefault()}
    >
      {entries.map((e) => (
        <MenuRow key={e.key} entry={e} flip={flip} onClose={onClose} />
      ))}
    </div>
  )
}

function MenuRow({ entry, flip, onClose }: { entry: MenuEntry; flip: boolean; onClose: () => void }) {
  const [open, setOpen] = useState(false)
  if (entry.separator) return <div className="my-1 border-t border-border" />
  const kids = entry.children
  return (
    <div className="relative" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        role="menuitem"
        disabled={entry.disabled}
        onClick={() => {
          if (kids) return
          onClose()
          entry.onClick?.()
        }}
        className={cx(
          'flex h-7 w-full items-center gap-2 px-3 text-left whitespace-nowrap hover:bg-surface-2 disabled:cursor-not-allowed disabled:opacity-50',
          entry.danger && 'text-fail-ink'
        )}
      >
        <span className="flex size-4 shrink-0 items-center justify-center">{entry.icon}</span>
        <span className="flex-1">{entry.label}</span>
        {kids && <ChevronRight className="size-3.5 text-muted" />}
      </button>
      {kids && open && !entry.disabled && (
        <div
          role="menu"
          className={cx(
            'absolute top-0 max-h-72 min-w-44 overflow-auto rounded-sm border border-border bg-surface py-1 shadow-[0_8px_24px_rgba(0,0,0,0.18)]',
            flip ? 'right-full' : 'left-full'
          )}
        >
          {kids.length === 0 && <div className="px-3 py-1 text-[12px] text-muted">Nenhuma opção</div>}
          {kids.map((k) => (
            <MenuRow key={k.key} entry={k} flip={flip} onClose={onClose} />
          ))}
        </div>
      )}
    </div>
  )
}

/** Botão que abre um popover abaixo dele; fecha ao clicar fora ou com Esc. */
export function Popover({ trigger, children, align = 'left' }: { trigger: (p: { open: boolean; toggle: () => void }) => ReactNode; children: ReactNode; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const down = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', down)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('mousedown', down)
      document.removeEventListener('keydown', key)
    }
  }, [open])
  return (
    <div ref={ref} className="relative">
      {trigger({ open, toggle: () => setOpen((o) => !o) })}
      {open && (
        <div className={cx('absolute top-full z-[55] mt-1 min-w-56 rounded-sm border border-border bg-surface p-2 shadow-[0_8px_24px_rgba(0,0,0,0.18)]', align === 'right' ? 'right-0' : 'left-0')}>
          {children}
        </div>
      )}
    </div>
  )
}
