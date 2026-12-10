// Tabela do hub Work items: seleção múltipla (Ctrl/Shift), menu por linha e ordenação por cabeçalho.
import type { MouseEvent as ReactMouseEvent } from 'react'
import { AdoIcon } from '@/components/AdoIcon'
import { IconButton, cx, useResizableColumns } from '@/components/ui'
import type { Zone } from '@/lib/zones'
import type { WorkItem } from '../lib'
import { columnByKey, renderCell } from './columns'

export type Sort = { key: string; dir: 'asc' | 'desc' } | null

const MORE_W = 40
const TITLE_MIN_W = 320

export function WiTable({
  rows,
  columns,
  sort,
  onSort,
  selected,
  openId,
  zone,
  onRowClick,
  onContext,
  onMore,
  persistKey
}: {
  rows: WorkItem[]
  columns: string[]
  sort: Sort
  onSort: (s: Sort) => void
  selected: Set<number>
  openId: number | null
  zone: (w: WorkItem) => Zone
  mine: (w: WorkItem) => boolean
  onRowClick: (w: WorkItem, e: ReactMouseEvent) => void
  onContext: (w: WorkItem, e: ReactMouseEvent) => void
  onMore: (w: WorkItem, e: ReactMouseEvent) => void
  persistKey: string
}) {
  const defs = columns.map((k) => columnByKey(k)).filter((c): c is NonNullable<ReturnType<typeof columnByKey>> => !!c)
  // Larguras são preferência: se a soma passa do contêiner as colunas encolhem na proporção até o mínimo de cada uma, e a
  // sobra vai para o Título (texto principal), nunca para uma coluna vazia à direita. A coluna de ações é fixa.
  const resize = useResizableColumns(persistKey, [
    ...defs.map((c) => ({
      key: c.key,
      // Título: largura preferida nunca abaixo do mínimo, senão fitColumnWidths usa min(preferida, minWidth) como piso.
      width: c.key === 'title' ? Math.max(c.width ?? 0, TITLE_MIN_W) : c.width,
      flex: c.key === 'title',
      ...(c.key === 'title' ? { minWidth: TITLE_MIN_W } : {})
    })),
    { key: '__more', width: MORE_W, minWidth: MORE_W }
  ])

  return (
    <div className="overflow-auto bg-surface select-none">
      <table className={cx('w-full border-collapse text-sm', resize.custom && '[&_td]:overflow-hidden')} style={resize.tableStyle}>
        <thead className="sticky top-0 z-[1] bg-surface">
          <tr className="border-b border-border">
            {defs.map((c) => {
              const active = sort?.key === c.key
              return (
                <th
                  key={c.key}
                  data-col={c.key}
                  style={{ width: resize.width(c.key) }}
                  className={cx('colhead relative h-8 overflow-visible px-3 font-semibold', c.align === 'right' ? 'text-right' : 'text-left')}
                >
                  <button
                    type="button"
                    className={cx('inline-flex items-center gap-1 hover:text-fg', active && 'text-fg')}
                    onClick={() => onSort({ key: c.key, dir: active && sort!.dir === 'asc' ? 'desc' : 'asc' })}
                  >
                    {c.header}
                    {active && (sort!.dir === 'asc' ? <AdoIcon name="ChevronUp" className="size-3" /> : <AdoIcon name="ChevronDown" className="size-3" />)}
                  </button>
                  {resize.handle(c.key)}
                </th>
              )
            })}
            <th data-col="__more" style={{ width: resize.width('__more') }} className="relative h-8 px-1">
              <span className="sr-only">Ações</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((w) => {
            const on = selected.has(w.id)
            return (
              <tr
                key={w.id}
                aria-selected={on}
                onClick={(e) => onRowClick(w, e)}
                onContextMenu={(e) => {
                  e.preventDefault()
                  onContext(w, e)
                }}
                className={cx('h-8 cursor-pointer border-b border-grid-line transition-colors duration-100 hover:bg-row-hover', (on || openId === w.id) && 'bg-row-selected')}
              >
                {defs.map((c) => (
                  <td key={c.key} className={cx('px-3 py-1 align-middle', c.align === 'right' && 'text-right')}>
                    {renderCell(c.key, w, zone)}
                  </td>
                ))}
                <td className="px-1 py-1 text-right align-middle">
                  <IconButton
                    title="Mais ações"
                    onClick={(e) => {
                      e.stopPropagation()
                      onMore(w, e)
                    }}
                  >
                    <AdoIcon name="More" className="size-4" />
                  </IconButton>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}