import { AdoIcon } from '@/components/AdoIcon'
import { useMemo, useState } from 'react'
import { Link, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ado, seg, webUrl } from '@/lib/api'
import { isMe, useMe, useScope } from '@/lib/context'
import { Button, Empty, ErrorBox, ExternalButton, Field, IconButton, Input, Loading, MineToggle, Modal, PageHeader, Person, Section, Select, StateLabel, Table, Tabs, Standings, type Zone } from '@/components/ui'
import { ConfirmTyped, errMsg, useProjectDetail } from './shared'
import { DynamicInputs, type InputDescriptor } from './pipelineParts/inputs'
import { ChecksPanel } from './pipelineParts/checks'
import { SecurityPanel } from './pipelineParts/security'

interface ServiceEndpoint {
  id: string
  name: string
  type: string
  url?: string
  description?: string
  isReady?: boolean
  isShared?: boolean
  createdBy?: { displayName: string; id: string; uniqueName?: string }
  authorization?: { scheme?: string; parameters?: Record<string, string> }
  data?: Record<string, string>
  serviceEndpointProjectReferences?: { name?: string; projectReference?: { id?: string; name?: string } }[]
}

interface EndpointType {
  name: string
  displayName?: string
  description?: string
  inputDescriptors?: InputDescriptor[]
  authenticationSchemes?: { scheme?: string; displayName?: string; inputDescriptors?: InputDescriptor[] }[]
}

interface Usage {
  data?: { definition?: { name?: string }; planType?: string; owner?: { displayName?: string } }
  result?: string
  startTime?: string
}

const ENDPOINT_NS = '49b48001-ca20-4adc-8111-5b60c903a50c'

const readyInfo = (e: ServiceEndpoint): { label: string; zone: Zone } =>
  e.isReady === true ? { label: 'Pronta', zone: 'done' } : e.isReady === false ? { label: 'Não pronta', zone: 'fail' } : { label: 'Desconhecido', zone: 'idle' }

export function Services() {
  return (
    <Routes>
      <Route index element={<ServiceList />} />
      <Route path=":endpointId" element={<ServiceDetail />} />
    </Routes>
  )
}

