import { AdoIcon } from '@/components/AdoIcon'
import { useMemo, useState } from 'react'
import { Link, Route, Routes, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ado, adoList, seg, type IdentityRef } from '@/lib/api'
import { useScope } from '@/lib/context'
import { Badge, Button, Empty, ErrorBox, Field, IconButton, Input, Loading, PageHeader, Person, Section, Select, StateLabel, Table, Tabs } from '@/components/ui'
import { ConfirmTyped, errMsg } from './shared'
import { DynamicInputs, type InputDescriptor } from './pipelineParts/inputs'

interface Publisher {
  id: string
  name: string
  description?: string
}
interface Consumer {
  id: string
  name: string
  description?: string
  actions?: ConsumerAction[]
}
interface ConsumerAction {
  id: string
  name?: string
  description?: string
  inputDescriptors?: InputDescriptor[]
}
interface EventType {
  id: string
  name: string
  description?: string
  inputDescriptors?: InputDescriptor[]
}
interface Subscription {
  id: string
  publisherId: string
  eventType: string
  consumerId: string
  consumerActionId: string
  status: string
  publisherInputs?: Record<string, string>
  consumerInputs?: Record<string, string>
  createdBy?: IdentityRef
  resourceVersion?: string
}
interface Notification {
  id?: number
  subscriptionId?: string
  eventType?: string
  result?: string
  status?: string
  createdDate?: string
  details?: { request?: unknown; response?: unknown; message?: string }
}

const base = (project: string) => `${seg(project)}/_apis/hooks`

export function ServiceHooks() {
  return (
    <Routes>
      <Route index element={<HookList />} />
      <Route path="new" element={<HookWizard />} />
      <Route path=":id" element={<HookDetail />} />
    </Routes>
  )
}

function HookList() {
  const { org, project } = useScope()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const subs = useQuery({
    queryKey: ['ps', org, project, 'hooks'],
    queryFn: () => adoList<Subscription>({ org, path: `${base(project)}/subscriptions` })
  })
  const consumers = useQuery({
    queryKey: ['ps', org, 'hook-consumers'],
    queryFn: () => adoList<Consumer>({ org, path: '_apis/hooks/consumers' }),
    staleTime: Infinity
  })
  const [drop, setDrop] = useState<Subscription | null>(null)
  const [error, setError] = useState<string | null>(null)
  const names = useMemo(() => new Map((consumers.data ?? []).map((c) => [c.id, c.name])), [consumers.data])

  const remove = useMutation({
    mutationFn: (s: Subscription) => ado({ org, method: 'DELETE', path: `${base(project)}/subscriptions/${seg(s.id)}` }),
    onSuccess: () => {
      setDrop(null)
      qc.invalidateQueries({ queryKey: ['ps', org, project, 'hooks'] })
    },
    onError: (e) => setError(errMsg(e))
  })

  const toggle = useMutation({
    mutationFn: (s: Subscription) =>
      ado({
        org,
        method: 'PUT',
        path: `${base(project)}/subscriptions/${seg(s.id)}`,
        body: { ...s, status: s.status === 'enabled' ? 'disabled' : 'enabled' }
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['ps', org, project, 'hooks'] })
  })

  return (
    <>
      <PageHeader title="Service hooks" breadcrumb={<span>Configurações do projeto · {project}</span>}>
        <Button variant="primary" icon={<AdoIcon name="CalculatorAddition" size={16} className="size-3.5" />} onClick={() => navigate('new')}>
          Criar assinatura
        </Button>
      </PageHeader>
      <div className="flex flex-col gap-4 p-6">
        {subs.isLoading && <Loading />}
        {subs.isError && <ErrorBox error={subs.error} onRetry={() => subs.refetch()} />}
        {subs.data && subs.data.length === 0 && <Empty title="Nenhuma assinatura de service hook" />}
        {subs.data && subs.data.length > 0 && (
          <Section title="Assinaturas">
            <Table
              persistKey="projectSettings.hooks"
              rows={subs.data}
              rowKey={(s) => s.id}
              columns={[
                { key: 'consumer', header: 'Consumidor', render: (s) => <span className="font-semibold">{names.get(s.consumerId) ?? s.consumerId}</span> },
                { key: 'event', header: 'Evento', render: (s) => <span>{s.eventType}</span> },
                {
                  key: 'status',
                  header: 'Estado',
                  render: (s) =>
                    s.status === 'enabled' ? (
                      <StateLabel zone="done">Habilitada</StateLabel>
                    ) : s.status === 'disabled' ? (
                      <StateLabel zone="idle">Desabilitada</StateLabel>
                    ) : (
                      <StateLabel zone="progress">{s.status}</StateLabel>
                    )
                },
                { key: 'owner', header: 'Dono', render: (s) => (s.createdBy ? <Person identity={s.createdBy} size={18} /> : <span className="text-muted">—</span>) },
                {
                  key: 'act',
                  header: 'Ação',
                  align: 'right',
                  width: 220,
                  render: (s) => (
                    <span className="flex justify-end gap-1">
                      <Button size="sm" onClick={() => navigate(s.id)}>
                        Editar
                      </Button>
                      <Button size="sm" loading={toggle.isPending} onClick={() => toggle.mutate(s)}>
                        {s.status === 'enabled' ? 'Desabilitar' : 'Habilitar'}
                      </Button>
                      <IconButton title="Excluir" onClick={() => { setError(null); setDrop(s) }}>
                        <AdoIcon name="Delete" size={16} className="size-3.5" />
                      </IconButton>
                    </span>
                  )
                }
              ]}
            />
          </Section>
        )}
      </div>
      {drop && (
        <ConfirmTyped
          open
          title="Excluir assinatura"
          expected={drop.eventType}
          confirmLabel="Excluir"
          busy={remove.isPending}
          error={error}
          onConfirm={() => remove.mutate(drop)}
          onClose={() => setDrop(null)}
        >
          A assinatura do evento <b>{drop.eventType}</b> será excluída.
        </ConfirmTyped>
      )}
    </>
  )
}

