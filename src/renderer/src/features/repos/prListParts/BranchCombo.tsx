// Seletor de branch com busca (filtra ao digitar; Enter escolhe o primeiro resultado).
import { useState } from 'react'
import { Field, Input, cx } from '@/components/ui'
import { AdoIcon } from '@/components/AdoIcon'

export function BranchCombo({
  label,
  value,
  onChange,
  options,
  placeholder = 'Buscar branch…'
}: {
  label: string
  value: string
  onChange: (v: string) => void
  options: string[]
  placeholder?: string
}) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const list = options.filter((o) => o.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 100)
  const pick = (v: string) => {
    onChange(v)
    setOpen(false)
    setQ('')
  }
  return (
    <Field label={label} className="relative min-w-0 flex-1">
      <div className="relative">
        <AdoIcon name="OpenSource" size={14} className="pointer-events-none absolute top-2 left-2 text-muted" />
        <Input
          className="pr-7 pl-7 font-mono"
          role="combobox"
          aria-expanded={open}
          aria-label={label}
          placeholder={placeholder}
          value={open ? q : value}
          onFocus={() => {
            setQ('')
            setOpen(true)
          }}
          onBlur={() => setOpen(false)}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && list[0]) {
              e.preventDefault()
              pick(list[0])
            }
            if (e.key === 'Escape') setOpen(false)
          }}
        />
        <AdoIcon name="ChevronDown" size={14} className="pointer-events-none absolute top-2 right-2 text-muted" />
      </div>
      {open && (
        <div role="listbox" className="absolute top-full z-30 mt-1 max-h-64 w-full overflow-auto rounded-md bg-surface p-1 shadow-callout">
          {list.length === 0 && <div className="px-2 py-1 text-[12px] text-muted">Nenhuma branch encontrada</div>}
          {list.map((o) => (
            <button
              key={o}
              type="button"
              role="option"
              aria-selected={o === value}
              onMouseDown={(e) => {
                e.preventDefault()
                pick(o)
              }}
              className={cx('block w-full truncate rounded-sm px-2 py-1 text-left font-mono text-[12px] hover:bg-fill', o === value && 'bg-row-selected font-semibold')}
            >
              {o}
            </button>
          ))}
        </div>
      )}
    </Field>
  )
}
