import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AdoIcon } from '@/components/AdoIcon'
import {
  Badge,
  Button,
  Empty,
  ErrorBox,
  ExternalButton,
  Field,
  IconButton,
  Input,
  Loading,
  PageHeader,
  Person,
  Section,
  Select,
  StateLabel,
  Table,
  Tabs,
  Textarea,
  TimeAgo,
  cx,
  formatDate,
  type Column
} from '@/components/ui'
import { ado, openExternal, seg, webUrl } from '@/lib/api'
import { useScope } from '@/lib/context'
import { ConfirmModal, InlineNote, errorText } from '../common'
import { definitionWebUrl, folderLabel, pipelinesBase } from '../lib'
import {
  downloadTaskGroupJson,
  taskGroupsWebUrl,
  useTaskGroup,
  useTaskGroupReferences,
  useTaskGroupRevisions
} from './queries'
import type { TaskGroup, TaskGroupInput, TaskGroupRevision, TaskGroupStep } from './types'

type TgTab = 'tasks' | 'history' | 'references'

const CATEGORIES = ['Build', 'Deploy', 'Package', 'Test', 'Utility']

export function TaskGroupDetail() {
  const { taskGroupId } = useParams()
  const { org, project } = useScope()
  const base = pipelinesBase(org, project)
  const navigate = useNavigate()
  const qc = useQueryClient()

  const query = useTaskGroup(org, project, taskGroupId)
  const [tab, setTab] = useState<TgTab>('tasks')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [note, setNote] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('Build')
  const [comment, setComment] = useState('')
  const [inputs, setInputs] = useState<TaskGroupInput[]>([])
  const [tasks, setTasks] = useState<TaskGroupStep[]>([])
  const [selectedStepIdx, setSelectedStepIdx] = useState(0)

  useEffect(() => {
    const tg = query.data
    if (!tg) return
    setName(tg.name ?? '')
    setDescription(tg.description ?? '')
    setCategory(tg.category ?? 'Build')
    setComment('')
    setInputs((tg.inputs ?? []).map((i) => ({ ...i })))
    setTasks((tg.tasks ?? []).map((t) => ({ ...t, inputs: { ...(t.inputs ?? {}) } })))
    setSelectedStepIdx(0)
  }, [query.data])

  const dirty = useMemo(() => {
    const tg = query.data
    if (!tg) return false
    return (
      name !== (tg.name ?? '') ||
      description !== (tg.description ?? '') ||
      category !== (tg.category ?? 'Build') ||
      JSON.stringify(inputs) !== JSON.stringify(tg.inputs ?? []) ||
      JSON.stringify(tasks) !== JSON.stringify(tg.tasks ?? [])
    )
  }, [query.data, name, description, category, inputs, tasks])

  const saveMut = useMutation({
    mutationFn: async () => {
      const tg = query.data!
      const body: TaskGroup = {
        ...tg,
        name: name.trim(),
        friendlyName: name.trim(),
        description,
        category,
        comment: comment.trim() || undefined,
        inputs,
        tasks
      }
      return ado<TaskGroup>({
        org,
        path: `${seg(project)}/_apis/distributedtask/taskgroups/${seg(tg.id)}`,
        method: 'PUT',
        body
      })
    },
    onSuccess: () => {
      setNote({ kind: 'ok', text: 'Task group salvo.' })
      setComment('')
      qc.invalidateQueries({ queryKey: [org, project, 'pipelines', 'taskgroups'] })
      qc.invalidateQueries({ queryKey: [org, project, 'pipelines', 'taskgroup', taskGroupId] })
      qc.invalidateQueries({ queryKey: [org, project, 'pipelines', 'taskgroup', taskGroupId, 'revisions'] })
    },
    onError: (e) => setNote({ kind: 'err', text: errorText(e) })
  })

  const deleteMut = useMutation({
    mutationFn: () =>
      ado({
        org,
        path: `${seg(project)}/_apis/distributedtask/taskgroups/${seg(taskGroupId!)}`,
        method: 'DELETE',
        query: { comment: 'Excluído via DevOps Desktop' }
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [org, project, 'pipelines', 'taskgroups'] })
      navigate(`${base}/taskgroups`, { replace: true })
    }
  })

  if (query.isLoading) return <Loading label="Carregando task group…" />
  if (query.isError) return <ErrorBox error={query.error} onRetry={() => query.refetch()} />
  if (!query.data) return <Empty title="Task group não encontrado" />

  const tg = query.data
  const versionLabel = `v${tg.version?.major ?? 1}.*`
  const categoryOptions = CATEGORIES.includes(category) ? CATEGORIES : [category, ...CATEGORIES]

  const updateInput = (idx: number, patch: Partial<TaskGroupInput>) =>
    setInputs((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)))

  const updateTask = (idx: number, patch: Partial<TaskGroupStep>) =>
    setTasks((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)))

  const moveTask = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir
    if (nextIdx < 0 || nextIdx >= tasks.length) return
    setTasks((prev) => {
      const copy = [...prev]
      const [item] = copy.splice(idx, 1)
      copy.splice(nextIdx, 0, item!)
      return copy
    })
    setSelectedStepIdx(nextIdx)
  }

  return (
    <>
      <PageHeader
        variant="entity"
        title={tg.name}
        subtitle={
          <span className="flex items-center gap-2">
            <Badge>{versionLabel}</Badge>
            {tg.category && <Badge>{tg.category}</Badge>}
            {tg.modifiedBy && (
              <span>
                Modificado por {tg.modifiedBy.displayName} <TimeAgo date={tg.modifiedOn} />
              </span>
            )}
          </span>
        }
        breadcrumb={
          <>
            <Link className="hover:text-fg" to={base}>
              Pipelines
            </Link>
            <span>/</span>
            <Link className="hover:text-fg" to={`${base}/taskgroups`}>
              Task groups
            </Link>
          </>
        }
        actions={
          <>
            <Button
              variant="primary"
              size="sm"
              icon={<AdoIcon name="Save" size={14} />}
              disabled={!dirty || !name.trim()}
              loading={saveMut.isPending}
              onClick={() => saveMut.mutate()}
            >
              Salvar
            </Button>
            <Button size="sm" icon={<AdoIcon name="Download" size={14} />} onClick={() => downloadTaskGroupJson(tg)}>
              Exportar
            </Button>
            <ExternalButton url={taskGroupsWebUrl(org, project, tg.id)} label="Segurança" />
            <Button variant="danger" size="sm" icon={<AdoIcon name="Delete" size={14} />} onClick={() => setConfirmDelete(true)}>
              Excluir
            </Button>
          </>
        }
      >
        <Tabs
          tabs={[
            { key: 'tasks', label: 'Tasks', count: tasks.length },
            { key: 'history', label: 'Histórico' },
            { key: 'references', label: 'Referências' }
          ]}
          value={tab}
          onChange={setTab}
        />
      </PageHeader>

      {note && (
        <div className="px-6 pt-3">
          <InlineNote kind={note.kind}>{note.text}</InlineNote>
        </div>
      )}

      {tab === 'tasks' && (
        <TasksTab
          name={name}
          onNameChange={setName}
          description={description}
          onDescriptionChange={setDescription}
          category={category}
          onCategoryChange={setCategory}
          categoryOptions={categoryOptions}
          comment={comment}
          onCommentChange={setComment}
          inputs={inputs}
          onUpdateInput={updateInput}
          tasks={tasks}
          selectedStepIdx={selectedStepIdx}
          onSelectStep={setSelectedStepIdx}
          onUpdateTask={updateTask}
          onMoveTask={moveTask}
        />
      )}

      {tab === 'history' && <HistoryTab org={org} project={project} taskGroupId={tg.id} />}

      {tab === 'references' && <ReferencesTab org={org} project={project} taskGroupId={tg.id} />}

      <ConfirmModal
        open={confirmDelete}
        title="Excluir task group"
        message={
          <>
            Tem certeza que deseja excluir o task group <strong>{tg.name}</strong>? Pipelines que o referenciam deixarão de funcionar.
          </>
        }
        confirmLabel="Excluir"
        danger
        pending={deleteMut.isPending}
        error={deleteMut.error}
        onConfirm={() => deleteMut.mutate()}
        onClose={() => setConfirmDelete(false)}
      />
    </>
  )
}