function HookWizard() {
  const { org, project } = useScope()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [step, setStep] = useState(0)
  const [consumerId, setConsumerId] = useState('')
  const [publisherId, setPublisherId] = useState('tfs')
  const [eventType, setEventType] = useState('')
  const [actionId, setActionId] = useState('')
  const [publisherInputs, setPublisherInputs] = useState<Record<string, string>>({})
  const [consumerInputs, setConsumerInputs] = useState<Record<string, string>>({})
  const [created, setCreated] = useState<Subscription | null>(null)
  const [testOut, setTestOut] = useState<string>('')
  const [error, setError] = useState<string | null>(null)

  const consumers = useQuery({
    queryKey: ['ps', org, 'hook-consumers'],
    queryFn: () => adoList<Consumer>({ org, path: '_apis/hooks/consumers' })
  })
  const publishers = useQuery({
    queryKey: ['ps', org, 'hook-publishers'],
    queryFn: () => adoList<Publisher>({ org, path: '_apis/hooks/publishers' })
  })
  const events = useQuery({
    queryKey: ['ps', org, 'hook-events', publisherId],
    enabled: !!publisherId,
    queryFn: () => adoList<EventType>({ org, path: `_apis/hooks/publishers/${seg(publisherId)}/eventtypes` })
  })
  const consumer = consumers.data?.find((c) => c.id === consumerId)
  const action = consumer?.actions?.find((a) => a.id === actionId) ?? consumer?.actions?.[0]
  const event = events.data?.find((e) => e.id === eventType)

  const create = useMutation({
    mutationFn: () =>
      ado<Subscription>({
        org,
        method: 'POST',
        path: `${base(project)}/subscriptions`,
        body: {
          publisherId,
          eventType,
          resourceVersion: '1.0',
          consumerId,
          consumerActionId: action?.id ?? actionId,
          publisherInputs: { projectId: project, ...publisherInputs },
          consumerInputs
        }
      }),
    onSuccess: (s) => {
      setCreated(s)
      setError(null)
      setStep(4)
      qc.invalidateQueries({ queryKey: ['ps', org, project, 'hooks'] })
    },
    onError: (e) => setError(errMsg(e))
  })

  const test = useMutation({
    mutationFn: () =>
      ado({
        org,
        method: 'POST',
        path: `${base(project)}/subscriptions/${seg(created!.id)}/notifications`,
        body: {}
      }),
    onSuccess: (data) => setTestOut(JSON.stringify(data, null, 2)),
    onError: (e) => setTestOut(errMsg(e))
  })

  const steps = ['Serviço', 'Gatilho', 'Ação', 'Testar', 'Concluir']

  return (
    <>
      <PageHeader title="Nova assinatura" breadcrumb={<Link to="..">Service hooks</Link>} />
      <div className="mx-auto flex max-w-3xl flex-col gap-4 p-6">
        <div className="flex gap-2 text-sm">
          {steps.map((label, i) => (
            <span key={label} className={i === step ? 'font-semibold' : 'text-muted'}>
              {i + 1}. {label}
            </span>
          ))}
        </div>
        {error && <ErrorBox error={error} />}
        {step === 0 && (
          <Section title="Serviço">
            {consumers.isLoading && <Loading />}
            <div className="flex flex-col">
              {(consumers.data ?? []).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`border-b border-border px-3 py-2 text-left text-sm hover:bg-row-hover ${consumerId === c.id ? 'bg-row-selected font-semibold' : ''}`}
                  onClick={() => {
                    setConsumerId(c.id)
                    setActionId(c.actions?.[0]?.id ?? '')
                  }}
                >
                  {c.name}
                  {c.description && <span className="mt-0.5 block text-[12px] text-muted">{c.description}</span>}
                </button>
              ))}
            </div>
          </Section>
        )}
        {step === 1 && (
          <Section title="Gatilho">
            <div className="flex flex-col gap-3 p-3">
              <Field label="Publicador">
                <Select className="w-full" value={publisherId} onChange={(e) => setPublisherId(e.target.value)}>
                  {(publishers.data ?? []).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Evento">
                <Select className="w-full" value={eventType} onChange={(e) => setEventType(e.target.value)}>
                  <option value="">Selecione</option>
                  {(events.data ?? []).map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.name}
                    </option>
                  ))}
                </Select>
              </Field>
              {event?.description && <p className="text-sm text-muted">{event.description}</p>}
              <DynamicInputs descriptors={event?.inputDescriptors ?? []} values={publisherInputs} onChange={(id, value) => setPublisherInputs((s) => ({ ...s, [id]: value }))} />
            </div>
          </Section>
        )}
        {step === 2 && (
          <Section title="Ação">
            <div className="flex flex-col gap-3 p-3">
              <Field label="Ação do consumidor">
                <Select className="w-full" value={action?.id ?? ''} onChange={(e) => setActionId(e.target.value)}>
                  {(consumer?.actions ?? []).map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name || a.id}
                    </option>
                  ))}
                </Select>
              </Field>
              <DynamicInputs descriptors={action?.inputDescriptors ?? []} values={consumerInputs} onChange={(id, value) => setConsumerInputs((s) => ({ ...s, [id]: value }))} />
            </div>
          </Section>
        )}
        {step === 3 && (
          <Section title="Testar">
            <div className="flex flex-col gap-3 p-3 text-sm">
              <p>A assinatura será criada e, em seguida, você pode enviar uma notificação de teste.</p>
              <Button variant="primary" loading={create.isPending} disabled={!consumerId || !eventType} onClick={() => create.mutate()}>
                Criar e ir para o teste
              </Button>
            </div>
          </Section>
        )}
        {step === 4 && created && (
          <Section title="Concluir">
            <div className="flex flex-col gap-3 p-3 text-sm">
              <p>
                Assinatura <b>{created.id}</b> criada com estado {created.status}.
              </p>
              <Button loading={test.isPending} onClick={() => test.mutate()}>
                Enviar notificação de teste
              </Button>
              {testOut && <pre className="max-h-64 overflow-auto rounded-sm bg-surface-2 p-2 text-[12px]">{testOut}</pre>}
              <Button variant="primary" onClick={() => navigate('..')}>
                Concluir
              </Button>
            </div>
          </Section>
        )}
        <div className="flex justify-between">
          <Button disabled={step === 0 || step === 4} onClick={() => setStep((s) => Math.max(0, s - 1))}>
            Voltar
          </Button>
          {step < 3 && (
            <Button
              variant="primary"
              disabled={(step === 0 && !consumerId) || (step === 1 && !eventType)}
              onClick={() => setStep((s) => s + 1)}
            >
              Avançar
            </Button>
          )}
        </div>
      </div>
    </>
  )
}

