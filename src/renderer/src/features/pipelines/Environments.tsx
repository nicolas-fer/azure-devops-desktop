// Environments: lista com a última implantação por zona e detalhe com abas (Recursos, Deployments, Aprovações e checks, Permissões de pipeline).
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Server, KeyRound } from 'lucide-react'
import { Button, Empty, ErrorBox, Input, Loading, PageHeader, StateLabel, Standings, Table, Tabs, TimeAgo, Toolbar, type Column, type Zone } from '@/components/ui'
import { useScope } from '@/lib/context'
import { pipelinesBase } from './lib'
import { useEnvLastRecords, useEnvRecords, useEnvironment, useEnvironments } from './queries'
import type { Environment } from './types'
import { ChecksPanel } from './envParts/ChecksPanel'
import { EnvMenu, NewEnvironmentModal } from './envParts/EnvModals'
import { DeploymentsTab, ResourcesTab } from './envParts/EnvTabs'
import { PipelinePermissions } from './envParts/PipelinePermissions'
import { ENV_LABEL, ZONE_ORDER, recZone } from './envParts/labels'
import { AdoIcon } from '@/components/AdoIcon'

export function EnvironmentsList() {
  const { org, project } = useScope()
  const base = pipelinesBase(org, project)
  const navigate = useNavigate()
  const envs = useEnvironments(org, project)
  const list = envs.data ?? []
  const last = useEnvLastRecords(
    org,
    project,
    list.map((e) => e.id)
  )
  const [zone, setZone] = useState<Zone | null>(null)
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)

  const rows = useMemo(
    () => list.map((e, i) => ({ env: e, rec: last[i]?.data ?? null, zone: recZone(last[i]?.data ?? null), loading: last[i]?.isLoading ?? false })),
    [list, last]
  )
  const counts = useMemo(() => {
    const c: Partial<Record<Zone, number>> = {}
    for (const r of rows) c[r.zone] = (c[r.zone] ?? 0) + 1
    return c
  }, [rows])
  const shown = rows.filter((r) => (!zone || r.zone === zone) && (!search.trim() || r.env.name.toLowerCase().includes(search.trim().toLowerCase())))

  type Row = (typeof rows)[number]
  const columns: Column<Row>[] = [
    {
      key: 'name',
      header: 'Environment',
      width: '32%',
      sortValue: (r) => r.env.name.toLowerCase(),
      render: (r) => (
        <div className="min-w-0">
          <div className="truncate font-medium">{r.env.name}</div>
          {r.env.description && <div className="truncate text-[12px] text-muted">{r.env.description}</div>}
        </div>
      )
    },
    {
      key: 'last',
      header: 'Última implantação',
      render: (r) =>
        r.loading ? (
          <span className="text-muted">…</span>
        ) : r.rec ? (
          <span className="block truncate">
            {r.rec.definition?.name ?? 'Pipeline'}
            {r.rec.stageName ? ` · ${r.rec.stageName}` : ''}
          </span>
        ) : (
          <span className="text-muted">—</span>
        )
    },
    {
      key: 'status',
      header: 'Status',
      width: 150,
      render: (r) => <StateLabel zone={r.zone}>{ENV_LABEL[r.zone]}</StateLabel>
    },
    {
      key: 'resources',
      header: 'Recursos',
      width: 100,
      align: 'right',
      sortValue: (r) => r.env.resources?.length ?? 0,
      render: (r) => <span className="narrow font-medium">{r.env.resources?.length ?? 0}</span>
    },
    {
      key: 'when',
      header: 'Modificado',
      width: 120,
      sortValue: (r) => r.env.lastModifiedOn ?? '',
      render: (r) => (
        <span className="text-[12px] text-muted">
          <TimeAgo date={r.env.lastModifiedOn} />
        </span>
      )
    },
    {
      key: 'menu',
      header: '',
      width: 44,
      render: (r) => <EnvMenu org={org} project={project} env={r.env} />
    }
  ]

  return (
    <>
      <PageHeader
        title="Environments"
        subtitle={envs.data ? `${list.length} environment(s)` : undefined}
        actions={
          <Button variant="primary" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={() => setCreating(true)}>
            Novo environment
          </Button>
        }
      />
      <Toolbar className="bg-bg">
        {envs.data && list.length > 0 && (
          <Standings
            items={ZONE_ORDER.filter((z) => counts[z]).map((z) => ({ key: z, label: ENV_LABEL[z], zone: z, count: counts[z]! }))}
            value={zone}
            onSelect={setZone}
          />
        )}
        <div className="flex-1" />
        <Input className="w-56" placeholder="Filtrar environments" value={search} onChange={(e) => setSearch(e.target.value)} />
      </Toolbar>
      {envs.isLoading && <Loading label="Carregando environments…" />}
      {envs.isError && <ErrorBox error={envs.error} onRetry={() => envs.refetch()} />}
      {envs.data && list.length === 0 && (
        <Empty title="Nenhum environment neste projeto" icon={<Server className="size-6" />}>
          Crie um environment para controlar implantações e aprovações.
        </Empty>
      )}
      {envs.data &&
        list.length > 0 &&
        (shown.length === 0 ? (
          <Empty title="Nenhum environment corresponde ao filtro" />
        ) : (
          <Table persistKey="pipelines.environments" rows={shown} columns={columns} rowKey={(r) => r.env.id} zone={(r) => r.zone} onRowClick={(r) => navigate(`${base}/environments/${r.env.id}`)} />
        ))}
      {creating && (
        <NewEnvironmentModal
          org={org}
          project={project}
          onClose={() => setCreating(false)}
          onCreated={(env, kind) => {
            setCreating(false)
            navigate(`${base}/environments/${env.id}${kind === 'vm' ? '?tab=resources&add=vm' : ''}`)
          }}
        />
      )}
    </>
  )
}

