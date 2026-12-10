import { AdoIcon } from '@/components/AdoIcon'
import { useState } from 'react'
import { Link, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ado, adoList, openExternal, seg, webUrl } from '@/lib/api'
import { useScope } from '@/lib/context'
import { Badge, Button, Empty, ErrorBox, Field, IconButton, Input, Loading, Modal, PageHeader, Section, Select, StateLabel, Table, Tabs } from '@/components/ui'
import { ConfirmTyped, errMsg, useProjectDetail } from './shared'
import { ChecksPanel } from './pipelineParts/checks'
import { SecurityPanel } from './pipelineParts/security'

interface Pool {
  id: number
  name: string
  isHosted?: boolean
  poolType?: string
  size?: number
  createdOn?: string
  autoProvision?: boolean
}
interface AgentQueue {
  id: number
  name: string
  pool: Pool
}
interface Agent {
  id: number
  name: string
  version?: string
  enabled?: boolean
  status?: string
  systemCapabilities?: Record<string, string>
  userCapabilities?: Record<string, string>
}
interface JobRequest {
  requestId: number
  agentName?: string
  definition?: { name?: string }
  queueTime?: string
  result?: string
}

const QUEUE_NS = 'a39371cf-0841-4c16-bbd3-276e341bc052'

export function Queues() {
  return (
    <Routes>
      <Route index element={<QueueList />} />
      <Route path=":queueId" element={<QueueDetail />} />
    </Routes>
  )
}

