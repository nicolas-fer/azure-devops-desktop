import { AdoIcon } from '@/components/AdoIcon'
import { useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ado, seg, type Team } from '@/lib/api'
import {
  Button,
  Empty,
  ErrorBox,
  Field,
  IconButton,
  Input,
  Loading,
  Modal,
  Section,
  Select,
  Table,
  Textarea,
  Toolbar,
  ToolbarGroup
} from '@/components/ui'
import { errMsg } from '../shared'

interface WorkItemTemplateRef {
  id: string
  name: string
  description?: string
  workItemTypeName: string
  fields?: Record<string, string>
}

interface WorkItemTypeDto {
  name: string
  description?: string
}

type Dialog =
  | { kind: 'create' }
  | { kind: 'edit'; template: WorkItemTemplateRef }
  | { kind: 'delete'; template: WorkItemTemplateRef }
  | null

const SUGGESTED_FIELDS = [
  'System.Title',
  'System.Description',
  'System.Tags',
  'System.AreaPath',
  'System.IterationPath',
  'Microsoft.VSTS.Common.Priority',
  'Microsoft.VSTS.Common.AcceptanceCriteria'
]

export function TeamTemplates({ org, project, team }: { org: string; project: string; team: Team }) {
  const qc = useQueryClient()
  const base = `${seg(project)}/${seg(team.name)}/_apis/wit/templates`
  const [typeFilter, setTypeFilter] = useState('')
  const [dialog, setDialog] = useState<Dialog>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const types = useQuery({
    queryKey: ['ps', org, project, 'wit-types'],
    queryFn: async () => (await ado<{ value: WorkItemTypeDto[] }>({ org, path: `${seg(project)}/_apis/wit/workitemtypes` })).value ?? []
  })

  const templates = useQuery({
    queryKey: ['ps', org, project, 'team-templates', team.id],
    queryFn: async () => (await ado<{ value: WorkItemTemplateRef[] }>({ org, path: base })).value ?? []
  })

  const invalidate = () => qc.invalidateQueries({ queryKey: ['ps', org, project, 'team-templates', team.id] })

  const save = useMutation({
    mutationFn: (v: { id?: string; name: string; description: string; workItemTypeName: string; fields: Record<string, string> }) =>
      v.id
        ? ado({
            org,
            method: 'PUT',
            path: `${base}/${seg(v.id)}`,
            body: { id: v.id, name: v.name, description: v.description, workItemTypeName: v.workItemTypeName, fields: v.fields }
          })
        : ado({
            org,
            method: 'POST',
            path: base,
            body: { name: v.name, description: v.description, workItemTypeName: v.workItemTypeName, fields: v.fields }
          }),
    onSuccess: () => {
      setDialog(null)
      setError(null)
      invalidate()
    },
    onError: (e) => setError(errMsg(e))
  })

  const remove = useMutation({
    mutationFn: (t: WorkItemTemplateRef) => ado({ org, method: 'DELETE', path: `${base}/${seg(t.id)}` }),
    onSuccess: () => {
      setDialog(null)
      setError(null)
      invalidate()
    },
    onError: (e) => setError(errMsg(e))
  })

  const shown = useMemo(() => {
    const list = templates.data ?? []
    if (!typeFilter) return list
    return list.filter((t) => t.workItemTypeName === typeFilter)
  }, [templates.data, typeFilter])

  const copyLink = async (t: WorkItemTemplateRef) => {
    const url = `https://dev.azure.com/${org}/${seg(project)}/_workitems/create/${seg(t.workItemTypeName)}?templateId=${t.id}&ownerId=${team.id}`
    try {
      await navigator.clipboard.writeText(url)
      setCopiedId(t.id)
      setTimeout(() => setCopiedId((cur) => (cur === t.id ? null : cur)), 2000)
    } catch {
      setError('Não foi possível copiar o link para a área de transferência.')
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Toolbar variant="command" className="mx-0! my-0!">
        <ToolbarGroup>
          <span className="colhead">Tipo de work item</span>
          <Select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="w-56">
            <option value="">Todos os tipos</option>
            {(types.data ?? []).map((wt) => (
              <option key={wt.name} value={wt.name}>
                {wt.name}
              </option>
            ))}
          </Select>
        </ToolbarGroup>
        <ToolbarGroup end>
          <Button
            variant="primary"
            icon={<AdoIcon name="CalculatorAddition" size={16} className="size-3.5" />}
            onClick={() => {
              setError(null)
              setDialog({ kind: 'create' })
            }}
          >
            Novo template
          </Button>
        </ToolbarGroup>
      </Toolbar>

      {templates.isLoading && <Loading label="Carregando templates…" />}
      {templates.isError && <ErrorBox error={templates.error} onRetry={() => templates.refetch()} />}
      {error && !dialog && <ErrorBox error={error} className="mx-0 my-0" />}

      {templates.data &&
        (shown.length === 0 ? (
          <Empty title="Nenhum template encontrado para este filtro" />
        ) : (
          <Section title={`Templates (${shown.length})`}>
            <Table
              persistKey="projectSettings.teamSettings.templates"
              rows={shown}
              rowKey={(t) => t.id}
              columns={[
                { key: 'name', header: 'Nome', render: (t) => <span className="font-semibold">{t.name}</span>, sortValue: (t) => t.name },
                { key: 'type', header: 'Tipo', render: (t) => <span>{t.workItemTypeName}</span>, sortValue: (t) => t.workItemTypeName },
                { key: 'desc', header: 'Descrição', render: (t) => <span className="text-muted">{t.description || '—'}</span> },
                {
                  key: 'act',
                  header: '',
                  align: 'right',
                  width: 120,
                  render: (t) => (
                    <span className="flex justify-end gap-1">
                      <IconButton title="Copiar link do template" onClick={() => copyLink(t)}>
                        {copiedId === t.id ? <AdoIcon name="Completed" size={16} className="size-3.5 text-done-ink" /> : <AdoIcon name="Copy" size={16} className="size-3.5" />}
                      </IconButton>
                      <IconButton
                        title={`Editar ${t.name}`}
                        onClick={() => {
                          setError(null)
                          setDialog({ kind: 'edit', template: t })
                        }}
                      >
                        <AdoIcon name="Edit" size={16} className="size-3.5" />
                      </IconButton>
                      <IconButton
                        title={`Excluir ${t.name}`}
                        onClick={() => {
                          setError(null)
                          setDialog({ kind: 'delete', template: t })
                        }}
                      >
                        <AdoIcon name="Delete" size={16} className="size-3.5" />
                      </IconButton>
                    </span>
                  )
                }
              ]}
            />
          </Section>
        ))}

      {(dialog?.kind === 'create' || dialog?.kind === 'edit') && (
        <TemplateModal
          org={org}
          base={base}
          types={types.data ?? []}
          defaultType={typeFilter || types.data?.[0]?.name || 'Task'}
          editing={dialog.kind === 'edit' ? dialog.template : null}
          busy={save.isPending}
          error={error}
          onSubmit={(v) => save.mutate(v)}
          onClose={() => {
            setDialog(null)
            setError(null)
          }}
        />
      )}

      {dialog?.kind === 'delete' && (
        <Modal
          open
          onClose={() => !remove.isPending && setDialog(null)}
          title="Excluir template"
          width={440}
          footer={
            <>
              <Button onClick={() => setDialog(null)} disabled={remove.isPending}>
                Cancelar
              </Button>
              <Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate(dialog.template)}>
                Excluir
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3 text-sm">
            <div>
              Tem certeza que deseja excluir o template <b>{dialog.template.name}</b>?
            </div>
            {error && <ErrorBox error={error} className="mx-0 my-0" />}
          </div>
        </Modal>
      )}
    </div>
  )
}

function TemplateModal({
  org,
  base,
  types,
  defaultType,
  editing,
  busy,
  error,
  onSubmit,
  onClose
}: {
  org: string
  base: string
  types: WorkItemTypeDto[]
  defaultType: string
  editing: WorkItemTemplateRef | null
  busy: boolean
  error: string | null
  onSubmit: (v: { id?: string; name: string; description: string; workItemTypeName: string; fields: Record<string, string> }) => void
  onClose: () => void
}) {
  const detail = useQuery({
    queryKey: ['ps', org, 'template-detail', editing?.id],
    enabled: !!editing?.id,
    queryFn: () => ado<WorkItemTemplateRef>({ org, path: `${base}/${seg(editing!.id)}` })
  })

  const [name, setName] = useState(editing?.name ?? '')
  const [description, setDescription] = useState(editing?.description ?? '')
  const [workItemTypeName, setWorkItemTypeName] = useState(editing?.workItemTypeName ?? defaultType)
  const [pairs, setPairs] = useState<{ key: string; value: string }[]>(() => {
    const f = editing?.fields ?? {}
    const entries = Object.entries(f).map(([key, value]) => ({ key, value }))
    return entries.length ? entries : [{ key: 'System.Title', value: '' }]
  })
  const [hydrated, setHydrated] = useState(false)

  if (editing && detail.data && !hydrated) {
    setHydrated(true)
    const entries = Object.entries(detail.data.fields ?? {}).map(([key, value]) => ({ key, value }))
    if (entries.length) setPairs(entries)
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !workItemTypeName || busy) return
    const fields: Record<string, string> = {}
    for (const p of pairs) {
      if (p.key.trim()) fields[p.key.trim()] = p.value
    }
    onSubmit({
      id: editing?.id,
      name: name.trim(),
      description: description.trim(),
      workItemTypeName,
      fields
    })
  }

  return (
    <Modal
      open
      onClose={() => !busy && onClose()}
      title={editing ? `Editar ${editing.name}` : 'Novo template'}
      width={560}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            Cancelar
          </Button>
          <Button variant="primary" type="submit" form="template-modal-form" loading={busy} disabled={!name.trim()}>
            {editing ? 'Salvar' : 'Criar'}
          </Button>
        </>
      }
    >
      <form id="template-modal-form" onSubmit={submit} className="flex flex-col gap-3">
        {editing && detail.isLoading && <Loading label="Carregando campos do template…" />}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nome">
            <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={256} />
          </Field>
          <Field label="Tipo de work item">
            <Select
              value={workItemTypeName}
              disabled={!!editing}
              onChange={(e) => setWorkItemTypeName(e.target.value)}
              className="w-full"
            >
              {types.length > 0 ? (
                types.map((wt) => (
                  <option key={wt.name} value={wt.name}>
                    {wt.name}
                  </option>
                ))
              ) : (
                <option value={workItemTypeName}>{workItemTypeName}</option>
              )}
            </Select>
          </Field>
        </div>
        <Field label="Descrição">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
        </Field>
        <div className="flex items-center justify-between">
          <span className="colhead">Campos preenchidos</span>
          <Button
            size="sm"
            icon={<AdoIcon name="CalculatorAddition" size={16} className="size-3.5" />}
            onClick={() => setPairs((prev) => [...prev, { key: '', value: '' }])}
          >
            Adicionar campo
          </Button>
        </div>
        <div className="flex flex-col gap-2">
          {pairs.map((p, idx) => (
            <div key={idx} className="grid grid-cols-[1fr_1fr_32px] items-center gap-2">
              <Input
                list="wit-field-suggestions"
                value={p.key}
                placeholder="Ex.: System.Title"
                onChange={(e) => setPairs((prev) => prev.map((x, i) => (i === idx ? { ...x, key: e.target.value } : x)))}
              />
              <Input
                value={p.value}
                placeholder="Valor"
                onChange={(e) => setPairs((prev) => prev.map((x, i) => (i === idx ? { ...x, value: e.target.value } : x)))}
              />
              <IconButton title="Remover campo" onClick={() => setPairs((prev) => prev.filter((_, i) => i !== idx))}>
                <AdoIcon name="Delete" size={16} className="size-3.5" />
              </IconButton>
            </div>
          ))}
          <datalist id="wit-field-suggestions">
            {SUGGESTED_FIELDS.map((f) => (
              <option key={f} value={f} />
            ))}
          </datalist>
        </div>
        {error && <ErrorBox error={error} className="mx-0 my-0" />}
      </form>
    </Modal>
  )
}
