import { useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { AdoIcon } from '@/components/AdoIcon'
import {
  Badge,
  Button,
  Empty,
  ErrorBox,
  ExternalButton,
  Field,
  Input,
  Loading,
  Modal,
  PageHeader,
  StateLabel,
  Table,
  Tabs,
  Textarea,
  Toolbar,
  ToolbarSearch,
  ZoneSquare,
  type Column
} from '@/components/ui'
import { ado, seg } from '@/lib/api'
import { useScope } from '@/lib/context'
import { DeploymentGroupDetail } from './deploymentGroupParts/DeploymentGroupDetail'
import {
  deploymentGroupStats,
  deploymentGroupsWebUrl,
  useAvailableDeploymentPools,
  useDeploymentGroups
} from './deploymentGroupParts/queries'
import type { DeploymentGroup, DeploymentPoolRef } from './deploymentGroupParts/types'
import { pipelinesBase } from './lib'

type DgListTab = 'groups' | 'pools'

export function DeploymentGroups() {
  return (
    <Routes>
      <Route index element={<DeploymentGroupsList />} />
      <Route path=":groupId" element={<DeploymentGroupDetail />} />
      <Route path="*" element={<Navigate to="." replace />} />
    </Routes>
  )
}

function DeploymentGroupsList() {
  const { org, project } = useScope()
  const base = pipelinesBase(org, project)
  const navigate = useNavigate()
  const qc = useQueryClient()

  const groupsQuery = useDeploymentGroups(org, project)
  const poolsQuery = useAvailableDeploymentPools(org)

  const [tab, setTab] = useState<DgListTab>('groups')
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>({ key: 'name', dir: 'asc' })

  const groups = groupsQuery.data ?? []
  const pools = poolsQuery.data ?? []

  const projectPoolIds = useMemo(() => new Set(groups.map((g) => g.pool?.id).filter((id): id is number => !!id)), [groups])

  const shownGroups = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return groups
    return groups.filter((g) => g.name.toLowerCase().includes(q) || (g.description ?? '').toLowerCase().includes(q))
  }, [groups, search])

  const shownPools = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return pools
    return pools.filter((p) => p.name.toLowerCase().includes(q))
  }, [pools, search])

  const provisionPool = useMutation({
    mutationFn: (pool: DeploymentPoolRef) =>
      ado<DeploymentGroup>({
        org,
        path: `${seg(project)}/_apis/distributedtask/deploymentgroups`,
        method: 'POST',
        body: { name: pool.name, poolId: pool.id }
      }),
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: [org, project, 'pipelines', 'deploymentgroups'] })
      navigate(`${base}/deploymentgroups/${created.id}`)
    }
  })

  const groupCols: Column<DeploymentGroup>[] = [
    {
      key: 'name',
      header: 'Nome',
      width: '40%',
      flex: true,
      sortValue: (r) => r.name,
      render: (r) => (
        <div className="min-w-0">
          <div className="truncate font-medium">{r.name}</div>
          {r.description && <div className="truncate text-[12px] text-muted">{r.description}</div>}
        </div>
      )
    },
    {
      key: 'targets',
      header: 'Estado dos targets',
      width: 220,
      sortValue: (r) => deploymentGroupStats(r).online,
      render: (r) => {
        const s = deploymentGroupStats(r)
        if (s.total === 0) return <span className="text-muted">Nenhum target</span>
        return (
          <div className="flex items-center gap-3 text-[12px]">
            <span className="inline-flex items-center gap-1.5">
              <ZoneSquare zone="done" />
              <span className="narrow font-semibold">{s.online}</span> online
            </span>
            <span className="inline-flex items-center gap-1.5 text-muted">
              <ZoneSquare zone="idle" />
              <span className="narrow font-semibold">{s.offline}</span> offline
            </span>
          </div>
        )
      }
    },
    {
      key: 'deploy',
      header: 'Estado da implantação',
      width: 190,
      render: (r) => {
        const s = deploymentGroupStats(r)
        return <StateLabel zone={s.deployZone}>{s.deployLabel}</StateLabel>
      }
    }
  ]

  const poolCols: Column<DeploymentPoolRef>[] = [
    {
      key: 'name',
      header: 'Pool',
      width: '45%',
      flex: true,
      sortValue: (r) => r.name,
      render: (r) => <span className="font-medium">{r.name}</span>
    },
    {
      key: 'size',
      header: 'Targets',
      width: 110,
      align: 'right',
      sortValue: (r) => r.size ?? 0,
      render: (r) => <span className="narrow font-semibold">{r.size ?? 0}</span>
    },
    {
      key: 'status',
      header: 'Projeto',
      width: 180,
      render: (r) => (projectPoolIds.has(r.id) ? <Badge>Disponível no projeto</Badge> : <span className="text-muted">Não provisionado</span>)
    },
    {
      key: 'action',
      header: '',
      width: 140,
      align: 'right',
      render: (r) => {
        const existing = groups.find((g) => g.pool?.id === r.id)
        if (existing) {
          return (
            <Button size="sm" onClick={() => navigate(`${base}/deploymentgroups/${existing.id}`)}>
              Abrir grupo
            </Button>
          )
        }
        return (
          <Button
            size="sm"
            variant="primary"
            loading={provisionPool.isPending && provisionPool.variables?.id === r.id}
            onClick={() => provisionPool.mutate(r)}
          >
            Provisionar
          </Button>
        )
      }
    }
  ]

  return (
    <>
      <PageHeader
        title="Deployment groups"
        subtitle={groupsQuery.data ? `${groups.length} grupo(s)` : undefined}
        actions={
          <>
            <Button variant="primary" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={() => setCreating(true)}>
              Novo
            </Button>
            <ExternalButton url={deploymentGroupsWebUrl(org, project)} label="Segurança" />
          </>
        }
      >
        <Tabs
          tabs={[
            { key: 'groups', label: 'Grupos', count: groupsQuery.data ? groups.length : undefined },
            { key: 'pools', label: 'Pools disponíveis', count: poolsQuery.data ? pools.length : undefined }
          ]}
          value={tab}
          onChange={setTab}
        />
      </PageHeader>

      {(tab === 'groups' ? groupsQuery.data && groups.length > 0 : poolsQuery.data && pools.length > 0) && (
        <Toolbar>
          <ToolbarSearch
            placeholder={tab === 'groups' ? 'Filtrar deployment groups' : 'Filtrar pools'}
            aria-label={tab === 'groups' ? 'Filtrar deployment groups' : 'Filtrar pools'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </Toolbar>
      )}

      {tab === 'groups' && (
        <>
          {groupsQuery.isLoading && <Loading label="Carregando deployment groups…" />}
          {groupsQuery.isError && <ErrorBox error={groupsQuery.error} onRetry={() => groupsQuery.refetch()} />}
          {groupsQuery.data && groups.length === 0 && (
            <Empty title="Nenhum deployment group neste projeto" icon={<AdoIcon name="Server" size={24} />}>
              <div className="mt-2">
                <Button variant="primary" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={() => setCreating(true)}>
                  Novo deployment group
                </Button>
              </div>
            </Empty>
          )}
          {groupsQuery.data && groups.length > 0 &&
            (shownGroups.length === 0 ? (
              <Empty title="Nenhum deployment group corresponde ao filtro" />
            ) : (
              <Table
                persistKey="pipelines.deploymentgroups"
                rows={shownGroups}
                columns={groupCols}
                rowKey={(r) => r.id}
                sort={sort}
                onSortChange={setSort}
                onRowClick={(r) => navigate(`${base}/deploymentgroups/${r.id}`)}
              />
            ))}
        </>
      )}

      {tab === 'pools' && (
        <>
          {poolsQuery.isLoading && <Loading label="Carregando pools disponíveis…" />}
          {poolsQuery.isError && <ErrorBox error={poolsQuery.error} onRetry={() => poolsQuery.refetch()} />}
          {provisionPool.isError && <ErrorBox error={provisionPool.error} />}
          {poolsQuery.data && pools.length === 0 && <Empty title="Nenhum pool de implantação disponível na organização" />}
          {poolsQuery.data && pools.length > 0 &&
            (shownPools.length === 0 ? (
              <Empty title="Nenhum pool corresponde ao filtro" />
            ) : (
              <Table
                persistKey="pipelines.deploymentgroups.pools"
                rows={shownPools}
                columns={poolCols}
                rowKey={(r) => r.id}
              />
            ))}
        </>
      )}

      {creating && (
        <CreateDeploymentGroupModal
          org={org}
          project={project}
          onClose={() => setCreating(false)}
          onCreated={(created) => {
            setCreating(false)
            navigate(`${base}/deploymentgroups/${created.id}`)
          }}
        />
      )}
    </>
  )
}

function CreateDeploymentGroupModal({
  org,
  project,
  onClose,
  onCreated
}: {
  org: string
  project: string
  onClose: () => void
  onCreated: (created: DeploymentGroup) => void
}) {
  const qc = useQueryClient()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')

  const createMut = useMutation({
    mutationFn: () =>
      ado<DeploymentGroup>({
        org,
        path: `${seg(project)}/_apis/distributedtask/deploymentgroups`,
        method: 'POST',
        body: { name: name.trim(), description: description.trim() || undefined }
      }),
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: [org, project, 'pipelines', 'deploymentgroups'] })
      onCreated(created)
    }
  })

  return (
    <Modal
      open
      onClose={onClose}
      title="Novo deployment group"
      width={480}
      footer={
        <>
          <Button onClick={onClose} disabled={createMut.isPending}>
            Cancelar
          </Button>
          <Button variant="primary" disabled={!name.trim()} loading={createMut.isPending} onClick={() => createMut.mutate()}>
            Criar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Nome">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Producao-Web" autoFocus />
        </Field>
        <Field label="Descrição">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Descrição opcional" />
        </Field>
        {createMut.isError && <ErrorBox className="mx-0 my-0" error={createMut.error} />}
      </div>
    </Modal>
  )
}
