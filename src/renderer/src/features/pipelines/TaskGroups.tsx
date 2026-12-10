import { useMemo, useState } from 'react'
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import {
  Badge,
  Button,
  Empty,
  ErrorBox,
  ExternalButton,
  Loading,
  PageHeader,
  Person,
  Table,
  TimeAgo,
  Toolbar,
  ToolbarGroup,
  ToolbarSearch,
  type Column
} from '@/components/ui'
import { useScope } from '@/lib/context'
import { pipelinesBase } from './lib'
import { ImportTaskGroupModal } from './taskGroupParts/ImportTaskGroupModal'
import { taskGroupsWebUrl, useTaskGroups } from './taskGroupParts/queries'
import { TaskGroupDetail } from './taskGroupParts/TaskGroupDetail'
import type { TaskGroup } from './taskGroupParts/types'
import { AdoIcon } from '@/components/AdoIcon'

export function TaskGroups() {
  return (
    <Routes>
      <Route index element={<TaskGroupsList />} />
      <Route path=":taskGroupId" element={<TaskGroupDetail />} />
      <Route path="*" element={<Navigate to="." replace />} />
    </Routes>
  )
}

function TaskGroupsList() {
  const { org, project } = useScope()
  const base = pipelinesBase(org, project)
  const navigate = useNavigate()
  const query = useTaskGroups(org, project)
  const [search, setSearch] = useState('')
  const [importing, setImporting] = useState(false)
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>({ key: 'name', dir: 'asc' })

  const list = query.data ?? []
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return list
    return list.filter(
      (tg) =>
        tg.name.toLowerCase().includes(q) ||
        (tg.description ?? '').toLowerCase().includes(q) ||
        (tg.modifiedBy?.displayName ?? tg.createdBy?.displayName ?? '').toLowerCase().includes(q)
    )
  }, [list, search])

  const columns: Column<TaskGroup>[] = [
    {
      key: 'name',
      header: 'Nome',
      width: '30%',
      flex: true,
      sortValue: (r) => r.name,
      render: (r) => (
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate font-medium">{r.name}</span>
          <Badge>v{r.version?.major ?? 1}.*</Badge>
        </div>
      )
    },
    {
      key: 'modifiedBy',
      header: 'Modificado por',
      width: 200,
      sortValue: (r) => (r.modifiedBy ?? r.createdBy)?.displayName ?? '',
      render: (r) => <Person identity={r.modifiedBy ?? r.createdBy} size={18} />
    },
    {
      key: 'modifiedOn',
      header: 'Data de modificação',
      width: 160,
      sortValue: (r) => r.modifiedOn ?? r.createdOn ?? '',
      render: (r) => (
        <span className="text-[12px] text-muted">
          <TimeAgo date={r.modifiedOn ?? r.createdOn} />
        </span>
      )
    },
    {
      key: 'description',
      header: 'Descrição',
      render: (r) => <span className="block truncate text-muted">{r.description || '—'}</span>
    }
  ]

  return (
    <>
      <PageHeader
        title="Task groups"
        subtitle={query.data ? `${list.length} task group(s)` : undefined}
        actions={
          <>
            <Button icon={<AdoIcon name="Upload" size={14} />} onClick={() => setImporting(true)}>
              Importar
            </Button>
            <ExternalButton url={taskGroupsWebUrl(org, project)} label="Segurança" />
          </>
        }
      />

      {query.data && list.length > 0 && (
        <Toolbar>
          <ToolbarSearch placeholder="Buscar task groups" aria-label="Buscar task groups" value={search} onChange={(e) => setSearch(e.target.value)} />
          <ToolbarGroup end>
            <span className="text-[12px] whitespace-nowrap text-muted">{shown.length} exibido(s)</span>
          </ToolbarGroup>
        </Toolbar>
      )}

      {query.isLoading && <Loading label="Carregando task groups…" />}
      {query.isError && <ErrorBox error={query.error} onRetry={() => query.refetch()} />}
      {query.data && list.length === 0 && (
        <Empty title="Nenhum task group neste projeto" icon={<AdoIcon name="Layer" size={24} />}>
          <div className="mt-2">
            <Button icon={<AdoIcon name="Upload" size={14} />} onClick={() => setImporting(true)}>
              Importar JSON
            </Button>
          </div>
        </Empty>
      )}
      {query.data && list.length > 0 &&
        (shown.length === 0 ? (
          <Empty title="Nenhum task group corresponde à busca" />
        ) : (
          <Table
            persistKey="pipelines.taskgroups"
            rows={shown}
            columns={columns}
            rowKey={(r) => r.id}
            sort={sort}
            onSortChange={setSort}
            onRowClick={(r) => navigate(`${base}/taskgroups/${r.id}`)}
          />
        ))}

      {importing && (
        <ImportTaskGroupModal
          org={org}
          project={project}
          onClose={() => setImporting(false)}
          onImported={(created) => {
            setImporting(false)
            navigate(`${base}/taskgroups/${created.id}`)
          }}
        />
      )}
    </>
  )
}
