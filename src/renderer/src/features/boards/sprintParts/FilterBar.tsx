// Barra de filtros do portal: palavra-chave, Tipos, Atribuído a, Estados, Tags e Área.
import { useMemo } from 'react'
import { AdoIcon } from '@/components/AdoIcon'
import { Button, Input, MineToggle, Toolbar, cx, filterTriggerCls } from '@/components/ui'
import type { WorkItem } from '../lib'
import { NONE, personOf, tagsOf } from './common'
import { Popover } from './Popover'

export interface Filters {
  text: string
  types: string[]
  people: string[]
  states: string[]
  tags: string[]
  areas: string[]
  mine: boolean
}

export const emptyFilters: Filters = { text: '', types: [], people: [], states: [], tags: [], areas: [], mine: false }

export const isFiltering = (f: Filters) => f.text.trim() !== '' || f.types.length + f.people.length + f.states.length + f.tags.length + f.areas.length > 0 || f.mine

/** Filtros de campo (tudo menos a palavra-chave, que cada tela aplica do seu jeito). */
export function matchesFields(w: WorkItem, f: Filters, mine: (w: WorkItem) => boolean) {
  const who = personOf(w)
  return (
    (f.types.length === 0 || f.types.includes(w.fields['System.WorkItemType'])) &&
    (f.people.length === 0 || f.people.includes(who === '' ? NONE : who)) &&
    (f.states.length === 0 || f.states.includes(w.fields['System.State'])) &&
    (f.tags.length === 0 || tagsOf(w).some((t) => f.tags.includes(t))) &&
    (f.areas.length === 0 || f.areas.includes(w.fields['System.AreaPath'])) &&
    (!f.mine || mine(w))
  )
}

export function matchesText(w: WorkItem | undefined, text: string) {
  const term = text.trim().toLowerCase().replace(/^#/, '')
  if (term === '') return true
  return !!w && (String(w.id).includes(term) || String(w.fields['System.Title'] ?? '').toLowerCase().includes(term) || tagsOf(w).some((t) => t.toLowerCase().includes(term)))
}

function MultiFilter({ label, options, value, onChange }: { label: string; options: { value: string; label: string }[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <Popover
      trigger={({ toggle }) => (
        <button type="button" onClick={toggle} className={cx(filterTriggerCls, 'inline-flex items-center gap-1.5 whitespace-nowrap', value.length > 0 && 'font-semibold')}>
          {label}
          {value.length > 0 && <span className="narrow ml-1">({value.length})</span>}
          <AdoIcon name="ChevronDown" size={14} className="text-muted" />
        </button>
      )}
    >
      {() =>
        options.length === 0 ? (
          <div className="px-3 py-2 text-[12px] text-muted">Nenhuma opção</div>
        ) : (
          <>
            {value.length > 0 && (
              <button type="button" className="h-8 w-full px-3 text-left text-[12px] text-muted hover:bg-surface-2" onClick={() => onChange([])}>
                Limpar seleção
              </button>
            )}
            {options.map((o) => (
              <label key={o.value} className="flex h-8 cursor-pointer items-center gap-2 px-3 hover:bg-surface-2">
                <input
                  type="checkbox"
                  checked={value.includes(o.value)}
                  onChange={(e) => onChange(e.target.checked ? [...value, o.value] : value.filter((v) => v !== o.value))}
                />
                <span className="truncate">{o.label}</span>
              </label>
            ))}
          </>
        )
      }
    </Popover>
  )
}

export function FilterBar({
  items,
  value,
  onChange,
  mineCount,
  extra
}: {
  items: WorkItem[]
  value: Filters
  onChange: (f: Filters) => void
  mineCount: number
  extra?: React.ReactNode
}) {
  const opts = useMemo(() => {
    const uniq = (xs: string[]) => [...new Set(xs)].sort((a, b) => a.localeCompare(b, 'pt-BR'))
    const people = uniq(items.map(personOf).filter(Boolean))
    return {
      types: uniq(items.map((w) => w.fields['System.WorkItemType'])).map((v) => ({ value: v, label: v })),
      people: [{ value: NONE, label: 'Não atribuído' }, ...people.map((v) => ({ value: v, label: v }))],
      states: uniq(items.map((w) => w.fields['System.State'])).map((v) => ({ value: v, label: v })),
      tags: uniq(items.flatMap(tagsOf)).map((v) => ({ value: v, label: v })),
      areas: uniq(items.map((w) => w.fields['System.AreaPath'])).map((v) => ({ value: v, label: v }))
    }
  }, [items])
  const set = (p: Partial<Filters>) => onChange({ ...value, ...p })
  return (
    <Toolbar>
      <div className="relative">
        <AdoIcon name="Search" size={16} className="pointer-events-none absolute top-2 left-2 text-muted" />
        <Input value={value.text} onChange={(e) => set({ text: e.target.value })} placeholder="Filtrar por palavra-chave ou #ID" className="w-56 pl-8" aria-label="Filtrar por palavra-chave" />
      </div>
      <MultiFilter label="Tipos" options={opts.types} value={value.types} onChange={(v) => set({ types: v })} />
      <MultiFilter label="Atribuído a" options={opts.people} value={value.people} onChange={(v) => set({ people: v })} />
      <MultiFilter label="Estados" options={opts.states} value={value.states} onChange={(v) => set({ states: v })} />
      <MultiFilter label="Tags" options={opts.tags} value={value.tags} onChange={(v) => set({ tags: v })} />
      <MultiFilter label="Área" options={opts.areas} value={value.areas} onChange={(v) => set({ areas: v })} />
      <MineToggle active={value.mine} onChange={(v) => set({ mine: v })} count={mineCount} />
      {isFiltering(value) && (
        <Button variant="ghost" onClick={() => onChange(emptyFilters)}>
          Limpar filtros
        </Button>
      )}
      <span className="flex-1" />
      {extra}
    </Toolbar>
  )
}