// Barra de filtros da lista: palavra-chave, Criado por, Atribuído a, Branch de destino, Tags e Rascunho.
import type { ReactNode } from 'react'
import { Button, Input, Select, Toolbar, ToolbarGroup, ToolbarSearch, cx, filterTriggerCls } from '@/components/ui'
import type { IdentityRef } from '@/lib/api'
import { EMPTY_FILTERS, hasFilters, type DraftFilter, type PrFilters } from './prTypes'

/** Seletor de várias tags (menu recolhível com caixas de seleção). */
function TagsMenu({ options, value, onChange }: { options: string[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <details className="relative">
      <summary className={cx(filterTriggerCls, 'inline-flex cursor-pointer list-none items-center gap-1')}>
        Tags{value.length > 0 && <span className="narrow font-semibold">({value.length})</span>}
      </summary>
      <div className="absolute z-20 mt-1 max-h-64 min-w-44 overflow-auto rounded-md bg-surface p-1 shadow-callout">
        {options.length === 0 && <div className="px-2 py-1 text-[12px] text-muted">Nenhuma tag nas pull requests carregadas</div>}
        {options.map((t) => (
          <label key={t} className="flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1 text-sm hover:bg-fill">
            <input type="checkbox" checked={value.includes(t)} onChange={(e) => onChange(e.target.checked ? [...value, t] : value.filter((x) => x !== t))} />
            {t}
          </label>
        ))}
      </div>
    </details>
  )
}

export function FilterBar({
  filters,
  onChange,
  authors,
  reviewers,
  targets,
  tags,
  branchSuggestions,
  zones
}: {
  filters: PrFilters
  onChange: (f: PrFilters) => void
  authors: IdentityRef[]
  reviewers: IdentityRef[]
  targets: string[]
  tags: string[]
  branchSuggestions: string[]
  /** Contadores por estado (Standings): ficam numa linha própria da mesma faixa. */
  zones?: ReactNode
}) {
  const set = (p: Partial<PrFilters>) => onChange({ ...filters, ...p })
  return (
    <Toolbar>
      <ToolbarSearch placeholder="Filtrar por palavra-chave" aria-label="Palavra-chave" value={filters.keyword} onChange={(e) => set({ keyword: e.target.value })} />
      <ToolbarGroup>
        <Select className="w-44" aria-label="Criado por" value={filters.createdBy} onChange={(e) => set({ createdBy: e.target.value })}>
          <option value="">Criado por: todos</option>
          {authors.map((a) => (
            <option key={a.id} value={a.id}>
              {a.displayName}
            </option>
          ))}
        </Select>
        <Select className="w-44" aria-label="Atribuído a" value={filters.assignedTo} onChange={(e) => set({ assignedTo: e.target.value })}>
          <option value="">Atribuído a: todos</option>
          {reviewers.map((a) => (
            <option key={a.id} value={a.id}>
              {a.displayName}
            </option>
          ))}
        </Select>
        <Select className="w-44" aria-label="Branch de destino" value={filters.target} onChange={(e) => set({ target: e.target.value })}>
          <option value="">Destino: todos</option>
          {targets.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </Select>
      </ToolbarGroup>
      <ToolbarGroup>
        <Input
          className="w-40"
          list="pr-source-branches"
          placeholder="Branch de origem"
          aria-label="Branch de origem"
          value={filters.source}
          onChange={(e) => set({ source: e.target.value })}
        />
        <datalist id="pr-source-branches">
          {branchSuggestions.map((b) => (
            <option key={b} value={b} />
          ))}
        </datalist>
        <TagsMenu options={tags} value={filters.tags} onChange={(v) => set({ tags: v })} />
        <Select className="w-40" aria-label="Rascunho" value={filters.draft} onChange={(e) => set({ draft: e.target.value as DraftFilter })}>
          <option value="todos">Rascunho: todos</option>
          <option value="rascunho">Só rascunhos</option>
          <option value="normal">Sem rascunhos</option>
        </Select>
        {hasFilters(filters) && (
          <Button variant="ghost" onClick={() => onChange(EMPTY_FILTERS)}>
            Limpar
          </Button>
        )}
      </ToolbarGroup>
      {zones && <div className="w-full">{zones}</div>}
    </Toolbar>
  )
}
