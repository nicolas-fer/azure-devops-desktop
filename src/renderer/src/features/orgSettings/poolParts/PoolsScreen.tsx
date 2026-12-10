import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ado, adoList, openExternal, seg, webUrl } from '@/lib/api'
import { useScope } from '@/lib/context'
import { Badge, Button, Empty, ErrorBox, Field, Input, Loading, Modal, PageHeader, Section, StateLabel, Table, Tabs, Textarea, formatDuration } from '@/components/ui'
import type { Agent, AgentPool, JobRequest } from './types'

const AGENT_STEPS = {
  windows: `1. Baixe o agente em https://download.agent.dev.azure.com/agent/ (Windows x64).\n2. Extraia para C:\\agent.\n3. No PowerShell:\n   .\\config.cmd --url https://dev.azure.com/SUA-ORG --auth pat --token SEU-PAT --pool NOME-DO-POOL --agent $env:COMPUTERNAME\n4. .\\run.cmd`,
  linux: `1. Baixe o agente (Linux x64) em https://download.agent.dev.azure.com/agent/.\n2. mkdir ~/agent && cd ~/agent && tar zxvf ~/Downloads/vsts-agent-linux-x64.tar.gz\n3. ./config.sh --url https://dev.azure.com/SUA-ORG --auth pat --token SEU-PAT --pool NOME-DO-POOL --agent $(hostname)\n4. ./run.sh`,
  mac: `1. Baixe o agente (macOS) em https://download.agent.dev.azure.com/agent/.\n2. mkdir ~/agent && cd ~/agent && tar zxvf ~/Downloads/vsts-agent-osx-x64.tar.gz\n3. ./config.sh --url https://dev.azure.com/SUA-ORG --auth pat --token SEU-PAT --pool NOME-DO-POOL --agent $(hostname)\n4. ./run.sh`
}

export function PoolsHome() {
  const { org } = useScope()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [agentOpen, setAgentOpen] = useState(false)
  const [name, setName] = useState('')
  const [grant, setGrant] = useState(true)
  const [provision, setProvision] = useState(false)
  const [os, setOs] = useState<keyof typeof AGENT_STEPS>('windows')
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const pools = useQuery({
    queryKey: ['os', org, 'pools'],
    enabled: !!org,
    queryFn: () => adoList<AgentPool>({ org, path: '_apis/distributedtask/pools' })
  })
  const shown = (pools.data ?? []).filter((p) => (p.poolType ?? 'automation') !== 'deployment')

  const create = useMutation({
    mutationFn: () =>
      ado({
        org,
        method: 'POST',
        path: '_apis/distributedtask/pools',
        body: { name: name.trim(), autoProvision: grant, autoSize: provision, poolType: 'automation' }
      }),
    onSuccess: () => {
      setOpen(false)
      setName('')
      qc.invalidateQueries({ queryKey: ['os', org, 'pools'] })
    },
    onError: (e: Error) => setError(e.message)
  })

  return (
    <>
      <PageHeader
        title="Agent pools"
        subtitle={pools.data ? `${shown.length} pools` : undefined}
        actions={
          <>
            <Button onClick={() => setAgentOpen(true)}>Novo agente</Button>
            <Button variant="primary" onClick={() => { setError(null); setOpen(true) }}>
              Adicionar pool
            </Button>
          </>
        }
      />
      <div className="flex flex-col gap-4 p-6">
        {error && <ErrorBox error={error} />}
        {pools.isLoading && <Loading />}
        {pools.isError && <ErrorBox error={pools.error} onRetry={() => pools.refetch()} />}
        {pools.data &&
          (shown.length === 0 ? (
            <Empty title="Nenhum pool de agentes" />
          ) : (
            <Section title="Pools">
              <Table
                persistKey="orgSettings.pools"
                rows={shown}
                rowKey={(p) => p.id}
                onRowClick={(p) => navigate(String(p.id))}
                columns={[
                  { key: 'name', header: 'Pool', render: (p) => <span className="font-semibold">{p.name}</span>, sortValue: (p) => p.name },
                  { key: 'kind', header: 'Tipo', render: (p) => <Badge>{p.isHosted ? 'Hospedado pela Microsoft' : 'Autogerenciado'}</Badge> },
                  { key: 'size', header: 'Agentes', align: 'right', render: (p) => <span className="narrow">{p.size ?? '—'}</span> }
                ]}
              />
            </Section>
          ))}
      </div>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Adicionar pool"
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Cancelar</Button>
            <Button variant="primary" loading={create.isPending} disabled={!name.trim()} onClick={() => create.mutate()}>
              Criar
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Field label="Nome">
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={grant} onChange={(e) => setGrant(e.target.checked)} />
            Conceder acesso a todos os pipelines
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={provision} onChange={(e) => setProvision(e.target.checked)} />
            Provisionar nos projetos
          </label>
        </div>
      </Modal>
      <Modal open={agentOpen} onClose={() => setAgentOpen(false)} title="Novo agente" width={640}>
        <div className="flex flex-col gap-3">
          <Tabs
            tabs={[
              { key: 'windows', label: 'Windows' },
              { key: 'linux', label: 'Linux' },
              { key: 'mac', label: 'macOS' }
            ]}
            value={os}
            onChange={setOs}
          />
          <Textarea readOnly rows={8} value={AGENT_STEPS[os]} />
          <Button
            onClick={() => {
              void navigator.clipboard.writeText(AGENT_STEPS[os]).then(() => setCopied(true))
            }}
          >
            {copied ? 'Copiado' : 'Copiar'}
          </Button>
          <p className="text-[12px] text-muted">Substitua SUA-ORG, SEU-PAT e NOME-DO-POOL. O PAT não é gravado pelo app.</p>
        </div>
      </Modal>
    </>
  )
}