function QueueList() {
  const { org, project } = useScope()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const detail = useProjectDetail(org, project)
  const queues = useQuery({
    queryKey: ['ps', org, project, 'queues'],
    queryFn: () => adoList<AgentQueue>({ org, path: `${seg(project)}/_apis/distributedtask/queues` })
  })
  const pools = useQuery({
    queryKey: ['ps', org, 'pools'],
    queryFn: () => adoList<Pool>({ org, path: '_apis/distributedtask/pools' })
  })
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<'existing' | 'new'>('existing')
  const [poolId, setPoolId] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)

  const add = useMutation({
    mutationFn: async () => {
      let id = Number(poolId)
      let poolName = pools.data?.find((p) => p.id === id)?.name ?? name
      if (mode === 'new') {
        const created = await ado<Pool>({
          org,
          method: 'POST',
          path: '_apis/distributedtask/pools',
          body: { name, autoProvision: true, poolType: 'automation' }
        })
        id = created.id
        poolName = created.name
      }
      return ado({
        org,
        method: 'POST',
        path: `${seg(project)}/_apis/distributedtask/queues`,
        query: { authorizePipelines: true },
        body: { name: poolName, pool: { id }, projectId: detail.data?.id }
      })
    },
    onSuccess: () => {
      setOpen(false)
      setError(null)
      qc.invalidateQueries({ queryKey: ['ps', org, project, 'queues'] })
    },
    onError: (e) => setError(errMsg(e))
  })

  return (
    <>
      <PageHeader
        title="Agent pools"
        subtitle={queues.data ? `${queues.data.length} ${queues.data.length === 1 ? 'pool' : 'pools'}` : undefined}
        breadcrumb={<span>Configurações do projeto · {project}</span>}
      >
        <Button variant="primary" icon={<AdoIcon name="CalculatorAddition" size={16} className="size-3.5" />} onClick={() => { setError(null); setOpen(true) }}>
          Adicionar pool
        </Button>
      </PageHeader>
      <div className="flex flex-col gap-4 p-6">
        {queues.isLoading && <Loading />}
        {queues.isError && <ErrorBox error={queues.error} onRetry={() => queues.refetch()} />}
        {queues.data && queues.data.length === 0 && <Empty title="Nenhum pool de agentes neste projeto" />}
        {queues.data && queues.data.length > 0 && (
          <Section title="Pools">
            <Table
              persistKey="projectSettings.queues"
              rows={queues.data}
              rowKey={(q) => q.id}
              onRowClick={(q) => navigate(String(q.id))}
              columns={[
                { key: 'name', header: 'Fila', render: (q) => <span className="font-semibold">{q.name}</span>, sortValue: (q) => q.name },
                { key: 'pool', header: 'Pool de agentes', render: (q) => <span>{q.pool?.name ?? '—'}</span> },
                {
                  key: 'kind',
                  header: 'Tipo',
                  render: (q) => (q.pool?.isHosted ? <Badge>Hospedado pela Microsoft</Badge> : <Badge>Autogerenciado</Badge>)
                },
                { key: 'size', header: 'Agentes', align: 'right', render: (q) => <span className="narrow">{q.pool?.size ?? '—'}</span> }
              ]}
            />
          </Section>
        )}
      </div>
      <Modal
        open={open}
        title="Adicionar pool"
        onClose={() => !add.isPending && setOpen(false)}
        footer={
          <>
            <Button onClick={() => setOpen(false)} disabled={add.isPending}>Cancelar</Button>
            <Button variant="primary" loading={add.isPending} disabled={mode === 'new' ? !name.trim() : !poolId} onClick={() => add.mutate()}>
              Adicionar
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Field label="Origem">
            <Select value={mode} onChange={(e) => setMode(e.target.value as 'existing' | 'new')}>
              <option value="existing">Pool existente da organização</option>
              <option value="new">Novo pool</option>
            </Select>
          </Field>
          {mode === 'existing' ? (
            <Field label="Pool">
              <Select className="w-full" value={poolId} onChange={(e) => setPoolId(e.target.value)}>
                <option value="">Selecione</option>
                {(pools.data ?? []).map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </Select>
            </Field>
          ) : (
            <Field label="Nome do pool">
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
          )}
          {error && <ErrorBox error={error} />}
        </div>
      </Modal>
    </>
  )
}

function QueueDetail() {
  const { queueId = '' } = useParams()
  const { org, project } = useScope()
  const qc = useQueryClient()
  const [tab, setTab] = useState<'jobs' | 'agents' | 'details' | 'security' | 'checks'>('jobs')
  const queue = useQuery({
    queryKey: ['ps', org, project, 'queue', queueId],
    queryFn: () => ado<AgentQueue>({ org, path: `${seg(project)}/_apis/distributedtask/queues/${seg(queueId)}` })
  })
  const poolId = queue.data?.pool?.id
  const jobs = useQuery({
    queryKey: ['ps', org, 'jobs', poolId],
    enabled: !!poolId && tab === 'jobs',
    queryFn: () => adoList<JobRequest>({ org, path: `_apis/distributedtask/pools/${poolId}/jobrequests` })
  })
  const agents = useQuery({
    queryKey: ['ps', org, 'agents', poolId],
    enabled: !!poolId && (tab === 'agents' || tab === 'details'),
    queryFn: () => adoList<Agent>({ org, path: `_apis/distributedtask/pools/${poolId}/agents`, query: { includeCapabilities: true } })
  })
  const [drop, setDrop] = useState<Agent | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [caps, setCaps] = useState<string>('')

  const patchAgent = useMutation({
    mutationFn: (body: Partial<Agent> & { id: number }) =>
      ado({ org, method: 'PATCH', path: `_apis/distributedtask/pools/${poolId}/agents/${body.id}`, body }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ps', org, 'agents', poolId] }),
    onError: (e) => setError(errMsg(e))
  })
  const remove = useMutation({
    mutationFn: (a: Agent) => ado({ org, method: 'DELETE', path: `_apis/distributedtask/pools/${poolId}/agents/${a.id}` }),
    onSuccess: () => {
      setDrop(null)
      qc.invalidateQueries({ queryKey: ['ps', org, 'agents', poolId] })
    },
    onError: (e) => setError(errMsg(e))
  })

  const portal = `${seg(project)}/_settings/agentqueues?queueId=${queueId}&view=${tab}`

  return (
    <>
      <PageHeader title={queue.data?.name ?? 'Pool'} breadcrumb={<Link to="..">Agent pools</Link>}>
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'jobs', label: 'Jobs' },
            { key: 'agents', label: 'Agentes' },
            { key: 'details', label: 'Detalhes' },
            { key: 'security', label: 'Segurança' },
            { key: 'checks', label: 'Aprovações e checks' }
          ]}
        />
      </PageHeader>
      <div className="flex flex-col gap-4 p-6">
        {queue.isLoading && <Loading />}
        {queue.isError && <ErrorBox error={queue.error} onRetry={() => queue.refetch()} />}
        {error && <ErrorBox error={error} />}
        {tab === 'jobs' && (
          <>
            {jobs.isLoading && <Loading />}
            {jobs.isError && <ErrorBox error={jobs.error} onRetry={() => jobs.refetch()} />}
            {jobs.data && jobs.data.length === 0 && <Empty title="Nenhum job recente" />}
            {jobs.data && jobs.data.length > 0 && (
              <Section title="Jobs">
                <Table
                  persistKey="projectSettings.queue.jobs"
                  rows={jobs.data}
                  rowKey={(j) => j.requestId}
                  columns={[
                    { key: 'def', header: 'Pipeline', render: (j) => j.definition?.name ?? '—' },
                    { key: 'agent', header: 'Agente', render: (j) => j.agentName ?? '—' },
                    { key: 'time', header: 'Enfileirado', render: (j) => j.queueTime ?? '—' },
                    { key: 'result', header: 'Resultado', render: (j) => j.result ?? '—' }
                  ]}
                />
              </Section>
            )}
          </>
        )}
        {tab === 'agents' && (
          <>
            {agents.isLoading && <Loading />}
            {agents.data && agents.data.length === 0 && <Empty title="Nenhum agente neste pool" />}
            {agents.data && agents.data.length > 0 && (
              <Section title="Agentes">
                <Table
                  persistKey="projectSettings.queue.agents"
                  rows={agents.data}
                  rowKey={(a) => a.id}
                  columns={[
                    { key: 'name', header: 'Agente', render: (a) => <span className="font-semibold">{a.name}</span> },
                    {
                      key: 'state',
                      header: 'Estado',
                      render: (a) => (a.status === 'online' ? <StateLabel zone="done">Online</StateLabel> : <StateLabel zone="idle">{a.status ?? 'offline'}</StateLabel>)
                    },
                    {
                      key: 'en',
                      header: 'Habilitado',
                      render: (a) => (
                        <Button size="sm" onClick={() => patchAgent.mutate({ id: a.id, enabled: !a.enabled })}>
                          {a.enabled === false ? 'Habilitar' : 'Desabilitar'}
                        </Button>
                      )
                    },
                    {
                      key: 'caps',
                      header: 'Capabilities',
                      render: (a) => (
                        <span className="text-[12px] text-muted">
                          {Object.keys({ ...a.systemCapabilities, ...a.userCapabilities }).length}
                        </span>
                      )
                    },
                    {
                      key: 'act',
                      header: '',
                      align: 'right',
                      render: (a) => (
                        <IconButton title="Excluir agente" onClick={() => setDrop(a)}>
                          <AdoIcon name="Delete" size={16} className="size-3.5" />
                        </IconButton>
                      )
                    }
                  ]}
                />
              </Section>
            )}
            {agents.data?.[0] && (
              <Section title="Capabilities do primeiro agente selecionado na lista">
                <pre className="max-h-48 overflow-auto p-3 text-[12px]">
                  {JSON.stringify({ ...agents.data[0].systemCapabilities, ...agents.data[0].userCapabilities }, null, 2)}
                </pre>
                <div className="flex gap-2 p-3">
                  <Input
                    placeholder="chave=valor, chave2=valor2"
                    value={caps}
                    onChange={(e) => setCaps(e.target.value)}
                  />
                  <Button
                    onClick={() => {
                      const userCapabilities: Record<string, string> = {}
                      caps.split(',').forEach((pair) => {
                        const [k, ...rest] = pair.split('=')
                        if (k?.trim()) userCapabilities[k.trim()] = rest.join('=').trim()
                      })
                      patchAgent.mutate({ id: agents.data![0].id, userCapabilities })
                    }}
                  >
                    Salvar capabilities de usuário
                  </Button>
                </div>
              </Section>
            )}
          </>
        )}
        {tab === 'details' && queue.data && (
          <Section
            title="Detalhes"
            actions={<Button size="sm" onClick={() => openExternal(webUrl(org, portal))}>Abrir no portal</Button>}
          >
            <dl className="grid grid-cols-[12rem_1fr] gap-2 p-3 text-sm">
              <dt className="text-muted">Nome</dt><dd>{queue.data.pool?.name}</dd>
              <dt className="text-muted">Tipo</dt><dd>{queue.data.pool?.isHosted ? 'Hospedado' : 'Autogerenciado'}</dd>
              <dt className="text-muted">Agentes</dt><dd>{queue.data.pool?.size ?? agents.data?.length ?? '—'}</dd>
              <dt className="text-muted">Criado em</dt><dd>{queue.data.pool?.createdOn ?? '—'}</dd>
            </dl>
          </Section>
        )}
        {tab === 'security' && (
          <SecurityPanel org={org} namespaceId={QUEUE_NS} tokenPrefix={`${queue.data?.pool?.id ?? queueId}`} portalPath={portal} title="Permissões de pipeline" />
        )}
        {tab === 'checks' && poolId != null && (
          <ChecksPanel org={org} project={project} resourceType="queue" resourceId={String(poolId)} portalPath={portal} />
        )}
      </div>
      {drop && (
        <ConfirmTyped
          open
          title="Excluir agente"
          expected={drop.name}
          confirmLabel="Excluir"
          busy={remove.isPending}
          error={error}
          onConfirm={() => remove.mutate(drop)}
          onClose={() => setDrop(null)}
        >
          O agente <b>{drop.name}</b> será removido do pool.
        </ConfirmTyped>
      )}
    </>
  )
}