function TasksTab({
  name,
  onNameChange,
  description,
  onDescriptionChange,
  category,
  onCategoryChange,
  categoryOptions,
  comment,
  onCommentChange,
  inputs,
  onUpdateInput,
  tasks,
  selectedStepIdx,
  onSelectStep,
  onUpdateTask,
  onMoveTask
}: {
  name: string
  onNameChange: (v: string) => void
  description: string
  onDescriptionChange: (v: string) => void
  category: string
  onCategoryChange: (v: string) => void
  categoryOptions: string[]
  comment: string
  onCommentChange: (v: string) => void
  inputs: TaskGroupInput[]
  onUpdateInput: (idx: number, patch: Partial<TaskGroupInput>) => void
  tasks: TaskGroupStep[]
  selectedStepIdx: number
  onSelectStep: (idx: number) => void
  onUpdateTask: (idx: number, patch: Partial<TaskGroupStep>) => void
  onMoveTask: (idx: number, dir: -1 | 1) => void
}) {
  const [newInputKey, setNewInputKey] = useState('')
  const [newInputVal, setNewInputVal] = useState('')
  const activeStep = tasks[selectedStepIdx]

  const addTaskInput = () => {
    const k = newInputKey.trim()
    if (!k || !activeStep) return
    onUpdateTask(selectedStepIdx, { inputs: { ...activeStep.inputs, [k]: newInputVal } })
    setNewInputKey('')
    setNewInputVal('')
  }

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="grid gap-4 xl:grid-cols-[360px_1fr]">
        <Section title="Propriedades">
          <div className="flex flex-col gap-3 p-3">
            <Field label="Nome">
              <Input value={name} onChange={(e) => onNameChange(e.target.value)} />
            </Field>
            <Field label="Categoria">
              <Select value={category} onChange={(e) => onCategoryChange(e.target.value)} className="w-full">
                {categoryOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Descrição">
              <Textarea value={description} onChange={(e) => onDescriptionChange(e.target.value)} placeholder="Descrição do task group" />
            </Field>
            <Field label="Comentário da alteração" hint="Opcional, registrado no histórico ao salvar">
              <Input value={comment} onChange={(e) => onCommentChange(e.target.value)} placeholder="Ex.: Ajuste de parâmetros" />
            </Field>
          </div>
        </Section>

        <Section title={`Parâmetros (${inputs.length})`}>
          {inputs.length === 0 ? (
            <div className="px-3 py-4 text-sm text-muted">Este task group não define parâmetros de entrada.</div>
          ) : (
            <div className="overflow-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b border-grid-line bg-surface-2 text-left">
                    <th className="colhead h-8 px-3">Nome / Rótulo</th>
                    <th className="colhead h-8 px-3">Tipo</th>
                    <th className="colhead h-8 px-3">Valor padrão</th>
                    <th className="colhead h-8 px-3">Descrição</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {inputs.map((inp, idx) => (
                    <tr key={inp.name + idx}>
                      <td className="px-3 py-2 align-top">
                        <div className="font-mono text-[12px] font-medium">{inp.name}</div>
                        {inp.label && inp.label !== inp.name && <div className="text-[12px] text-muted">{inp.label}</div>}
                        {inp.required && <Badge className="mt-1">Obrigatório</Badge>}
                      </td>
                      <td className="px-3 py-2 align-top text-[12px] text-muted">{inp.type ?? 'string'}</td>
                      <td className="px-3 py-2 align-top">
                        <Input
                          value={inp.defaultValue ?? ''}
                          onChange={(e) => onUpdateInput(idx, { defaultValue: e.target.value })}
                          placeholder="Valor padrão"
                        />
                      </td>
                      <td className="px-3 py-2 align-top">
                        <Input
                          value={inp.helpMarkDown ?? ''}
                          onChange={(e) => onUpdateInput(idx, { helpMarkDown: e.target.value })}
                          placeholder="Descrição do parâmetro"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>
      </div>

      <Section title={`Tasks (${tasks.length})`}>
        {tasks.length === 0 ? (
          <div className="px-3 py-4 text-sm text-muted">Nenhuma task cadastrada neste grupo.</div>
        ) : (
          <div className="grid min-h-[320px] lg:grid-cols-[320px_1fr]">
            <ul className="divide-y divide-border border-b border-border lg:border-r lg:border-b-0">
              {tasks.map((step, idx) => (
                <li
                  key={`${step.task.id}-${idx}`}
                  onClick={() => onSelectStep(idx)}
                  className={cx(
                    'flex cursor-pointer items-center gap-2 px-3 py-2 transition-colors hover:bg-fill',
                    idx === selectedStepIdx && 'bg-row-selected font-semibold'
                  )}
                >
                  <span
                    className={cx('h-6 w-1 shrink-0', step.enabled ? 'bg-zone-done' : 'bg-zone-idle')}
                    aria-hidden
                  />
                  <div className="min-w-0 flex-1">
                    <div className={cx('truncate text-sm', !step.enabled && 'text-muted line-through')}>{step.displayName || 'Task'}</div>
                    <div className="truncate font-mono text-[12px] text-muted">
                      v{step.task.versionSpec} · {Object.keys(step.inputs ?? {}).length} input(s)
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center">
                    <IconButton
                      title="Mover para cima"
                      disabled={idx === 0}
                      onClick={(e) => {
                        e.stopPropagation()
                        onMoveTask(idx, -1)
                      }}
                    >
                      <AdoIcon name="Up" size={14} />
                    </IconButton>
                    <IconButton
                      title="Mover para baixo"
                      disabled={idx === tasks.length - 1}
                      onClick={(e) => {
                        e.stopPropagation()
                        onMoveTask(idx, 1)
                      }}
                    >
                      <AdoIcon name="Down" size={14} />
                    </IconButton>
                  </div>
                </li>
              ))}
            </ul>

            {activeStep && (
              <div className="flex flex-col gap-3 p-4">
                <div className="grid gap-3 md:grid-cols-2">
                  <Field label="Nome de exibição">
                    <Input
                      value={activeStep.displayName}
                      onChange={(e) => onUpdateTask(selectedStepIdx, { displayName: e.target.value })}
                    />
                  </Field>
                  <Field label="Versão da task">
                    <Input
                      value={activeStep.task.versionSpec}
                      onChange={(e) =>
                        onUpdateTask(selectedStepIdx, { task: { ...activeStep.task, versionSpec: e.target.value } })
                      }
                    />
                  </Field>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-sm">
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={activeStep.enabled}
                      onChange={(e) => onUpdateTask(selectedStepIdx, { enabled: e.target.checked })}
                    />
                    Habilitada
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={!!activeStep.continueOnError}
                      onChange={(e) => onUpdateTask(selectedStepIdx, { continueOnError: e.target.checked })}
                    />
                    Continuar em caso de erro
                  </label>
                </div>

                <Field label="Condição">
                  <Input
                    value={activeStep.condition ?? 'succeeded()'}
                    onChange={(e) => onUpdateTask(selectedStepIdx, { condition: e.target.value })}
                    className="font-mono text-[12px]"
                  />
                </Field>

                <div className="border-t border-border pt-3">
                  <div className="text-base font-semibold mb-2">Inputs da task</div>
                  <div className="flex flex-col gap-2">
                    {Object.entries(activeStep.inputs ?? {}).map(([key, val]) => (
                      <div key={key} className="grid items-start gap-2 sm:grid-cols-[200px_1fr]">
                        <span className="truncate pt-1.5 font-mono text-[12px] text-muted" title={key}>
                          {key}
                        </span>
                        {val.includes('\n') || val.length > 80 ? (
                          <Textarea
                            value={val}
                            onChange={(e) =>
                              onUpdateTask(selectedStepIdx, {
                                inputs: { ...activeStep.inputs, [key]: e.target.value }
                              })
                            }
                            className="font-mono text-[12px]"
                          />
                        ) : (
                          <Input
                            value={val}
                            onChange={(e) =>
                              onUpdateTask(selectedStepIdx, {
                                inputs: { ...activeStep.inputs, [key]: e.target.value }
                              })
                            }
                            className="font-mono text-[12px]"
                          />
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
                    <Input
                      className="w-44 font-mono text-[12px]"
                      placeholder="Novo input (chave)"
                      value={newInputKey}
                      onChange={(e) => setNewInputKey(e.target.value)}
                    />
                    <Input
                      className="flex-1 font-mono text-[12px]"
                      placeholder="Valor"
                      value={newInputVal}
                      onChange={(e) => setNewInputVal(e.target.value)}
                    />
                    <Button size="sm" icon={<AdoIcon name="CalculatorAddition" size={14} />} disabled={!newInputKey.trim()} onClick={addTaskInput}>
                      Adicionar input
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </Section>
    </div>
  )
}

function HistoryTab({ org, project, taskGroupId }: { org: string; project: string; taskGroupId: string }) {
  const revisions = useTaskGroupRevisions(org, project, taskGroupId)

  if (revisions.isLoading) return <Loading label="Carregando histórico…" />
  if (revisions.isError) return <ErrorBox error={revisions.error} onRetry={() => revisions.refetch()} />
  const list = revisions.data ?? []
  if (list.length === 0) return <Empty title="Nenhuma revisão registrada" />

  const cols: Column<TaskGroupRevision>[] = [
    {
      key: 'rev',
      header: 'Revisão',
      width: 90,
      align: 'right',
      render: (r) => <span className="narrow font-semibold">#{r.revision}</span>
    },
    {
      key: 'version',
      header: 'Versão',
      width: 90,
      render: (r) => <Badge>v{r.majorVersion ?? 1}.*</Badge>
    },
    {
      key: 'changeType',
      header: 'Tipo',
      width: 110,
      render: (r) => <StateLabel zone={r.changeType === 'delete' ? 'fail' : r.changeType === 'add' ? 'new' : 'done'}>{r.changeType ?? 'update'}</StateLabel>
    },
    {
      key: 'by',
      header: 'Alterado por',
      width: 200,
      render: (r) => <Person identity={r.changedBy} size={18} />
    },
    {
      key: 'date',
      header: 'Data',
      width: 160,
      render: (r) => <span className="text-[12px] text-muted">{formatDate(r.changedDate)}</span>
    },
    {
      key: 'comment',
      header: 'Comentário',
      render: (r) => <span className="text-muted">{r.comment || '—'}</span>
    }
  ]

  return <Table persistKey="pipelines.taskgroup.history" rows={list} columns={cols} rowKey={(r) => r.revision} />
}

function ReferencesTab({ org, project, taskGroupId }: { org: string; project: string; taskGroupId: string }) {
  const base = pipelinesBase(org, project)
  const refs = useTaskGroupReferences(org, project, taskGroupId)

  if (refs.isLoading) return <Loading label="Procurando pipelines que usam este task group…" />
  if (refs.isError) return <ErrorBox error={refs.error} onRetry={() => refs.refetch()} />
  const builds = refs.data?.builds ?? []
  const releases = refs.data?.releases ?? []

  return (
    <div className="grid gap-4 p-6 lg:grid-cols-2">
      <Section title={`Pipelines de build (${builds.length})`}>
        {builds.length === 0 ? (
          <div className="px-3 py-4 text-sm text-muted">Nenhum pipeline de build usa este task group.</div>
        ) : (
          <ul className="divide-y divide-border">
            {builds.map((b) => (
              <li key={b.id} className="flex items-center gap-2 px-3 py-2">
                <Link className="min-w-0 flex-1 truncate font-medium hover:underline" to={`${base}/list/${b.id}`}>
                  {b.name}
                </Link>
                {folderLabel(b.path) && <Badge>{folderLabel(b.path)}</Badge>}
                <IconButton title="Abrir no navegador" onClick={() => openExternal(definitionWebUrl(org, project, b.id))}>
                  <AdoIcon name="NavigateExternalInline" size={14} />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={`Pipelines de release (${releases.length})`}>
        {releases.length === 0 ? (
          <div className="px-3 py-4 text-sm text-muted">Nenhum pipeline de release usa este task group.</div>
        ) : (
          <ul className="divide-y divide-border">
            {releases.map((r) => (
              <li key={r.id} className="flex items-center gap-2 px-3 py-2">
                <Link className="min-w-0 flex-1 truncate font-medium hover:underline" to={`${base}/releases/${r.id}`}>
                  {r.name}
                </Link>
                {r.environments?.map((env) => (
                  <Badge key={env}>{env}</Badge>
                ))}
                <IconButton title="Abrir no navegador" onClick={() => openExternal(webUrl(org, `${seg(project)}/_release?definitionId=${r.id}`))}>
                  <AdoIcon name="NavigateExternalInline" size={14} />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  )
}
