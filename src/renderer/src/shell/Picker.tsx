import { useEffect, useState, type CSSProperties } from 'react'
import { AdoIcon } from '@/components/AdoIcon'
import { cx } from '@/components/ui'

/** Seletor com filtro (organização ou projeto). Fecha com clique fora e Esc. */
export function Picker({
  value,
  options,
  onChange,
  onOpenNew,
  footer,
  title,
  className,
  style
}: {
  value: string
  options: string[]
  onChange: (v: string) => void
  /** Ctrl+clique ou clique do meio: abre a opção em nova aba. */
  onOpenNew?: (v: string) => void
  footer?: { label: string; onClick: () => void }
  title?: string
  /** Classes e estilo do invólucro (o cabeçalho usa para encolher o seletor com reticências). */
  className?: string
  style?: CSSProperties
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
    <div className={cx('relative', className)} style={style}>
      <button
        title={title ? title + ': ' + current : undefined}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          setFilter('')
          setOpen((o) => !o)
        }}
        className={cx(
          'flex max-w-full items-center gap-1.5 rounded-sm px-2 py-1 text-sm whitespace-nowrap transition-[background-color] duration-75 hover:bg-fill hover:text-fg',
          open && 'bg-fill text-fg'
        )}
      >
        <span className="min-w-0 truncate">{current}</span>
        <AdoIcon name="ChevronDown" size={10} className="shrink-0" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute top-full left-0 z-50 mt-1 flex max-h-96 w-72 flex-col rounded-md bg-surface text-fg shadow-callout">
            <input
              autoFocus
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filtrar…"
              aria-label="Filtrar"
              className="m-2 h-8 shrink-0 rounded-sm border border-field-border bg-field px-[11px] text-sm outline-none placeholder:text-muted focus:border-accent focus:shadow-[0_0_0_3px_var(--color-focus-halo),0_0_0_1px_var(--color-focus)]"
            />
            <div className="flex-1 overflow-auto px-1 pb-1">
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
                  className={cx('block h-8 w-full truncate rounded-sm px-2 text-left text-sm', o === current ? 'bg-row-selected font-semibold' : 'hover:bg-fill')}
                >
                  {o}
                </button>
              ))}
              {shown.length === 0 && <div className="px-2 py-2 text-sm text-muted">Nenhum resultado</div>}
            </div>
            {footer && (
              <button
                onClick={() => {
                  setOpen(false)
                  footer.onClick()
                }}
                className="shrink-0 rounded-b-md border-t border-border px-3 py-2.5 text-left text-sm text-link hover:bg-fill hover:text-link-hover"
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
