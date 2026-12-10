// Lista de grupos de variáveis no formato do portal: Nome, Data de modificação, Modificado por, Descrição.
import { AdoIcon } from '@/components/AdoIcon'
import { Empty, ErrorBox, Loading, Person, Table, TimeAgo, formatDate, type Column } from '@/components/ui'
import { useVariableGroups } from '../queries'
import type { VariableGroup } from '../types'

export function GroupsList({ org, project, search, onOpen }: { org: string; project: string; search: string; onOpen: (id: number) => void }) {
  const groups = useVariableGroups(org, project)
  const q = search.trim().toLowerCase()
  const shown = (groups.data ?? []).filter((g) => !q || g.name.toLowerCase().includes(q) || (g.description ?? '').toLowerCase().includes(q))

  const cols: Column<VariableGroup>[] = [
    { key: 'name', header: 'Nome', width: '28%', flex: true, sortValue: (g) => g.name.toLowerCase(), render: (g) => <span className="block truncate font-medium">{g.name}</span> },
    {
      key: 'modified',
      header: 'Data de modificação',
      width: 190,
      sortValue: (g) => g.modifiedOn ?? '',
      render: (g) => (
        <span className="text-[12px] whitespace-nowrap text-muted" title={formatDate(g.modifiedOn)}>
          <TimeAgo date={g.modifiedOn} />
        </span>
      )
    },
    {
      key: 'by',
      header: 'Modificado por',
      width: 200,
      sortValue: (g) => g.modifiedBy?.displayName ?? '',
      render: (g) => (g.modifiedBy ? <Person identity={g.modifiedBy} size={18} /> : <span className="text-muted">—</span>)
    },
    { key: 'desc', header: 'Descrição', render: (g) => <span className="block truncate text-muted">{g.description || '—'}</span> }
  ]

  return (
    <>
      {groups.isLoading && <Loading label="Carregando grupos de variáveis…" />}
      {groups.isError && <ErrorBox error={groups.error} onRetry={() => groups.refetch()} />}
      {groups.data && groups.data.length === 0 && <Empty title="Nenhum grupo de variáveis" icon={<AdoIcon name="Library" size={24} />}>Crie um grupo para compartilhar valores entre pipelines.</Empty>}
      {groups.data && groups.data.length > 0 && (shown.length === 0 ? <Empty title="Nenhum grupo corresponde à busca" /> : <Table persistKey="pipelines.library.groups" rows={shown} columns={cols} rowKey={(g) => g.id} onRowClick={(g) => onOpen(g.id)} />)}
    </>
  )
}
