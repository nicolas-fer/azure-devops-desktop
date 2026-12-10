import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ado, adoList, seg } from '@/lib/api'
import { useScope } from '@/lib/context'
import { Button, Empty, ErrorBox, Field, Input, Loading, Modal, PageHeader, Section, StateLabel, Table, Tabs } from '@/components/ui'
import type { Agent, AgentPool } from './types'

export function DeploymentHome() {
  const { org } = useScope()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const pools = useQuery({
    queryKey: ['os', org, 'deployment-pools'],
    enabled: !!org,
    queryFn: () => adoList<AgentPool>({ org, path: '_apis/distributedtask/pools', query: { poolType: 'deployment' } })
  })
  const shown = (pools.data ?? []).filter((p) => p.poolType === 'deployment')

  const create = useMutation({
    mutationFn: () => ado({ org, method: 'POST', path: '_apis/distributedtask/pools', body: { name: name.trim(), poolType: 'deployment', autoProvision: true } }),
    onSuccess: () => {
      setOpen(false)
      setName('')
      qc.invalidateQueries({ queryKey: ['os', org, 'deployment-pools'] })
    },
    onError: (e: Error) => setError(e.message)
  })

  return (
    <>
      <PageHeader
        title="Deployment pools"
        subtitle={pools.data ? `${shown.length} pools` : undefined}
        actions={
          <Button variant="primary" onClick={() => { setError(null); setOpen(true) }}>
            Novo
          </Button>
        }
      />
      <div className="flex flex-col gap-4 p-6">
        {error && <ErrorBox error={error} />}
        {pools.isLoading && <Loading />}
        {pools.isError && <ErrorBox error={pools.error} onRetry={() => pools.refetch()} />}
        {pools.data &&
          (shown.length === 0 ? (
            <Empty title="Nenhum deployment pool" />
          ) : (
            <Section title="Pools">
              <Table
                persistKey="orgSettings.deploymentpools"
                rows={shown}
                rowKey={(p) => p.id}
                onRowClick={(p) => navigate(String(p.id))}
                columns={[
                  { key: 'name', header: 'Nome', render: (p) => <span className="font-semibold">{p.name}</span>, sortValue: (p) => p.name },
                  { key: 'online', header: 'Online', align: 'right', render: (p) => <OnlineCount org={org} poolId={p.id} kind="online" /> },
                  { key: 'offline', header: 'Offline', align: 'right', render: (p) => <OnlineCount org={org} poolId={p.id} kind="offline" /> },
                  { key: 'projects', header: 'Projetos', render: (p) => <PoolProjects org={org} poolId={p.id} compact /> }
                ]}
              />
            </Section>
          ))}
      </div>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Novo deployment pool"
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Cancelar</Button>
            <Button variant="primary" loading={create.isPending} disabled={!name.trim()} onClick={() => create.mutate()}>
              Criar
            </Button>
          </>
        }
      >
        <Field label="Nome">
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
      </Modal>
    </>
  )
}

function OnlineCount({ org, poolId, kind }: { org: string; poolId: number; kind: 'online' | 'offline' }) {
  const q = useQuery({
    queryKey: ['os', org, 'pool-agents', String(poolId)],
    queryFn: () => adoList<Agent>({ org, path: `_apis/distributedtask/pools/${poolId}/agents` }),
    staleTime: 30_000
  })
  if (!q.data) return <span className="narrow">…</span>
  const n = q.data.filter((a) => (kind === 'online' ? a.status === 'online' : a.status !== 'online')).length
  return <span className="narrow">{n}</span>
}

function PoolProjects({ org, poolId, compact }: { org: string; poolId: number; compact?: boolean }) {
  const q = useQuery({
    queryKey: ['os', org, 'pool-projects', poolId],
    queryFn: () =>
      adoList<{ name: string; id: string }>({ org, path: `_apis/distributedtask/pools/${poolId}/projects` }).catch(() => [] as { name: string; id: string }[])
  })
  if (compact) return <span className="text-muted">{q.data ? 'ver detalhe' : '…'}</span>
  if (!q.data?.length) return <Empty title="Nenhum projeto listado para este pool" />
  return (
    <Section title="Projetos">
      <Table
        persistKey="orgSettings.deployment.projects"
        rows={q.data}
        rowKey={(p) => p.id}
        columns={[{ key: 'name', header: 'Projeto', render: (p) => <span className="font-semibold">{p.name}</span>, sortValue: (p) => p.name }]}
      />
    </Section>
  )
}

export function DeploymentRoutes() {
  const { '*': rest } = useParams()
  const id = (rest ?? '').split('/').filter(Boolean)[0]
  if (id) return <DeploymentDetail poolId={id} />
  return <DeploymentHome />
}

function DeploymentDetail({ poolId }: { poolId: string }) {
  const { org } = useScope()
  const [tab, setTab] = useState<'targets' | 'projects'>('targets')
  const pool = useQuery({
    queryKey: ['os', org, 'pool', poolId],
    enabled: !!org,
    queryFn: () => ado<AgentPool>({ org, path: `_apis/distributedtask/pools/${seg(poolId)}` })
  })
  const agents = useQuery({
    queryKey: ['os', org, 'pool-agents', poolId],
    enabled: !!org,
    queryFn: () => adoList<Agent>({ org, path: `_apis/distributedtask/pools/${seg(poolId)}/agents` })
  })
  return (
    <>
      <PageHeader variant="entity" title={pool.data?.name ?? 'Deployment pool'} breadcrumb={<Link to="..">Deployment pools</Link>}>
        <Tabs
          tabs={[
            { key: 'targets', label: 'Targets' },
            { key: 'projects', label: 'Projetos' }
          ]}
          value={tab}
          onChange={setTab}
        />
      </PageHeader>
      <div className="flex flex-col gap-4 p-6">
        {pool.isLoading && <Loading />}
        {tab === 'targets' && (
          <>
            {agents.isLoading && <Loading />}
            {agents.isError && <ErrorBox error={agents.error} onRetry={() => agents.refetch()} />}
            {agents.data &&
              (agents.data.length === 0 ? (
                <Empty title="Nenhum target" />
              ) : (
                <Section title="Targets">
                  <Table
                    persistKey="orgSettings.deployment.targets"
                    rows={agents.data}
                    rowKey={(a) => a.id}
                    columns={[
                      { key: 'name', header: 'Target', render: (a) => <span className="font-semibold">{a.name}</span>, sortValue: (a) => a.name },
                      {
                        key: 'status',
                        header: 'Status',
                        render: (a) => (a.status === 'online' ? <StateLabel zone="done">Online</StateLabel> : <StateLabel zone="idle">Offline</StateLabel>)
                      },
                      { key: 'ver', header: 'Versão', render: (a) => <span className="text-muted">{a.version ?? '—'}</span> }
                    ]}
                  />
                </Section>
              ))}
          </>
        )}
        {tab === 'projects' && <PoolProjects org={org} poolId={Number(poolId)} />}
      </div>
    </>
  )
}
