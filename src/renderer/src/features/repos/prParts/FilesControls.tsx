import { AdoIcon } from '@/components/AdoIcon'
// Barra extra da aba Arquivos: contador de vistos, filtro por tipo de alteração, mostrar/ocultar
// comentários, navegação entre comentários e recolher o arquivo.
import { Button, Select } from '@/components/ui'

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
    <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface px-4 py-1.5 text-[12px] text-muted">
      <span className="narrow font-semibold text-fg" title="Arquivos marcados como vistos">
        {viewedCount}/{total} vistos
      </span>
      <label className="flex items-center gap-2">
        Tipo de alteração
        <Select aria-label="Filtrar por tipo de alteração" className="h-7 w-36 text-sm" value={filter} onChange={(e) => onFilter(e.target.value as ChangeFilter)}>
          <option value="all">Todos</option>
          <option value="add">Adicionados</option>
          <option value="edit">Editados</option>
          <option value="delete">Excluídos</option>
          <option value="rename">Renomeados</option>
        </Select>
      </label>
      <div className="flex-1" />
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
      <Button size="sm" variant="ghost" icon={collapsed ? <AdoIcon name="ChevronDown" className="size-3.5" /> : <AdoIcon name="ChevronUp" className="size-3.5" />} onClick={onToggleCollapsed}>
        {collapsed ? 'Expandir arquivo' : 'Recolher arquivo'}
      </Button>
    </div>
  )
}
