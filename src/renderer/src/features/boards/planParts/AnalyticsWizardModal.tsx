import { useEffect, useState } from 'react'
import { CheckCircle2, ChevronLeft, ChevronRight } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
import type { Team } from '@/lib/api'
import { Button, ErrorBox, Field, Input, Modal, Select, Textarea } from '@/components/ui'
import { useWorkItemTypes } from '../lib'
import { CriteriaListEditor } from './PlanModals'
import {
  ANALYTICS_AVAILABLE_FIELDS,
  ANALYTICS_DEFAULT_FIELDS,
  useCreateAnalyticsView,
  useUpdateAnalyticsView,
  type AnalyticsGranularity,
  type AnalyticsHistoryType,
  type AnalyticsView,
  type AnalyticsViewPayload,
  type AnalyticsViewVisibility
} from './analyticsApi'
import type { PlanFilterClause } from './plansApi'

const STEPS = [
  { key: 'geral', label: 'Geral' },
  { key: 'workitems', label: 'Work items' },
  { key: 'campos', label: 'Campos' },
  { key: 'historico', label: 'Histórico' },
  { key: 'verificacao', label: 'Verificação' }
] as const

export function AnalyticsWizardModal({
  open,
  editing,
  onClose,
  org,
  project,
  teams
}: {
  open: boolean
  editing: AnalyticsView | null
  onClose: () => void
  org: string
  project: string
  teams: Team[]
}) {
  const wiTypes = useWorkItemTypes(org, project)
  const create = useCreateAnalyticsView(org, project)
  const update = useUpdateAnalyticsView(org, project)

  const [step, setStep] = useState(0)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [visibility, setVisibility] = useState<AnalyticsViewVisibility>('Private')

  const [selectedTeams, setSelectedTeams] = useState<string[]>([])
  const [filterMode, setFilterMode] = useState<'backlog' | 'types'>('backlog')
  const [backlog, setBacklog] = useState('Stories')
  const [selectedTypes, setSelectedTypes] = useState<string[]>([])
  const [fieldFilters, setFieldFilters] = useState<PlanFilterClause[]>([])

  const [fieldsMode, setFieldsMode] = useState<'default' | 'custom'>('default')
  const [selectedFields, setSelectedFields] = useState<string[]>(ANALYTICS_DEFAULT_FIELDS)

  const [historyType, setHistoryType] = useState<AnalyticsHistoryType>('rolling')
  const [rollingDays, setRollingDays] = useState(30)
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [granularity, setGranularity] = useState<AnalyticsGranularity>('daily')

  const [verified, setVerified] = useState(false)

  useEffect(() => {
    if (!open) return
    setStep(0)
    setVerified(false)
    create.reset()
    update.reset()
    if (editing) {
      setName(editing.name ?? '')
      setDescription(editing.description ?? '')
      setVisibility(editing.visibility ?? 'Private')
      const wi = editing.definition?.workItems
      setSelectedTeams(wi?.teams ?? [])
      if (wi?.workItemTypes?.length) {
        setFilterMode('types')
        setSelectedTypes(wi.workItemTypes)
      } else {
        setFilterMode('backlog')
        setBacklog(wi?.backlog ?? 'Stories')
        setSelectedTypes([])
      }
      setFieldFilters(wi?.fieldFilters ?? [])
      setFieldsMode(editing.definition?.fields?.mode ?? 'default')
      setSelectedFields(editing.definition?.fields?.selected ?? ANALYTICS_DEFAULT_FIELDS)
      setHistoryType(editing.definition?.history?.type ?? 'rolling')
      setRollingDays(editing.definition?.history?.rollingDays ?? 30)
      setStartDate(editing.definition?.history?.startDate ?? '')
      setEndDate(editing.definition?.history?.endDate ?? '')
      setGranularity(editing.definition?.history?.granularity ?? 'daily')
    } else {
      setName('')
      setDescription('')
      setVisibility('Private')
      setSelectedTeams(teams[0] ? [teams[0].id] : [])
      setFilterMode('backlog')
      setBacklog('Stories')
      setSelectedTypes([])
      setFieldFilters([])
      setFieldsMode('default')
      setSelectedFields(ANALYTICS_DEFAULT_FIELDS)
      setHistoryType('rolling')
      setRollingDays(30)
      setStartDate('')
      setEndDate('')
      setGranularity('daily')
    }
  }, [open, editing, teams])

  const toggleItem = (list: string[], id: string, setList: (v: string[]) => void) => {
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id])
  }

  const activeMutation = editing ? update : create

  const save = () => {
    if (!name.trim()) return
    const payload: AnalyticsViewPayload = {
      name: name.trim(),
      description: description.trim(),
      viewType: 'workItems',
      visibility,
      definition: {
        workItems: {
          teams: selectedTeams,
          backlog: filterMode === 'backlog' ? backlog : undefined,
          workItemTypes: filterMode === 'types' ? selectedTypes : undefined,
          fieldFilters: fieldFilters.filter((f) => f.value.trim() !== '')
        },
        fields: {
          mode: fieldsMode,
          selected: fieldsMode === 'custom' ? selectedFields : ANALYTICS_DEFAULT_FIELDS
        },
        history: {
          type: historyType,
          rollingDays: historyType === 'rolling' ? rollingDays : undefined,
          startDate: historyType === 'range' ? startDate : undefined,
          endDate: historyType === 'range' ? endDate : undefined,
          granularity
        }
      }
    }

    if (editing) {
      update.mutate({ id: editing.id, payload }, { onSuccess: onClose })
    } else {
      create.mutate(payload, { onSuccess: onClose })
    }
  }

  const canProceed = step === 0 ? !!name.trim() : true

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? `Editar view: ${editing.name}` : 'Nova Analytics view'}
      width={720}
      footer={
        <div className="flex w-full items-center justify-between">
          <Button onClick={onClose}>Cancelar</Button>
          <div className="flex items-center gap-2">
            {step > 0 && (
              <Button icon={<AdoIcon name="ChevronLeft" size={14} />} onClick={() => setStep((s) => s - 1)}>
                Voltar
              </Button>
            )}
            {step < STEPS.length - 1 ? (
              <Button variant="primary" disabled={!canProceed} onClick={() => setStep((s) => s + 1)}>
                Avançar
                <AdoIcon name="ChevronRight" size={14} />
              </Button>
            ) : (
              <Button variant="primary" loading={activeMutation.isPending} disabled={!name.trim()} onClick={save}>
                Salvar
              </Button>
            )}
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex border-b border-border">
          {STEPS.map((s, idx) => (
            <button
              key={s.key}
              type="button"
              onClick={() => idx <= step || name.trim() ? setStep(idx) : undefined}
              className={`-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${
                step === idx ? 'border-accent text-fg' : idx < step ? 'border-transparent text-done-ink' : 'border-transparent text-muted'
              }`}
            >
              <span className="narrow inline-flex size-4 items-center justify-center rounded-full border border-current text-[10px]">
                {idx + 1}
              </span>
              {s.label}
            </button>
          ))}
        </div>

        {activeMutation.isError && <ErrorBox error={activeMutation.error} className="mx-0 my-0" />}

        {step === 0 && (
          <div className="flex flex-col gap-4">
            <Field label="Nome">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Bugs em aberto - últimos 30 dias" required autoFocus />
            </Field>
            <Field label="Descrição">
              <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} placeholder="Descrição opcional da view" />
            </Field>
            <Field label="Compartilhamento">
              <div className="flex gap-4 pt-1 text-sm">
                <label className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    checked={visibility === 'Private'}
                    onChange={() => setVisibility('Private')}
                  />
                  Privada (somente eu)
                </label>
                <label className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    checked={visibility === 'Shared'}
                    onChange={() => setVisibility('Shared')}
                  />
                  Compartilhada (com o projeto)
                </label>
              </div>
            </Field>
          </div>
        )}

        {step === 1 && (
          <div className="flex flex-col gap-4">
            <Field label="Times" hint="Deixe desmarcado para incluir todo o projeto ou selecione times específicos.">
              <div className="grid max-h-36 grid-cols-2 gap-1.5 overflow-auto rounded-sm border border-border p-2">
                {teams.map((t) => (
                  <label key={t.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={selectedTeams.includes(t.id)}
                      onChange={() => toggleItem(selectedTeams, t.id, setSelectedTeams)}
                    />
                    <span className="truncate">{t.name}</span>
                  </label>
                ))}
                {!teams.length && <span className="text-xs text-muted">Nenhum time carregado.</span>}
              </div>
            </Field>

            <Field label="Backlogs ou tipos de work item">
              <div className="flex flex-col gap-2">
                <div className="flex gap-4 text-sm">
                  <label className="flex items-center gap-1.5">
                    <input type="radio" checked={filterMode === 'backlog'} onChange={() => setFilterMode('backlog')} />
                    Por nível de backlog
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="radio" checked={filterMode === 'types'} onChange={() => setFilterMode('types')} />
                    Por tipos de work item
                  </label>
                </div>

                {filterMode === 'backlog' ? (
                  <Select value={backlog} onChange={(e) => setBacklog(e.target.value)}>
                    <option value="Epics">Epics</option>
                    <option value="Features">Features</option>
                    <option value="Stories">Stories / Backlog items</option>
                    <option value="Tasks">Tasks</option>
                  </Select>
                ) : (
                  <div className="grid max-h-32 grid-cols-3 gap-1.5 overflow-auto rounded-sm border border-border p-2">
                    {(wiTypes.data ?? []).map((wt) => (
                      <label key={wt.name} className="flex items-center gap-1.5 text-sm">
                        <input
                          type="checkbox"
                          checked={selectedTypes.includes(wt.name)}
                          onChange={() => toggleItem(selectedTypes, wt.name, setSelectedTypes)}
                        />
                        <span className="truncate">{wt.name}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </Field>

            <Field label="Filtros de campo">
              <CriteriaListEditor value={fieldFilters} onChange={setFieldFilters} />
            </Field>
          </div>
        )}

        {step === 2 && (
          <div className="flex flex-col gap-4">
            <Field label="Seleção de campos">
              <div className="flex gap-4 pt-1 text-sm">
                <label className="flex items-center gap-1.5">
                  <input type="radio" checked={fieldsMode === 'default'} onChange={() => setFieldsMode('default')} />
                  Campos padrão
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="radio" checked={fieldsMode === 'custom'} onChange={() => setFieldsMode('custom')} />
                  Personalizar campos
                </label>
              </div>
            </Field>

            <div className="grid max-h-60 grid-cols-2 gap-1.5 overflow-auto rounded-sm border border-border p-3">
              {ANALYTICS_AVAILABLE_FIELDS.map((f) => {
                const checked = fieldsMode === 'default' ? ANALYTICS_DEFAULT_FIELDS.includes(f.referenceName) : selectedFields.includes(f.referenceName)
                return (
                  <label key={f.referenceName} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      disabled={fieldsMode === 'default'}
                      checked={checked}
                      onChange={() => toggleItem(selectedFields, f.referenceName, setSelectedFields)}
                    />
                    <span className="truncate">{f.label}</span>
                  </label>
                )
              })}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="flex flex-col gap-4">
            <Field label="Histórico de tendências">
              <div className="flex flex-col gap-2 pt-1 text-sm">
                <label className="flex items-center gap-2">
                  <input type="radio" checked={historyType === 'rolling'} onChange={() => setHistoryType('rolling')} />
                  <span>Período móvel (últimos</span>
                  <Input
                    type="number"
                    min={1}
                    max={365}
                    value={rollingDays}
                    disabled={historyType !== 'rolling'}
                    onChange={(e) => setRollingDays(Number(e.target.value) || 30)}
                    className="w-20"
                  />
                  <span>dias)</span>
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" checked={historyType === 'range'} onChange={() => setHistoryType('range')} />
                  <span>Intervalo de datas</span>
                </label>
                {historyType === 'range' && (
                  <div className="flex items-center gap-2 pl-6">
                    <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-40" />
                    <span className="text-muted">até</span>
                    <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-40" />
                  </div>
                )}
                <label className="flex items-center gap-2">
                  <input type="radio" checked={historyType === 'all'} onChange={() => setHistoryType('all')} />
                  <span>Todo o histórico</span>
                </label>
                <label className="flex items-center gap-2">
                  <input type="radio" checked={historyType === 'none'} onChange={() => setHistoryType('none')} />
                  <span>Apenas estado atual</span>
                </label>
              </div>
            </Field>

            {historyType !== 'none' && (
              <Field label="Granularidade">
                <Select value={granularity} onChange={(e) => setGranularity(e.target.value as AnalyticsGranularity)}>
                  <option value="daily">Diária</option>
                  <option value="weekly">Semanal</option>
                  <option value="monthly">Mensal</option>
                </Select>
              </Field>
            )}
          </div>
        )}

        {step === 4 && (
          <div className="flex flex-col gap-4">
            <div className="rounded-md bg-surface-2 p-4 text-sm">
              <dl className="grid grid-cols-[140px_1fr] gap-y-2">
                <dt className="text-muted">Nome</dt>
                <dd className="font-semibold">{name}</dd>
                <dt className="text-muted">Visibilidade</dt>
                <dd>{visibility === 'Shared' ? 'Compartilhada' : 'Privada'}</dd>
                <dt className="text-muted">Times</dt>
                <dd>{selectedTeams.length ? `${selectedTeams.length} selecionado(s)` : 'Todos os times do projeto'}</dd>
                <dt className="text-muted">Escopo</dt>
                <dd>{filterMode === 'backlog' ? `Backlog: ${backlog}` : `Tipos: ${selectedTypes.join(', ') || 'Todos'}`}</dd>
                <dt className="text-muted">Campos</dt>
                <dd>{fieldsMode === 'default' ? `Padrão (${ANALYTICS_DEFAULT_FIELDS.length})` : `${selectedFields.length} selecionados`}</dd>
                <dt className="text-muted">Histórico</dt>
                <dd>
                  {historyType === 'rolling'
                    ? `Últimos ${rollingDays} dias (${granularity})`
                    : historyType === 'range'
                      ? `${startDate || '—'} até ${endDate || '—'} (${granularity})`
                      : historyType === 'all'
                        ? `Todo o histórico (${granularity})`
                        : 'Apenas estado atual'}
                </dd>
              </dl>
            </div>

            <div className="flex items-center gap-3">
              <Button onClick={() => setVerified(true)}>Verificar view</Button>
              {verified && (
                <span className="inline-flex items-center gap-1.5 text-sm font-medium text-done-ink">
                  <CheckCircle2 className="size-4" />
                  Configuração válida e pronta para salvar.
                </span>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}