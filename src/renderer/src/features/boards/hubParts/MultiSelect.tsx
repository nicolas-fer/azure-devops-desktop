// Filtro de seleção múltipla (Tipos, Atribuído a, Estados, Área, Tags).
import { useEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Input, cx } from '@/components/ui'

export interface Opt {
  value: string
  label: string
}

export function MultiSelect({ label, options, value, onChange, width = 260 }: { label: string; options: Opt[]; value: string[]; onChange: (v: string[]) => void; width?: number }) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const down = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false)
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', down, true)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('mousedown', down, true)
      document.removeEventListener('keydown', key)
    }
  }, [open])

  const shown = options.filter((o) => o.label.toLowerCase().includes(q.trim().toLowerCase()))
  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v])

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cx(
          'flex h-8 items-center gap-1.5 rounded-sm border border-border bg-surface px-2 text-sm hover:bg-surface-2',
          value.length > 0 && 'border-rule-strong font-semibold'
        )}
      >
        {label}
        {value.length > 0 && <span className="narrow rounded-sm bg-accent px-1 text-[11px] text-accent-fg">{value.length}</span>}
        <ChevronDown className="size-3.5 text-muted" />
      </button>
      {open && (
        <div style={{ width }} className="absolute top-9 left-0 z-50 rounded-sm border border-border bg-surface shadow-[0_8px_24px_rgba(0,0,0,0.18)]">
          {options.length > 7 && (
            <div className="border-b border-border p-1.5">
              <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar" aria-label={`Buscar em ${label}`} />
            </div>
          )}
          <div className="max-h-64 overflow-auto py-1">
            {shown.length === 0 && <div className="px-3 py-2 text-[12px] text-muted">Nenhuma opção</div>}
            {shown.map((o) => (
              <label key={o.value} className="flex h-7 cursor-pointer items-center gap-2 px-3 text-sm hover:bg-surface-2">
                <input type="checkbox" className="size-3.5 accent-accent" checked={value.includes(o.value)} onChange={() => toggle(o.value)} />
                <span className="truncate">{o.label}</span>
              </label>
            ))}
          </div>
          {value.length > 0 && (
            <div className="border-t border-border p-1.5">
              <button type="button" className="h-7 w-full text-left text-[12px] text-muted hover:text-fg" onClick={() => onChange([])}>
                Limpar seleção
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