export function PoolRoutes() {
  const { '*': rest } = useParams()
  const id = (rest ?? '').split('/').filter(Boolean)[0]
  if (id) return <PoolDetail poolId={id} />
  return <PoolsHome />
}

function PoolDetail({ poolId }: { poolId: string }) {
  const { org } = useScope()
  const qc = useQueryClient()
  const [tab, setTab] = useState<'jobs' | 'agents' | 'details' | 'settings' | 'analytics'>('jobs')
  const [error, setError] = useState<string | null>(null)
  const [capOpen, setCapOpen] = useState<Agent | null>(null)
  const [capKey, setCapKey] = useState('')
  const [capValue, setCapValue] = useState('')

  const pool = useQuery({
    queryKey: ['os', org, 'pool', poolId],
    enabled: !!org,
    queryFn: () => ado<AgentPool>({ org, path: `_apis/distributedtask/pools/${seg(poolId)}` })
  })
  const jobs = useQuery({
    queryKey: ['os', org, 'pool-jobs', poolId],
    enabled: !!org && tab === 'jobs',
    queryFn: () => adoList<JobRequest>({ org, path: `_apis/distributedtask/pools/${seg(poolId)}/jobrequests` })
  })
  const agents = useQuery({
    queryKey: ['os', org, 'pool-agents', poolId],
    enabled: !!org && (tab === 'agents' || tab === 'jobs'),
    queryFn: () => adoList<Agent>({ org, path: `_apis/distributedtask/pools/${seg(poolId)}/agents`, query: { includeCapabilities: true } })
  })

  const invalidateAgents = () => qc.invalidateQueries({ queryKey: ['os', org, 'pool-agents', poolId] })

  const patchAgent = useMutation({
    mutationFn: (body: Partial<Agent> & { id: number }) =>
      ado({
        org,
        method: 'PATCH',
        contentType: 'application/json',
        path: `_apis/distributedtask/pools/${seg(poolId)}/agents/${body.id}`,
        body
      }),
    onSuccess: () => {
      setCapOpen(null)
      invalidateAgents()
    },
    onError: (e: Error) => setError(e.message)
  })

  const removeAgent = useMutation({
    mutationFn: (id: number) => ado({ org, method: 'DELETE', path: `_apis/distributedtask/pools/${seg(poolId)}/agents/${id}` }),
    onSuccess: invalidateAgents,
    onError: (e: Error) => setError(e.message)
  })

  const saveSettings = useMutation({
    mutationFn: (autoProvision: boolean) =>
      ado({
        org,
        method: 'PATCH',
        contentType: 'application/json',
        path: `_apis/distributedtask/pools/${seg(poolId)}`,
        body: { id: Number(poolId), autoProvision }
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['os', org, 'pool', poolId] }),
    onError: (e: Error) => setError(e.message)
  })

  const running = useMemo(() => (jobs.data ?? []).filter((j) => !j.finishTime), [jobs.data])

  return (
    <>
      <PageHeader variant="entity" title={pool.data?.name ?? 'Pool'} breadcrumb={<Link to="..">Agent pools</Link>}>
        <Tabs
          tabs={[
            { key: 'jobs', label: 'Jobs' },
            { key: 'agents', label: 'Agentes' },
            { key: 'details', label: 'Detalhes' },
            { key: 'settings', label: 'Configurações' },
            { key: 'analytics', label: 'Analytics' }
          ]}
          value={tab}
          onChange={setTab}
        />
      </PageHeader>
      <div className="flex flex-col gap-4 p-6">
        {error && <ErrorBox error={error} />}
        {pool.isLoading && <Loading />}
        {tab === 'jobs' && (
          <>
            {jobs.isLoading && <Loading />}
            {jobs.isError && <ErrorBox error={jobs.error} onRetry={() => jobs.refetch()} />}
            {jobs.data && (
              <Section title="Jobs">
                <Table
                  persistKey="orgSettings.pools.jobs"
                  rows={running.length ? running : jobs.data.slice(0, 50)}
                  rowKey={(j) => j.requestId}
                  columns={[
                    { key: 'pipe', header: 'Pipeline', render: (j) => <span className="font-semibold">{j.definition?.name ?? j.owner?.name ?? '—'}</span> },
                    { key: 'agent', header: 'Agente', render: (j) => j.reservedAgent?.name ?? '—' },
                    {
                      key: 'dur',
                      header: 'Duração',
                      render: (j) => formatDuration(j.assignTime ?? j.queueTime, j.finishTime ?? new Date().toISOString())
                    }
                  ]}
                />
              </Section>
            )}
          </>
        )}
        {tab === 'agents' && (
          <>
            {agents.isLoading && <Loading />}
            {agents.isError && <ErrorBox error={agents.error} onRetry={() => agents.refetch()} />}
            {agents.data &&
              (agents.data.length === 0 ? (
                <Empty title="Nenhum agente neste pool" />
              ) : (
                <Section title="Agentes">
                  <Table
                    persistKey="orgSettings.pools.agents"
                    rows={agents.data}
                    rowKey={(a) => a.id}
                    columns={[
                      { key: 'name', header: 'Agente', render: (a) => <span className="font-semibold">{a.name}</span>, sortValue: (a) => a.name },
                      {
                        key: 'status',
                        header: 'Status',
                        render: (a) => (a.status === 'online' ? <StateLabel zone="done">Online</StateLabel> : <StateLabel zone="idle">Offline</StateLabel>)
                      },
                      { key: 'enabled', header: 'Habilitado', render: (a) => (a.enabled ? <Badge>Sim</Badge> : <span className="text-muted">Não</span>) },
                      { key: 'ver', header: 'Versão', render: (a) => <span className="narrow text-muted">{a.version ?? '—'}</span> },
                      {
                        key: 'last',
                        header: 'Último job',
                        render: (a) => <span className="text-muted">{a.assignedRequest?.requestId ? `#${a.assignedRequest.requestId}` : '—'}</span>
                      },
                      {
                        key: 'act',
                        header: '',
                        width: 280,
                        render: (a) => (
                          <div className="flex gap-1">
                            <Button size="sm" onClick={() => patchAgent.mutate({ id: a.id, enabled: !a.enabled, userCapabilities: a.userCapabilities })}>
                              {a.enabled ? 'Desabilitar' : 'Habilitar'}
                            </Button>
                            <Button size="sm" onClick={() => { setCapKey(''); setCapValue(''); setCapOpen(a) }}>
                              Capability
                            </Button>
                            <Button
                              size="sm"
                              variant="danger"
                              onClick={() => {
                                if (window.confirm(`Excluir o agente ${a.name}?`)) removeAgent.mutate(a.id)
                              }}
                            >
                              Excluir
                            </Button>
                          </div>
                        )
                      }
                    ]}
                  />
                </Section>
              ))}
            {agents.data?.map((a) => (
              <Section key={a.id} title={`Capabilities · ${a.name}`}>
                <div className="grid gap-4 p-3 md:grid-cols-2">
                  <CapList title="Sistema" caps={a.systemCapabilities} />
                  <CapList title="Usuário" caps={a.userCapabilities} />
                </div>
              </Section>
            ))}
          </>
        )}
        {tab === 'details' && pool.data && (
          <Section title="Detalhes">
            <dl className="grid gap-2 p-3 text-sm">
              <div><dt className="text-muted">Nome</dt><dd>{pool.data.name}</dd></div>
              <div><dt className="text-muted">Tipo</dt><dd>{pool.data.isHosted ? 'Hospedado pela Microsoft' : 'Autogerenciado'}</dd></div>
              <div><dt className="text-muted">Agentes</dt><dd>{pool.data.size ?? '—'}</dd></div>
              <div><dt className="text-muted">Criado em</dt><dd>{pool.data.createdOn ?? '—'}</dd></div>
              <div><dt className="text-muted">Dono</dt><dd>{pool.data.owner?.displayName ?? '—'}</dd></div>
            </dl>
          </Section>
        )}
        {tab === 'settings' && pool.data && (
          <Section title="Configurações">
            <div className="flex flex-col gap-3 p-3">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={!!pool.data.autoProvision}
                  onChange={(e) => saveSettings.mutate(e.target.checked)}
                />
                Conceder acesso a todos os pipelines
              </label>
              <p className="text-[12px] text-muted">Atualização automática do agente: {pool.data.autoUpdate ? 'ligada' : 'desligada'}.</p>
            </div>
          </Section>
        )}
        {tab === 'analytics' && (
          <Empty title="O Analytics do pool abre no portal">
            <Button className="mt-3" onClick={() => openExternal(webUrl(org, `_settings/agentpools?poolId=${poolId}&view=analytics`))}>
              Abrir no portal
            </Button>
          </Empty>
        )}
      </div>
      <Modal
        open={!!capOpen}
        onClose={() => setCapOpen(null)}
        title="Adicionar capability de usuário"
        footer={
          <>
            <Button onClick={() => setCapOpen(null)}>Cancelar</Button>
            <Button
              variant="primary"
              loading={patchAgent.isPending}
              disabled={!capKey.trim() || !capOpen}
              onClick={() =>
                capOpen &&
                patchAgent.mutate({
                  id: capOpen.id,
                  enabled: capOpen.enabled,
                  userCapabilities: { ...(capOpen.userCapabilities ?? {}), [capKey.trim()]: capValue }
                })
              }
            >
              Adicionar
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Field label="Nome"><Input value={capKey} onChange={(e) => setCapKey(e.target.value)} /></Field>
          <Field label="Valor"><Input value={capValue} onChange={(e) => setCapValue(e.target.value)} /></Field>
        </div>
      </Modal>
    </>
  )
}

function CapList({ title, caps }: { title: string; caps?: Record<string, string> }) {
  const entries = Object.entries(caps ?? {})
  return (
    <div>
      <div className="mb-1 text-[12px] font-semibold">{title}</div>
      {entries.length === 0 ? (
        <p className="text-[12px] text-muted">Nenhuma.</p>
      ) : (
        <ul className="text-sm">
          {entries.map(([k, v]) => (
            <li key={k} className="flex gap-2 border-t border-border py-1">
              <span className="font-medium">{k}</span>
              <span className="text-muted">{v}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
