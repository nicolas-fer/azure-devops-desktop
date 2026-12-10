// Barra de filtros do backlog: palavra-chave, Tipos, Atribuído a, Estados, Tags, Área e Iteração.
import { useMemo, useState } from 'react'
import { ChevronDown, Search } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
import { Button, cx, Input } from '@/components/ui'
import type { WorkItem } from '../lib'
import { assignedKey, assignedLabel, filtersActive, NO_FILTERS, tagsOf, UNASSIGNED, type Filters } from './model'
import { Popover } from './menus'

function MultiSelect({ label, options, value, onChange }: { label: string; options: { value: string; label: string }[]; value: string[]; onChange: (v: string[]) => void }) {
  const [q, setQ] = useState('')
  const shown = options.filter((o) => o.label.toLowerCase().includes(q.toLowerCase()))
  return (
    <Popover
      trigger={({ toggle }) => (
        <button
          type="button"
          onClick={toggle}
          className={cx(
            'inline-flex h-7 items-center gap-1.5 rounded-sm border px-2 text-sm whitespace-nowrap',
            value.length ? 'border-accent bg-surface-2 font-semibold' : 'border-border bg-surface hover:bg-surface-2'
          )}
        >
          {label}
          {value.length > 0 && <span className="narrow text-[12px]">· {value.length}</span>}
          <AdoIcon name="ChevronDown" className="size-3.5 text-muted" />
        </button>
      )}
    >
      <div className="flex w-64 flex-col gap-1.5">
        {options.length > 8 && <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Buscar em ${label.toLowerCase()}…`} aria-label={`Buscar em ${label}`} />}
        <div className="flex max-h-60 flex-col overflow-auto">
          {shown.length === 0 && <div className="px-1 py-1 text-[12px] text-muted">Nada para filtrar</div>}
          {shown.map((o) => (
            <label key={o.value} className="flex h-7 cursor-pointer items-center gap-2 px-1 text-sm hover:bg-surface-2">
              <input
                type="checkbox"
                checked={value.includes(o.value)}
                onChange={(e) => onChange(e.target.checked ? [...value, o.value] : value.filter((v) => v !== o.value))}
              />
              <span className="truncate" title={o.label}>
                {o.label}
              </span>
            </label>
          ))}
        </div>
        {value.length > 0 && (
          <Button size="sm" variant="ghost" onClick={() => onChange([])}>
            Limpar
          </Button>
        )}
      </div>
    </Popover>
  )
}

export function FilterBar({
  filters,
  onChange,
  items,
  typeNames,
  iterationPaths
}: {
  filters: Filters
  onChange: (f: Filters) => void
  items: WorkItem[]
  typeNames: string[]
  iterationPaths: { path: string; label: string }[]
}) {
  const opts = useMemo(() => {
    const states = new Set<string>()
    const tags = new Set<string>()
    const areas = new Set<string>()
    const iters = new Map(iterationPaths.map((i) => [i.path, i.label]))
    const people = new Map<string, string>()
    for (const w of items) {
      states.add(w.fields['System.State'])
      tagsOf(w).forEach((t) => tags.add(t))
      if (w.fields['System.AreaPath']) areas.add(w.fields['System.AreaPath'])
      const ip = w.fields['System.IterationPath']
      if (ip && !iters.has(ip)) iters.set(ip, String(ip).split('\\').pop() ?? ip)
      people.set(assignedKey(w), assignedLabel(w))
    }
    const sort = (a: { label: string }, b: { label: string }) => a.label.localeCompare(b.label, 'pt-BR')
    const list = (s: Set<string>) => [...s].map((v) => ({ value: v, label: v })).sort(sort)
    return {
      types: typeNames.map((v) => ({ value: v, label: v })),
      assigned: [...people].map(([value, label]) => ({ value, label })).sort((a, b) => (a.value === UNASSIGNED ? -1 : b.value === UNASSIGNED ? 1 : sort(a, b))),
      states: list(states),
      tags: list(tags),
      areas: list(areas),
      iterations: [...iters].map(([value, label]) => ({ value, label })).sort(sort)
    }
  }, [items, typeNames, iterationPaths])
  const set = (patch: Partial<Filters>) => onChange({ ...filters, ...patch })
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-border px-6 py-2">
      <div className="relative">
        <AdoIcon name="Search" className="pointer-events-none absolute top-2 left-2 size-3.5 text-muted" />
        <Input
          value={filters.text}
          onChange={(e) => set({ text: e.target.value })}
          placeholder="Filtrar por palavra-chave"
          aria-label="Filtrar por palavra-chave"
          className="w-60 pl-7"
        />
      </div>
      <MultiSelect label="Tipos" options={opts.types} value={filters.types} onChange={(v) => set({ types: v })} />
      <MultiSelect label="Atribuído a" options={opts.assigned} value={filters.assigned} onChange={(v) => set({ assigned: v })} />
      <MultiSelect label="Estados" options={opts.states} value={filters.states} onChange={(v) => set({ states: v })} />
      <MultiSelect label="Tags" options={opts.tags} value={filters.tags} onChange={(v) => set({ tags: v })} />
      <MultiSelect label="Área" options={opts.areas} value={filters.areas} onChange={(v) => set({ areas: v })} />
      <MultiSelect label="Iteração" options={opts.iterations} value={filters.iterations} onChange={(v) => set({ iterations: v })} />
      {filtersActive(filters) && (
        <Button size="sm" variant="ghost" icon={<AdoIcon name="Cancel" size={14} />} onClick={() => onChange(NO_FILTERS)}>
          Limpar filtros
        </Button>
      )}
    </div>
  )
}
