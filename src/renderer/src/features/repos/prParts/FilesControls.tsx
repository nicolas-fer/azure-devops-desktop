import type { ReactNode } from 'react'
import { AdoIcon } from '@/components/AdoIcon'
// Barra de comandos única da aba Arquivos: à esquerda os seletores (versão, comparar com, tipo de alteração) e o contador
// de vistos; à direita a navegação entre comentários, mostrar/ocultar comentários e recolher o arquivo.
import { Button, Select, Toolbar, ToolbarGroup } from '@/components/ui'

export type ChangeFilter = 'all' | 'add' | 'edit' | 'delete' | 'rename'

export const matchesChangeFilter = (type: string, f: ChangeFilter) => {
  if (f === 'all') return true
  const t = type.toLowerCase()
  if (f === 'add') return t.includes('add')
  if (f === 'delete') return t.includes('delete')
  if (f === 'rename') return t.includes('rename')
  return t.includes('edit') && !t.includes('rename')
}

export function FilesControls({
  leading,
  trailing,
  viewedCount,
  total,
  filter,
  onFilter,
  showComments,
  onToggleComments,
  commentCount,
  onPrev,
  onNext,
  collapsed,
  onToggleCollapsed
}: {
  /** Seletores de versão e "comparar com" (ficam à esquerda, antes do filtro de tipo). */
  leading?: ReactNode
  /** Ações extras à direita (ex.: alternar diff inline/lado a lado). */
  trailing?: ReactNode
  viewedCount: number
  total: number
  filter: ChangeFilter
  onFilter: (f: ChangeFilter) => void
  showComments: boolean
  onToggleComments: () => void
  commentCount: number
  onPrev: () => void
  onNext: () => void
  collapsed: boolean
  onToggleCollapsed: () => void
}) {
  return (
    <Toolbar variant="command" className="text-[12px] text-muted">
      <ToolbarGroup>
        {leading}
        <label className="flex items-center gap-2">
          Tipo de alteração
          <Select aria-label="Filtrar por tipo de alteração" className="w-36 text-sm" value={filter} onChange={(e) => onFilter(e.target.value as ChangeFilter)}>
            <option value="all">Todos</option>
            <option value="add">Adicionados</option>
            <option value="edit">Editados</option>
            <option value="delete">Excluídos</option>
            <option value="rename">Renomeados</option>
          </Select>
        </label>
        <span className="narrow font-semibold text-fg" title="Arquivos marcados como vistos">
          {viewedCount}/{total} vistos
        </span>
      </ToolbarGroup>
      <ToolbarGroup end className="gap-1">
      <Button size="sm" variant="ghost" icon={<AdoIcon name="ChevronLeft" className="size-3.5" />} disabled={commentCount === 0} title="Comentário anterior" onClick={onPrev}>
        Anterior
      </Button>
      <span className="inline-flex items-center gap-1">
        <AdoIcon name="Comment" className="size-3.5" />
        {commentCount}
      </span>
      <Button size="sm" variant="ghost" disabled={commentCount === 0} title="Próximo comentário" onClick={onNext}>
        Próximo <AdoIcon name="ChevronRight" className="size-3.5" />
      </Button>
      <Button size="sm" variant="ghost" icon={showComments ? <AdoIcon name="EyeHide" className="size-3.5" /> : <AdoIcon name="EyeShow" className="size-3.5" />} onClick={onToggleComments}>
        {showComments ? 'Ocultar comentários' : 'Mostrar comentários'}
      </Button>
      {trailing}
      <Button size="sm" variant="ghost" icon={collapsed ? <AdoIcon name="ChevronDown" className="size-3.5" /> : <AdoIcon name="ChevronUp" className="size-3.5" />} onClick={onToggleCollapsed}>
        {collapsed ? 'Expandir arquivo' : 'Recolher arquivo'}
      </Button>
      </ToolbarGroup>
    </Toolbar>
  )
}
