import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ado, adoList, openExternal, seg, webUrl } from '@/lib/api'
import { useScope } from '@/lib/context'
import { Badge, Button, Empty, ErrorBox, Field, Input, Loading, Modal, PageHeader, Section, Select, StateLabel, Table, Tabs, Textarea } from '@/components/ui'
import { RowMenu } from './menu'
import { NO_PARENT, customLabel, isSystem, type ProcessProject, type WorkItemType, type WorkProcess } from './types'
import { WitScreen } from './WitScreen'

const base = (org: string, id: string) => ({ org, path: `_apis/work/processes/${seg(id)}` })

export function ProcessesHome() {
  const { org } = useScope()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [tab, setTab] = useState<'processes' | 'fields'>('processes')
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [parent, setParent] = useState('')
  const [error, setError] = useState<string | null>(null)

  const procs = useQuery({
    queryKey: ['os', org, 'processes'],
    enabled: !!org,
    queryFn: () => adoList<WorkProcess>({ org, path: '_apis/work/processes' })
  })
  const fields = useQuery({
    queryKey: ['os', org, 'wit-fields'],
    enabled: !!org && tab === 'fields',
    queryFn: () => adoList<{ referenceName: string; name: string; type?: string; description?: string }>({ org, path: '_apis/wit/fields' })
  })
  const names = useMemo(() => new Map((procs.data ?? []).map((p) => [p.typeId, p.name])), [procs.data])

  const invalidate = () => qc.invalidateQueries({ queryKey: ['os', org, 'processes'] })

  const create = useMutation({
    mutationFn: () =>
      ado({
        org,
        method: 'POST',
        path: '_apis/work/processes',
        body: { name: name.trim(), description: description.trim() || undefined, parentProcessTypeId: parent }
      }),
    onSuccess: () => {
      setCreating(false)
      setName('')
      setDescription('')
      invalidate()
    },
    onError: (e: Error) => setError(e.message)
  })

  const act = useMutation({
    mutationFn: async (op: { id: string; kind: 'default' | 'toggle' | 'delete'; enabled?: boolean }) => {
      if (op.kind === 'delete') return ado({ org, method: 'DELETE', path: `_apis/work/processes/${seg(op.id)}` })
      return ado({
        org,
        method: 'PATCH',
        path: `_apis/work/processes/${seg(op.id)}`,
        contentType: 'application/json',
        body: op.kind === 'default' ? { isDefault: true } : { isEnabled: !op.enabled }
      })
    },
    onSuccess: invalidate,
    onError: (e: Error) => setError(e.message)
  })

  const parents = (procs.data ?? []).filter((p) => p.customizationType === 'system' || p.customizationType === 'inherited')

  return (
    <>
      <PageHeader
        title="Processo"
        subtitle={procs.data ? `${procs.data.length} processos` : undefined}
        actions={
          tab === 'processes' ? (
            <Button
              variant="primary"
              onClick={() => {
                setError(null)
                setParent(parents[0]?.typeId ?? '')
                setCreating(true)
              }}
            >
              Criar processo herdado
            </Button>
          ) : undefined
        }
      >
        <Tabs
          tabs={[
            { key: 'processes', label: 'Processos' },
            { key: 'fields', label: 'Campos' }
          ]}
          value={tab}
          onChange={setTab}
        />
      </PageHeader>
      <div className="flex flex-col gap-4 p-6">
        {error && <ErrorBox error={error} />}
        {tab === 'processes' && (
          <>
            {procs.isLoading && <Loading />}
            {procs.isError && <ErrorBox error={procs.error} onRetry={() => procs.refetch()} />}
            {procs.data &&
              (procs.data.length === 0 ? (
                <Empty title="Nenhum processo encontrado" />
              ) : (
                <Section title="Processos">
                  <Table
                    persistKey="orgSettings.processes"
                    rows={procs.data}
                    rowKey={(p) => p.typeId}
                    onRowClick={(p) => navigate(encodeURIComponent(p.typeId))}
                    columns={[
                      { key: 'name', header: 'Nome', render: (p) => <span className="font-semibold">{p.name}</span>, sortValue: (p) => p.name },
                      { key: 'desc', header: 'Descrição', render: (p) => <span className="block max-w-[360px] truncate text-muted">{p.description || '—'}</span> },
                      {
                        key: 'projects',
                        header: 'Projetos',
                        render: (p) => <ProcessProjectCount org={org} processId={p.typeId} />
                      },
                      { key: 'type', header: 'Tipo', render: (p) => <Badge>{customLabel(p.customizationType)}</Badge> },
                      { key: 'def', header: 'Padrão', render: (p) => (p.isDefault ? <Badge>Padrão</Badge> : null) },
                      {
                        key: 'state',
                        header: 'Situação',
                        render: (p) => (p.isEnabled ? <StateLabel zone="done">Habilitado</StateLabel> : <StateLabel zone="idle">Desabilitado</StateLabel>)
                      },
                      {
                        key: 'menu',
                        header: '',
                        width: 48,
                        render: (p) => (
                          <RowMenu
                            label="Ações do processo"
                            items={[
                              {
                                key: 'inherit',
                                label: 'Criar processo herdado',
                                disabled: p.customizationType === 'custom',
                                onSelect: () => {
                                  setParent(p.typeId)
                                  setCreating(true)
                                }
                              },
                              {
                                key: 'default',
                                label: 'Definir como padrão',
                                disabled: isSystem(p) || p.isDefault || !p.isEnabled,
                                onSelect: () => act.mutate({ id: p.typeId, kind: 'default' })
                              },
                              {
                                key: 'toggle',
                                label: p.isEnabled ? 'Desabilitar' : 'Habilitar',
                                disabled: isSystem(p) || p.isDefault,
                                onSelect: () => act.mutate({ id: p.typeId, kind: 'toggle', enabled: p.isEnabled })
                              },
                              {
                                key: 'delete',
                                label: 'Excluir',
                                danger: true,
                                disabled: isSystem(p) || p.isDefault,
                                onSelect: () => {
                                  if (window.confirm(`Excluir o processo ${p.name}?`)) act.mutate({ id: p.typeId, kind: 'delete' })
                                }
                              },
                              {
                                key: 'move',
                                label: 'Mudar projetos para este processo',
                                onSelect: () => openExternal(webUrl(org, `_settings/process?processId=${p.typeId}`))
                              }
                            ]}
                          />
                        )
                      }
                    ]}
                  />
                </Section>
              ))}
            <p className="text-[12px] text-muted">
              Processos do sistema ficam em leitura. Herdado de:{' '}
              {(procs.data ?? [])
                .filter((p) => p.parentProcessTypeId && p.parentProcessTypeId !== NO_PARENT)
                .map((p) => `${p.name} ← ${names.get(p.parentProcessTypeId!) ?? '—'}`)
                .slice(0, 4)
                .join(' · ') || '—'}
            </p>
          </>
        )}
        {tab === 'fields' && (
          <>
            {fields.isLoading && <Loading />}
            {fields.isError && <ErrorBox error={fields.error} onRetry={() => fields.refetch()} />}
            {fields.data && (
              <Section title="Campos">
                <Table
                  persistKey="orgSettings.processes.fields"
                  rows={fields.data}
                  rowKey={(f) => f.referenceName}
                  columns={[
                    { key: 'name', header: 'Nome', render: (f) => <span className="font-semibold">{f.name}</span>, sortValue: (f) => f.name },
                    { key: 'ref', header: 'Referência', render: (f) => <span className="text-muted">{f.referenceName}</span> },
                    { key: 'type', header: 'Tipo', render: (f) => <Badge>{f.type ?? '—'}</Badge> },
                    { key: 'desc', header: 'Descrição', render: (f) => <span className="block max-w-[320px] truncate text-muted">{f.description || '—'}</span> }
                  ]}
                />
              </Section>
            )}
          </>
        )}
      </div>
      <Modal
        open={creating}
        onClose={() => setCreating(false)}
        title="Criar processo herdado"
        footer={
          <>
            <Button onClick={() => setCreating(false)}>Cancelar</Button>
            <Button variant="primary" loading={create.isPending} disabled={!name.trim() || !parent} onClick={() => create.mutate()}>
              Criar
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Field label="Nome">
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Descrição">
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
          </Field>
          <Field label="Herdar de">
            <Select value={parent} onChange={(e) => setParent(e.target.value)}>
              {parents.map((p) => (
                <option key={p.typeId} value={p.typeId}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Modal>
    </>
  )
}

function ProcessProjectCount({ org, processId }: { org: string; processId: string }) {
  const q = useQuery({
    queryKey: ['os', org, 'process-projects', processId],
    queryFn: () => adoList<ProcessProject>({ ...base(org, processId), path: `_apis/work/processes/${seg(processId)}/projects` }).catch(() => [] as ProcessProject[]),
    staleTime: 60_000
  })
  return <span className="narrow">{q.data ? q.data.length : '…'}</span>
}

export function ProcessRoutes() {
  const { '*': rest } = useParams()
  const parts = (rest ?? '').split('/').filter(Boolean)
  if (parts.length >= 3 && parts[1] === 'wit') return <WitScreen processId={decodeURIComponent(parts[0])} witRef={decodeURIComponent(parts.slice(2).join('/'))} />
  if (parts.length >= 1) return <ProcessDetail processId={decodeURIComponent(parts[0])} />
  return <ProcessesHome />
}

export function ProcessDetail({ processId }: { processId: string }) {
  const { org } = useScope()
  const qc = useQueryClient()
  const [tab, setTab] = useState<'types' | 'backlog' | 'projects'>('types')
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({ name: '', description: '', icon: 'icon_clipboard', color: '009CCC' })
  const [error, setError] = useState<string | null>(null)

  const proc = useQuery({
    queryKey: ['os', org, 'process', processId],
    enabled: !!org,
    queryFn: () => ado<WorkProcess>({ org, path: `_apis/work/processes/${seg(processId)}` })
  })
  const types = useQuery({
    queryKey: ['os', org, 'process-wits', processId],
    enabled: !!org,
    queryFn: () => adoList<WorkItemType>({ org, path: `_apis/work/processes/${seg(processId)}/workitemtypes` })
  })
  const behaviors = useQuery({
    queryKey: ['os', org, 'process-behaviors', processId],
    enabled: !!org && tab === 'backlog',
    queryFn: () => adoList<{ referenceName: string; name: string; description?: string; rank?: number }>({ org, path: `_apis/work/processes/${seg(processId)}/behaviors` })
  })
  const projects = useQuery({
    queryKey: ['os', org, 'process-projects', processId],
    enabled: !!org && tab === 'projects',
    queryFn: () => adoList<ProcessProject>({ org, path: `_apis/work/processes/${seg(processId)}/projects` })
  })

  const locked = isSystem(proc.data)
  const invalidate = () => qc.invalidateQueries({ queryKey: ['os', org, 'process-wits', processId] })

  const createType = useMutation({
    mutationFn: () =>
      ado({
        org,
        method: 'POST',
        path: `_apis/work/processes/${seg(processId)}/workitemtypes`,
        body: { name: form.name.trim(), description: form.description.trim() || undefined, icon: form.icon, color: form.color }
      }),
    onSuccess: () => {
      setOpen(false)
      invalidate()
    },
    onError: (e: Error) => setError(e.message)
  })

  const toggleType = useMutation({
    mutationFn: (t: WorkItemType) =>
      ado({
        org,
        method: 'PATCH',
        path: `_apis/work/processes/${seg(processId)}/workitemtypes/${seg(t.referenceName)}`,
        contentType: 'application/json',
        body: { isDisabled: !t.isDisabled }
      }),
    onSuccess: invalidate,
    onError: (e: Error) => setError(e.message)
  })

  return (
    <>
      <PageHeader
        variant="entity"
        title={proc.data?.name ?? 'Processo'}
        subtitle={proc.data ? customLabel(proc.data.customizationType) : undefined}
        breadcrumb={<Link to="..">Processos</Link>}
        actions={
          tab === 'types' && !locked ? (
            <Button
              variant="primary"
              onClick={() => {
                setError(null)
                setOpen(true)
              }}
            >
              Novo tipo
            </Button>
          ) : undefined
        }
      >
        <Tabs
          tabs={[
            { key: 'types', label: 'Tipos de work item' },
            { key: 'backlog', label: 'Níveis de backlog' },
            { key: 'projects', label: 'Projetos' }
          ]}
          value={tab}
          onChange={setTab}
        />
      </PageHeader>
      <div className="flex flex-col gap-4 p-6">
        {proc.isLoading && <Loading />}
        {error && <ErrorBox error={error} />}
        {locked && <p className="text-[12px] text-muted">Processo do sistema: somente leitura, como no portal.</p>}
        {tab === 'types' && (
          <>
            {types.isLoading && <Loading />}
            {types.isError && <ErrorBox error={types.error} onRetry={() => types.refetch()} />}
            {types.data && (
              <Section title="Tipos de work item">
                <Table
                  persistKey="orgSettings.process.wits"
                  rows={types.data}
                  rowKey={(t) => t.referenceName}
                  columns={[
                    {
                      key: 'name',
                      header: 'Nome',
                      render: (t) => (
                        <Link className="font-semibold hover:underline" to={`${encodeURIComponent(processId)}/wit/${encodeURIComponent(t.referenceName)}`}>
                          <span className="mr-2 inline-block size-2.5 rounded-sm" style={{ background: `#${(t.color ?? '888').replace('#', '')}` }} />
                          {t.name}
                        </Link>
                      ),
                      sortValue: (t) => t.name
                    },
                    { key: 'desc', header: 'Descrição', render: (t) => <span className="text-muted">{t.description || '—'}</span> },
                    { key: 'icon', header: 'Ícone', render: (t) => <span className="text-muted">{t.icon ?? '—'}</span> },
                    {
                      key: 'state',
                      header: 'Situação',
                      render: (t) => (t.isDisabled ? <StateLabel zone="idle">Desabilitado</StateLabel> : <StateLabel zone="done">Habilitado</StateLabel>)
                    },
                    {
                      key: 'act',
                      header: '',
                      width: 120,
                      render: (t) =>
                        locked ? null : (
                          <Button size="sm" onClick={() => toggleType.mutate(t)}>
                            {t.isDisabled ? 'Habilitar' : 'Desabilitar'}
                          </Button>
                        )
                    }
                  ]}
                />
              </Section>
            )}
          </>
        )}
        {tab === 'backlog' && (
          <>
            {behaviors.isLoading && <Loading />}
            {behaviors.isError && <ErrorBox error={behaviors.error} onRetry={() => behaviors.refetch()} />}
            {behaviors.data && (
              <Section title="Níveis de backlog">
                <Table
                  persistKey="orgSettings.process.backlog"
                  rows={[...behaviors.data].sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))}
                  rowKey={(b) => b.referenceName}
                  columns={[
                    { key: 'name', header: 'Nome', render: (b) => <span className="font-semibold">{b.name}</span>, sortValue: (b) => b.name },
                    { key: 'ref', header: 'Referência', render: (b) => <span className="text-muted">{b.referenceName}</span> },
                    { key: 'desc', header: 'Descrição', render: (b) => <span className="text-muted">{b.description || '—'}</span> }
                  ]}
                />
              </Section>
            )}
          </>
        )}
        {tab === 'projects' && (
          <>
            {projects.isLoading && <Loading />}
            {projects.isError && <ErrorBox error={projects.error} onRetry={() => projects.refetch()} />}
            {projects.data &&
              (projects.data.length === 0 ? (
                <Empty title="Nenhum projeto usa este processo" />
              ) : (
                <Section title="Projetos">
                  <Table
                    persistKey="orgSettings.process.projects"
                    rows={projects.data}
                    rowKey={(p) => p.id}
                    columns={[
                      { key: 'name', header: 'Nome', render: (p) => <span className="font-semibold">{p.name}</span>, sortValue: (p) => p.name },
                      { key: 'desc', header: 'Descrição', render: (p) => <span className="text-muted">{p.description || '—'}</span> }
                    ]}
                  />
                </Section>
              ))}
          </>
        )}
      </div>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Novo tipo de work item"
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Cancelar</Button>
            <Button variant="primary" loading={createType.isPending} disabled={!form.name.trim()} onClick={() => createType.mutate()}>
              Criar
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Field label="Nome">
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="Descrição">
            <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={3} />
          </Field>
          <Field label="Ícone">
            <Select value={form.icon} onChange={(e) => setForm({ ...form, icon: e.target.value })}>
              {['icon_clipboard', 'icon_bug', 'icon_book', 'icon_flame', 'icon_crown', 'icon_trophy', 'icon_star'].map((i) => (
                <option key={i} value={i}>
                  {i}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Cor">
            <Select value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })}>
              {['009CCC', 'CC293D', 'E87025', 'F2CB1D', '60AF49', '8661C5'].map((c) => (
                <option key={c} value={c}>
                  #{c}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </Modal>
    </>
  )
}