function HookDetail() {
  const { id = '' } = useParams()
  const { org, project } = useScope()
  const qc = useQueryClient()
  const [tab, setTab] = useState<'edit' | 'history'>('edit')
  const [error, setError] = useState<string | null>(null)
  const sub = useQuery({
    queryKey: ['ps', org, project, 'hook', id],
    queryFn: () => ado<Subscription>({ org, path: `${base(project)}/subscriptions/${seg(id)}` })
  })
  const history = useQuery({
    queryKey: ['ps', org, project, 'hook-history', id],
    enabled: tab === 'history',
    queryFn: () => adoList<Notification>({ org, path: `${base(project)}/subscriptions/${seg(id)}/notifications` })
  })
  const [inputs, setInputs] = useState<Record<string, string> | null>(null)
  const consumerInputs = inputs ?? sub.data?.consumerInputs ?? {}

  const save = useMutation({
    mutationFn: () =>
      ado({
        org,
        method: 'PUT',
        path: `${base(project)}/subscriptions/${seg(id)}`,
        body: { ...sub.data, consumerInputs }
      }),
    onSuccess: () => {
      setError(null)
      qc.invalidateQueries({ queryKey: ['ps', org, project, 'hooks'] })
      qc.invalidateQueries({ queryKey: ['ps', org, project, 'hook', id] })
    },
    onError: (e) => setError(errMsg(e))
  })

  return (
    <>
      <PageHeader title="Assinatura" breadcrumb={<Link to="..">Service hooks</Link>}>
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'edit', label: 'Editar' },
            { key: 'history', label: 'Histórico' }
          ]}
        />
      </PageHeader>
      <div className="flex flex-col gap-4 p-6">
        {sub.isLoading && <Loading />}
        {sub.isError && <ErrorBox error={sub.error} onRetry={() => sub.refetch()} />}
        {sub.data && tab === 'edit' && (
          <Section title={`${sub.data.consumerId} · ${sub.data.eventType}`}>
            <div className="flex flex-col gap-3 p-3">
              <Badge>{sub.data.status}</Badge>
              {Object.keys(consumerInputs).length === 0 && <p className="text-sm text-muted">Esta ação não tem campos editáveis.</p>}
              {Object.entries(consumerInputs).map(([key, value]) => (
                <Field key={key} label={key}>
                  <Input value={value ?? ''} onChange={(e) => setInputs({ ...consumerInputs, [key]: e.target.value })} />
                </Field>
              ))}
              {error && <ErrorBox error={error} />}
              <Button variant="primary" loading={save.isPending} onClick={() => save.mutate()}>
                Salvar
              </Button>
            </div>
          </Section>
        )}
        {tab === 'history' && (
          <Section title="Histórico de notificações">
            {history.isLoading && <Loading />}
            {history.isError && <ErrorBox error={history.error} onRetry={() => history.refetch()} />}
            {history.data && history.data.length === 0 && <Empty title="Nenhuma notificação" />}
            <div className="flex flex-col gap-3 p-3">
              {(history.data ?? []).map((n, i) => (
                <div key={n.id ?? i} className="rounded-sm bg-surface-2 p-2 text-sm">
                  <div className="mb-1 flex gap-2">
                    <span className="font-semibold">{n.result || n.status || 'notificação'}</span>
                    <span className="text-muted">{n.createdDate}</span>
                  </div>
                  <div className="grid gap-2 md:grid-cols-2">
                    <pre className="overflow-auto text-[12px]">Requisição{'\n'}{JSON.stringify(n.details?.request ?? n, null, 2)}</pre>
                    <pre className="overflow-auto text-[12px]">Resposta{'\n'}{JSON.stringify(n.details?.response ?? n.details?.message ?? '', null, 2)}</pre>
                  </div>
                </div>
              ))}
            </div>
          </Section>
        )}
      </div>
    </>
  )
}
