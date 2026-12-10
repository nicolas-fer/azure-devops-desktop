// Barra de filtros do quadro (igual à do portal): palavra-chave, Tipos, Atribuído a, Tags, Iteração, Área e Item pai.
import { ChevronDown, Search } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
import { Button, Input } from '@/components/ui'
import { Popover } from './Popover'

export interface BoardFilters {
  text: string
  types: string[]
  assignees: string[]
  tags: string[]
  iterations: string[]
  areas: string[]
  parents: string[]
}
export const EMPTY_FILTERS: BoardFilters = { text: '', types: [], assignees: [], tags: [], iterations: [], areas: [], parents: [] }
export const UNASSIGNED = '__unassigned__'

export interface FilterOption {
  value: string
  label: string
}

function MultiFilter({ label, options, value, onChange }: { label: string; options: FilterOption[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <Popover
      trigger={({ toggle }) => (
        <button
          type="button"
          onClick={toggle}
          aria-label={`Filtrar por ${label}`}
          className={`inline-flex h-7 items-center gap-1.5 rounded-sm border px-2 text-sm whitespace-nowrap hover:bg-surface-2 ${value.length ? 'border-accent bg-surface-2 font-semibold' : 'border-border bg-surface'}`}
        >
          {label}
          {value.length > 0 && <span className="narrow rounded-sm bg-accent px-1 text-[12px] text-accent-fg">{value.length}</span>}
          <AdoIcon name="ChevronDown" className="size-3.5 text-muted" />
        </button>
      )}
    >
      {() => (
        <div className="flex flex-col">
          {options.length === 0 && <div className="px-3 py-2 text-[12px] text-muted">Nada para filtrar</div>}
          {options.map((o) => {
            const on = value.includes(o.value)
            return (
              <label key={o.value} className="flex min-h-7 cursor-pointer items-center gap-2 px-3 text-sm hover:bg-surface-2">
                <input type="checkbox" checked={on} onChange={() => onChange(on ? value.filter((x) => x !== o.value) : [...value, o.value])} />
                <span className="truncate">{o.label}</span>
              </label>
            )
          })}
          {value.length > 0 && (
            <button type="button" className="mt-1 h-7 border-t border-border px-3 text-left text-[12px] text-muted hover:bg-surface-2" onClick={() => onChange([])}>
              Limpar seleção
            </button>
          )}
        </div>
      )}
    </Popover>
  )
}

export function BoardFilterBar({
  filters,
  onChange,
  options
}: {
  filters: BoardFilters
  onChange: (f: BoardFilters) => void
  options: { types: FilterOption[]; assignees: FilterOption[]; tags: FilterOption[]; iterations: FilterOption[]; areas: FilterOption[]; parents: FilterOption[] }
}) {
  const set = (patch: Partial<BoardFilters>) => onChange({ ...filters, ...patch })
  const active = filters.text || filters.types.length || filters.assignees.length || filters.tags.length || filters.iterations.length || filters.areas.length || filters.parents.length
  return (
    <>
      <div className="relative">
        <AdoIcon name="Search" className="pointer-events-none absolute top-1.5 left-2 size-3.5 text-muted" />
        <Input value={filters.text} onChange={(e) => set({ text: e.target.value })} placeholder="Filtrar por palavra-chave" className="w-52 pl-7" aria-label="Filtrar por palavra-chave" />
      </div>
      <MultiFilter label="Tipos" options={options.types} value={filters.types} onChange={(types) => set({ types })} />
      <MultiFilter label="Atribuído a" options={options.assignees} value={filters.assignees} onChange={(assignees) => set({ assignees })} />
      <MultiFilter label="Tags" options={options.tags} value={filters.tags} onChange={(tags) => set({ tags })} />
      <MultiFilter label="Iteração" options={options.iterations} value={filters.iterations} onChange={(iterations) => set({ iterations })} />
      <MultiFilter label="Área" options={options.areas} value={filters.areas} onChange={(areas) => set({ areas })} />
      <MultiFilter label="Item pai" options={options.parents} value={filters.parents} onChange={(parents) => set({ parents })} />
      {active ? (
        <Button size="sm" variant="ghost" icon={<AdoIcon name="Cancel" size={14} />} onClick={() => onChange(EMPTY_FILTERS)}>
          Limpar filtros
        </Button>
      ) : null}
    </>
  )
}