function ServiceList() {
  const { org, project } = useScope()
  const navigate = useNavigate()
  const me = useMe(org)
  const detail = useProjectDetail(org, project)
  const endpoints = useQuery({
    queryKey: ['ps', org, project, 'endpoints'],
    queryFn: () => ado<{ value: ServiceEndpoint[] }>({ org, path: `${seg(project)}/_apis/serviceendpoint/endpoints`, apiVersion: '7.1-preview.4' }).then((d) => d.value ?? [])
  })
  const types = useQuery({
    queryKey: ['ps', org, 'endpoint-types'],
    queryFn: () => ado<{ value: EndpointType[] }>({ org, path: '_apis/serviceendpoint/types', apiVersion: '7.1-preview.1' }).then((d) => d.value ?? [])
  })
  const [filter, setFilter] = useState<'ready' | 'notReady' | null>(null)
  const [onlyMine, setOnlyMine] = useState(false)
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)

  const counts = useMemo(() => {
    const all = endpoints.data ?? []
    return { ready: all.filter((e) => e.isReady === true).length, notReady: all.filter((e) => e.isReady === false).length }
  }, [endpoints.data])

  const rows = useMemo(() => {
    let r = endpoints.data ?? []
    if (filter) r = r.filter((e) => (filter === 'ready' ? e.isReady === true : e.isReady === false))
    if (onlyMine) r = r.filter((e) => isMe(me.data, e.createdBy))
    const term = q.trim().toLowerCase()
    if (term) r = r.filter((e) => e.name.toLowerCase().includes(term) || e.type.toLowerCase().includes(term))
    return r
  }, [endpoints.data, filter, onlyMine, me.data, q])

  return (
    <>
      <PageHeader
        title="Conexões de serviço"
        subtitle={endpoints.data ? `${endpoints.data.length} ${endpoints.data.length === 1 ? 'conexão' : 'conexões'}` : undefined}
        breadcrumb={<span>Configurações do projeto · {project}</span>}
      >
        <Button variant="primary" icon={<AdoIcon name="CalculatorAddition" size={16} className="size-3.5" />} onClick={() => setOpen(true)}>
          Nova conexão de serviço
        </Button>
      </PageHeader>
      <div className="flex flex-col gap-4 p-6">
        {endpoints.isLoading && <Loading />}
        {endpoints.isError && <ErrorBox error={endpoints.error} onRetry={() => endpoints.refetch()} />}
        {endpoints.data && (
          <>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <Standings
                items={[
                  { key: 'ready', label: 'Prontas', zone: 'done', count: counts.ready },
                  { key: 'notReady', label: 'Não prontas', zone: 'fail', count: counts.notReady }
                ]}
                value={filter}
                onSelect={setFilter}
              />
              <div className="flex-1" />
              <Input className="w-56" placeholder="Buscar" value={q} onChange={(e) => setQ(e.target.value)} />
              <MineToggle active={onlyMine} onChange={setOnlyMine} label="Criadas por mim" />
            </div>
            {endpoints.data.length === 0 ? (
              <Empty title="Nenhuma conexão de serviço neste projeto">Conexões com Azure, GitHub, Docker e outros provedores aparecem aqui.</Empty>
            ) : rows.length === 0 ? (
              <Empty title="Nenhuma conexão com esse filtro" />
            ) : (
              <Section title="Conexões">
                <Table
                  persistKey="projectSettings.services"
                  rows={rows}
                  rowKey={(e) => e.id}
                  zone={(e) => readyInfo(e).zone}
                  mine={(e) => isMe(me.data, e.createdBy)}
                  onRowClick={(e) => navigate(e.id)}
                  columns={[
                    { key: 'name', header: 'Nome', render: (e) => <span className="font-semibold">{e.name}</span>, sortValue: (e) => e.name },
                    { key: 'type', header: 'Tipo', render: (e) => <span className="text-muted">{e.type}</span> },
                    {
                      key: 'ready',
                      header: 'Status',
                      render: (e) => {
                        const info = readyInfo(e)
                        return <StateLabel zone={info.zone}>{info.label}</StateLabel>
                      }
                    },
                    { key: 'by', header: 'Criado por', render: (e) => (e.createdBy ? <Person identity={e.createdBy} size={18} /> : <span className="text-muted">—</span>) }
                  ]}
                />
              </Section>
            )}
          </>
        )}
      </div>
      {open && detail.data && (
        <NewEndpoint
          org={org}
          project={project}
          projectId={detail.data.id}
          types={types.data ?? []}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}

function NewEndpoint({
  org,
  project,
  projectId,
  types,
  onClose
}: {
  org: string
  project: string
  projectId: string
  types: EndpointType[]
  onClose: () => void
}) {
  const qc = useQueryClient()
  const [typeName, setTypeName] = useState(types[0]?.name ?? '')
  const [scheme, setScheme] = useState('')
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [data, setData] = useState<Record<string, string>>({})
  const [auth, setAuth] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const type = types.find((t) => t.name === typeName) ?? types[0]
  const schemes = type?.authenticationSchemes ?? []
  const schemeDef = schemes.find((s) => (s.scheme ?? '') === scheme) ?? schemes[0]

  const save = useMutation({
    mutationFn: () =>
      ado({
        org,
        method: 'POST',
        path: `${seg(project)}/_apis/serviceendpoint/endpoints`,
        apiVersion: '7.1-preview.4',
        body: {
          name,
          type: type?.name,
          url,
          data,
          authorization: { scheme: schemeDef?.scheme ?? scheme, parameters: auth },
          serviceEndpointProjectReferences: [{ projectReference: { id: projectId, name: project }, name }]
        }
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ps', org, project, 'endpoints'] })
      onClose()
    },
    onError: (e) => setError(errMsg(e))
  })

  return (
    <Modal
      open
      title="Nova conexão de serviço"
      width={640}
      onClose={() => !save.isPending && onClose()}
      footer={
        <>
          <Button onClick={onClose} disabled={save.isPending}>Cancelar</Button>
          <Button variant="primary" loading={save.isPending} disabled={!name.trim() || !type} onClick={() => save.mutate()}>
            Criar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Tipo">
          <Select className="w-full" value={type?.name ?? ''} onChange={(e) => { setTypeName(e.target.value); setScheme(''); setData({}); setAuth({}) }}>
            {types.map((t) => (
              <option key={t.name} value={t.name}>{t.displayName || t.name}</option>
            ))}
          </Select>
        </Field>
        {type?.description && <p className="text-[12px] text-muted">{type.description}</p>}
        <Field label="Nome"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="URL"><Input value={url} onChange={(e) => setUrl(e.target.value)} /></Field>
        <DynamicInputs descriptors={type?.inputDescriptors ?? []} values={data} onChange={(id, value) => setData((s) => ({ ...s, [id]: value }))} />
        {schemes.length > 0 && (
          <Field label="Autenticação">
            <Select className="w-full" value={schemeDef?.scheme ?? ''} onChange={(e) => setScheme(e.target.value)}>
              {schemes.map((s) => (
                <option key={s.scheme} value={s.scheme}>{s.displayName || s.scheme}</option>
              ))}
            </Select>
          </Field>
        )}
        <DynamicInputs descriptors={schemeDef?.inputDescriptors ?? []} values={auth} onChange={(id, value) => setAuth((s) => ({ ...s, [id]: value }))} />
        {error && <ErrorBox error={error} />}
      </div>
    </Modal>
  )
}

function ServiceDetail() {
  const { endpointId = '' } = useParams()
  const { org, project } = useScope()
  const qc = useQueryClient()
  const [tab, setTab] = useState<'overview' | 'history' | 'checks' | 'security'>('overview')
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [drop, setDrop] = useState(false)
  const ep = useQuery({
    queryKey: ['ps', org, project, 'endpoint', endpointId],
    queryFn: () => ado<ServiceEndpoint>({ org, path: `${seg(project)}/_apis/serviceendpoint/endpoints/${seg(endpointId)}`, apiVersion: '7.1-preview.4' })
  })
  const history = useQuery({
    queryKey: ['ps', org, project, 'endpoint-history', endpointId],
    enabled: tab === 'history',
    queryFn: () =>
      ado<{ value?: Usage[] }>({ org, path: `${seg(project)}/_apis/serviceendpoint/${seg(endpointId)}/executionhistory`, apiVersion: '7.1-preview.1' }).then((d) => d.value ?? [])
  })
  const portal = `${seg(project)}/_settings/adminservices?resourceId=${endpointId}`

  const save = useMutation({
    mutationFn: () =>
      ado({
        org,
        method: 'PUT',
        path: `${seg(project)}/_apis/serviceendpoint/endpoints/${seg(endpointId)}`,
        apiVersion: '7.1-preview.4',
        body: { ...ep.data, name: name || ep.data?.name, description }
      }),
    onSuccess: () => {
      setEditing(false)
      qc.invalidateQueries({ queryKey: ['ps', org, project, 'endpoints'] })
      qc.invalidateQueries({ queryKey: ['ps', org, project, 'endpoint', endpointId] })
    },
    onError: (e) => setError(errMsg(e))
  })
  const remove = useMutation({
    mutationFn: () => ado({ org, method: 'DELETE', path: `${seg(project)}/_apis/serviceendpoint/endpoints/${seg(endpointId)}`, apiVersion: '7.1-preview.4' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ps', org, project, 'endpoints'] })
  })

  return (
    <>
      <PageHeader title={ep.data?.name ?? 'Conexão'} breadcrumb={<Link to="..">Conexões de serviço</Link>}>
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'overview', label: 'Visão geral' },
            { key: 'history', label: 'Histórico de uso' },
            { key: 'checks', label: 'Aprovações e checks' },
            { key: 'security', label: 'Segurança' }
          ]}
        />
      </PageHeader>
      <div className="flex flex-col gap-4 p-6">
        {ep.isLoading && <Loading />}
        {ep.isError && <ErrorBox error={ep.error} onRetry={() => ep.refetch()} />}
        {error && <ErrorBox error={error} />}
        {ep.data && tab === 'overview' && (
          <Section
            title="Detalhes"
            actions={
              <span className="flex gap-2">
                <Button size="sm" onClick={() => { setName(ep.data!.name); setDescription(ep.data!.description ?? ''); setEditing(true) }}>Editar</Button>
                <Button size="sm" variant="danger" onClick={() => setDrop(true)}>Excluir</Button>
                <ExternalButton url={webUrl(org, portal)} />
              </span>
            }
          >
            <dl className="grid grid-cols-[12rem_1fr] gap-2 p-3 text-sm">
              <dt className="text-muted">Nome</dt><dd>{ep.data.name}</dd>
              <dt className="text-muted">Tipo</dt><dd>{ep.data.type}</dd>
              <dt className="text-muted">URL</dt><dd>{ep.data.url || '—'}</dd>
              <dt className="text-muted">Descrição</dt><dd>{ep.data.description || '—'}</dd>
            </dl>
          </Section>
        )}
        {tab === 'history' && (
          <Section title="Histórico de uso">
            {history.isLoading && <Loading />}
            {history.isError && <ErrorBox error={history.error} onRetry={() => history.refetch()} />}
            {history.data && history.data.length === 0 && <Empty title="Nenhum uso registrado" />}
            {history.data && history.data.length > 0 && (
              <Table
                persistKey="projectSettings.endpoint.history"
                rows={history.data}
                rowKey={(u) => `${u.startTime ?? ''}-${u.data?.definition?.name ?? ''}-${u.result ?? ''}`}
                columns={[
                  { key: 'def', header: 'Pipeline', render: (u) => u.data?.definition?.name ?? '—' },
                  { key: 'type', header: 'Tipo', render: (u) => u.data?.planType ?? '—' },
                  { key: 'when', header: 'Início', render: (u) => u.startTime ?? '—' },
                  { key: 'result', header: 'Resultado', render: (u) => u.result ?? '—' }
                ]}
              />
            )}
          </Section>
        )}
        {tab === 'checks' && <ChecksPanel org={org} project={project} resourceType="endpoint" resourceId={endpointId} portalPath={portal} />}
        {tab === 'security' && <SecurityPanel org={org} namespaceId={ENDPOINT_NS} tokenPrefix={`endpoints/${project}/${endpointId}`} portalPath={portal} title="Permissões de pipeline" />}
      </div>
      <Modal
        open={editing}
        title="Editar conexão"
        onClose={() => setEditing(false)}
        footer={
          <>
            <Button onClick={() => setEditing(false)}>Cancelar</Button>
            <Button variant="primary" loading={save.isPending} onClick={() => save.mutate()}>Salvar</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Field label="Nome"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Descrição"><Input value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
        </div>
      </Modal>
      {drop && ep.data && (
        <ConfirmTyped
          open
          title="Excluir conexão"
          expected={ep.data.name}
          confirmLabel="Excluir"
          busy={remove.isPending}
          error={error}
          onConfirm={() => remove.mutate(undefined, { onSuccess: () => { window.history.back() } })}
          onClose={() => setDrop(false)}
        >
          A conexão <b>{ep.data.name}</b> será excluída.
        </ConfirmTyped>
      )}
    </>
  )
}