type EnvTab = 'resources' | 'deployments' | 'checks' | 'permissions'
const TAB_KEYS: EnvTab[] = ['resources', 'deployments', 'checks', 'permissions']

export function EnvironmentDetail() {
  const { environmentId } = useParams()
  const id = Number(environmentId)
  const { org, project } = useScope()
  const base = pipelinesBase(org, project)
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const env = useEnvironment(org, project, id)
  const records = useEnvRecords(org, project, id, 30)
  const tabParam = params.get('tab') as EnvTab | null
  const tab: EnvTab = tabParam && TAB_KEYS.includes(tabParam) ? tabParam : 'resources'
  const setTab = (t: EnvTab) => setParams({ tab: t }, { replace: true })

  if (env.isLoading) return <Loading label="Carregando environment…" />
  if (env.isError) return <ErrorBox error={env.error} onRetry={() => env.refetch()} />
  if (!env.data) return <Empty title="Environment não encontrado" />
  const e: Environment = env.data
  const latest = records.data?.[0] ?? null

  return (
    <>
      <PageHeader
        title={e.name}
        subtitle={e.description}
        breadcrumb={
          <>
            <Link className="hover:text-fg" to={base}>
              Pipelines
            </Link>
            <span>/</span>
            <Link className="hover:text-fg" to={`${base}/environments`}>
              Environments
            </Link>
          </>
        }
        actions={
          <>
            <StateLabel zone={recZone(latest)}>{ENV_LABEL[recZone(latest)]}</StateLabel>
            <EnvMenu
              org={org}
              project={project}
              env={e}
              onDeleted={() => navigate(`${base}/environments`)}
              extra={[
                { label: 'Aprovações e checks', icon: <AdoIcon name="Permissions" size={14} />, onClick: () => setTab('checks') },
                { label: 'Permissões de pipeline', icon: <KeyRound className="size-3.5" />, onClick: () => setTab('permissions') }
              ]}
            />
          </>
        }
      >
        <Tabs<EnvTab>
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'resources', label: 'Recursos', count: e.resources?.length ?? 0 },
            { key: 'deployments', label: 'Deployments' },
            { key: 'checks', label: 'Aprovações e checks' },
            { key: 'permissions', label: 'Permissões de pipeline' }
          ]}
        />
      </PageHeader>
      {tab === 'resources' && <ResourcesTab key={params.get('add') ?? 'x'} org={org} project={project} env={e} openAdd={params.get('add') === 'vm' ? 'vm' : null} />}
      {tab === 'deployments' && <DeploymentsTab org={org} project={project} envId={id} />}
      {tab === 'checks' && <ChecksPanel org={org} project={project} resourceType="environment" resourceId={id} />}
      {tab === 'permissions' && <PipelinePermissions org={org} project={project} resourceType="environment" resourceId={id} />}
    </>
  )
}
