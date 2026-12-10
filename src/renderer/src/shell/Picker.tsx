import { useEffect, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { cx } from '@/components/ui'

/** Seletor com filtro (organização ou projeto). Fecha com clique fora e Esc. */
export function Picker({
  value,
  options,
  onChange,
  onOpenNew,
  footer,
  strong,
  title
}: {
  value: string
  options: string[]
  onChange: (v: string) => void
  /** Ctrl+clique ou clique do meio: abre a opção em nova aba. */
  onOpenNew?: (v: string) => void
  footer?: { label: string; onClick: () => void }
  strong?: boolean
  title?: string
}) {
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState('')
  const shown = options.filter((o) => o.toLowerCase().includes(filter.toLowerCase()))
  const current = decodeURIComponent(value)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <div className="relative">
      <button
        title={title}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          setFilter('')
          setOpen((o) => !o)
        }}
        className={cx('flex items-center gap-1 rounded-sm px-1.5 py-1 text-sm hover:bg-shell-hover', strong ? 'font-semibold text-white' : 'font-medium')}
      >
        {current} <ChevronDown className="size-3.5 text-shell-muted" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute top-full left-0 z-50 mt-1 flex max-h-96 w-72 flex-col rounded-sm border border-border bg-surface text-fg shadow-[0_8px_24px_rgba(0,0,0,0.18)]">
            <input
              autoFocus
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filtrar…"
              className="m-2 h-7 rounded-sm border border-border bg-surface px-2 text-sm outline-none focus:border-focus"
            />
            <div className="flex-1 overflow-auto">
              {shown.map((o) => (
                <button
                  key={o}
                  onClick={(e) => {
                    setOpen(false)
                    if ((e.ctrlKey || e.metaKey) && onOpenNew) onOpenNew(o)
                    else onChange(o)
                  }}
                  onMouseDown={(e) => {
                    if (e.button === 1) e.preventDefault()
                  }}
                  onAuxClick={(e) => {
                    if (e.button !== 1 || !onOpenNew) return
                    e.preventDefault()
                    setOpen(false)
                    onOpenNew(o)
                  }}
                  className={cx(
                    'flex h-8 w-full items-center truncate border-l-[3px] px-3 text-left text-sm hover:bg-surface-2',
                    o === current ? 'border-shell-accent font-semibold' : 'border-transparent'
                  )}
                >
                  {o}
                </button>
              ))}
              {shown.length === 0 && <div className="px-3 py-2 text-muted">Nenhum resultado</div>}
            </div>
            {footer && (
              <button
                onClick={() => {
                  setOpen(false)
                  footer.onClick()
                }}
                className="border-t border-border px-3 py-2 text-left text-sm font-medium text-new-ink hover:bg-surface-2"
              >
                {footer.label}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  )
}
