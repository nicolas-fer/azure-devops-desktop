import { useEffect, useState, type FormEvent } from 'react'
import { ArrowUp, ArrowDown } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
import type { Team } from '@/lib/api'
import { Button, ErrorBox, Field, IconButton, Input, Modal, Select, Textarea } from '@/components/ui'
import { useBacklogLevels } from '../lib'
import {
  BACKLOG_LEVEL_FALLBACKS,
  DEFAULT_CARD_FIELDS,
  PLAN_FIELD_OPTIONS,
  PLAN_OPERATOR_OPTIONS,
  useCreatePlan,
  useDeletePlan,
  type DeliveryPlan,
  type PlanFilterClause,
  type TeamBacklogMapping
} from './plansApi'

function TeamBacklogRowEditor({
  org,
  project,
  teams,
  mapping,
  index,
  total,
  onChange,
  onRemove,
  onMove
}: {
  org: string
  project: string
  teams: Team[]
  mapping: TeamBacklogMapping
  index: number
  total: number
  onChange: (next: TeamBacklogMapping) => void
  onRemove: () => void
  onMove?: (dir: -1 | 1) => void
}) {
  const selectedTeam = teams.find((t) => t.id === mapping.teamId)
  const levels = useBacklogLevels(org, project, selectedTeam?.name ?? '')
  const options = levels.data?.length
    ? levels.data.map((l) => ({ id: l.id, name: l.name }))
    : BACKLOG_LEVEL_FALLBACKS

  return (
    <div className="flex items-center gap-2">
      <Select
        value={mapping.teamId}
        onChange={(e) => onChange({ ...mapping, teamId: e.target.value })}
        className="min-w-0 flex-1"
        aria-label="Time"
      >
        {teams.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </Select>
      <Select
        value={mapping.categoryReferenceName}
        onChange={(e) => onChange({ ...mapping, categoryReferenceName: e.target.value })}
        className="w-40"
        aria-label="Nível de backlog"
      >
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </Select>
      {onMove && (
        <>
          <IconButton title="Mover para cima" disabled={index === 0} onClick={() => onMove(-1)}>
            <ArrowUp className="size-3.5" />
          </IconButton>
          <IconButton title="Mover para baixo" disabled={index === total - 1} onClick={() => onMove(1)}>
            <ArrowDown className="size-3.5" />
          </IconButton>
        </>
      )}
      <IconButton title="Remover time" disabled={total <= 1} onClick={onRemove}>
        <AdoIcon name="Delete" size={14} />
      </IconButton>
    </div>
  )
}

export function TeamBacklogListEditor({
  org,
  project,
  teams,
  value,
  onChange,
  allowReorder
}: {
  org: string
  project: string
  teams: Team[]
  value: TeamBacklogMapping[]
  onChange: (next: TeamBacklogMapping[]) => void
  allowReorder?: boolean
}) {
  const addRow = () => {
    const used = new Set(value.map((v) => v.teamId))
    const nextTeam = teams.find((t) => !used.has(t.id)) ?? teams[0]
    if (!nextTeam) return
    onChange([...value, { teamId: nextTeam.id, categoryReferenceName: 'Microsoft.RequirementCategory' }])
  }

  const move = (idx: number, dir: -1 | 1) => {
    const target = idx + dir
    if (target < 0 || target >= value.length) return
    const copy = [...value]
    const [item] = copy.splice(idx, 1)
    copy.splice(target, 0, item!)
    onChange(copy)
  }

  return (
    <div className="flex flex-col gap-2">
      {value.map((m, i) => (
        <TeamBacklogRowEditor
          key={`${m.teamId}-${i}`}
          org={org}
          project={project}
          teams={teams}
          mapping={m}
          index={i}
          total={value.length}
          onChange={(next) => onChange(value.map((row, idx) => (idx === i ? next : row)))}
          onRemove={() => onChange(value.filter((_, idx) => idx !== i))}
          onMove={allowReorder ? (dir) => move(i, dir) : undefined}
        />
      ))}
      <div>
        <Button size="sm" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={addRow} disabled={!teams.length || value.length >= 15}>
          Adicionar time
        </Button>
      </div>
    </div>
  )
}

export function CriteriaListEditor({
  value,
  onChange
}: {
  value: PlanFilterClause[]
  onChange: (next: PlanFilterClause[]) => void
}) {
  const addClause = () => {
    onChange([...value, { fieldName: 'System.State', operator: '=', value: '' }])
  }

  return (
    <div className="flex flex-col gap-2">
      {value.map((c, i) => (
        <div key={i} className="flex items-center gap-2">
          <Select
            value={c.fieldName}
            onChange={(e) => onChange(value.map((row, idx) => (idx === i ? { ...row, fieldName: e.target.value } : row)))}
            className="min-w-0 flex-1"
            aria-label="Campo"
          >
            {PLAN_FIELD_OPTIONS.map((f) => (
              <option key={f.referenceName} value={f.referenceName}>
                {f.label}
              </option>
            ))}
            {!PLAN_FIELD_OPTIONS.some((f) => f.referenceName === c.fieldName) && (
              <option value={c.fieldName}>{c.fieldName}</option>
            )}
          </Select>
          <Select
            value={c.operator}
            onChange={(e) => onChange(value.map((row, idx) => (idx === i ? { ...row, operator: e.target.value } : row)))}
            className="w-36"
            aria-label="Operador"
          >
            {PLAN_OPERATOR_OPTIONS.map((op) => (
              <option key={op} value={op}>
                {op}
              </option>
            ))}
          </Select>
          <Input
            value={c.value}
            onChange={(e) => onChange(value.map((row, idx) => (idx === i ? { ...row, value: e.target.value } : row)))}
            placeholder="Valor"
            className="min-w-0 flex-1"
          />
          <IconButton title="Remover critério" onClick={() => onChange(value.filter((_, idx) => idx !== i))}>
            <AdoIcon name="Delete" size={14} />
          </IconButton>
        </div>
      ))}
      <div>
        <Button size="sm" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={addClause}>
          Adicionar critério
        </Button>
      </div>
    </div>
  )
}

export function NewPlanModal({
  open,
  onClose,
  org,
  project,
  teams,
  onCreated
}: {
  open: boolean
  onClose: () => void
  org: string
  project: string
  teams: Team[]
  onCreated: (plan: DeliveryPlan) => void
}) {
  const create = useCreatePlan(org, project)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [mappings, setMappings] = useState<TeamBacklogMapping[]>([])
  const [criteria, setCriteria] = useState<PlanFilterClause[]>([])

  useEffect(() => {
    if (open) {
      setName('')
      setDescription('')
      setMappings(teams[0] ? [{ teamId: teams[0].id, categoryReferenceName: 'Microsoft.RequirementCategory' }] : [])
      setCriteria([])
      create.reset()
    }
  }, [open, teams])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim() || !mappings.length) return
    create.mutate(
      {
        name: name.trim(),
        description: description.trim(),
        properties: {
          teamBacklogMappings: mappings,
          criteria: criteria.filter((c) => c.value.trim() !== ''),
          cardSettings: { fields: DEFAULT_CARD_FIELDS }
        }
      },
      {
        onSuccess: (plan) => {
          onClose()
          onCreated(plan)
        }
      }
    )
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Novo plano de entrega"
      width={660}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            type="submit"
            form="new-plan-form"
            variant="primary"
            loading={create.isPending}
            disabled={!name.trim() || !mappings.length}
          >
            Criar
          </Button>
        </>
      }
    >
      <form id="new-plan-form" onSubmit={submit} className="flex flex-col gap-4">
        {create.isError && <ErrorBox error={create.error} className="mx-0 my-0" />}
        <Field label="Nome">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Roadmap Q1" required autoFocus />
        </Field>
        <Field label="Descrição">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Descrição opcional do plano" rows={2} />
        </Field>
        <Field label="Times" hint="Selecione um ou mais times e o nível de backlog a exibir na linha do tempo.">
          <TeamBacklogListEditor org={org} project={project} teams={teams} value={mappings} onChange={setMappings} />
        </Field>
        <Field label="Critérios de campo" hint="Filtros opcionais aplicados aos work items do plano.">
          <CriteriaListEditor value={criteria} onChange={setCriteria} />
        </Field>
      </form>
    </Modal>
  )
}

export function CopyPlanModal({
  plan,
  onClose,
  org,
  project
}: {
  plan: DeliveryPlan | null
  onClose: () => void
  org: string
  project: string
}) {
  const create = useCreatePlan(org, project)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')

  useEffect(() => {
    if (plan) {
      setName(`${plan.name} - Cópia`)
      setDescription(plan.description ?? '')
      create.reset()
    }
  }, [plan])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!plan || !name.trim()) return
    create.mutate(
      {
        name: name.trim(),
        description: description.trim(),
        properties: plan.properties ?? { teamBacklogMappings: [] }
      },
      { onSuccess: onClose }
    )
  }

  return (
    <Modal
      open={!!plan}
      onClose={onClose}
      title="Copiar plano"
      width={480}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button type="submit" form="copy-plan-form" variant="primary" loading={create.isPending} disabled={!name.trim()}>
            Copiar
          </Button>
        </>
      }
    >
      <form id="copy-plan-form" onSubmit={submit} className="flex flex-col gap-3">
        {create.isError && <ErrorBox error={create.error} className="mx-0 my-0" />}
        <Field label="Nome da cópia">
          <Input value={name} onChange={(e) => setName(e.target.value)} required autoFocus />
        </Field>
        <Field label="Descrição">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
        </Field>
      </form>
    </Modal>
  )
}

export function DeletePlanModal({
  plan,
  onClose,
  org,
  project
}: {
  plan: DeliveryPlan | null
  onClose: () => void
  org: string
  project: string
}) {
  const del = useDeletePlan(org, project)

  useEffect(() => {
    if (plan) del.reset()
  }, [plan])

  return (
    <Modal
      open={!!plan}
      onClose={onClose}
      title="Excluir plano"
      width={440}
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button
            variant="danger"
            loading={del.isPending}
            onClick={() => plan && del.mutate(plan.id, { onSuccess: onClose })}
          >
            Excluir
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2">
        {del.isError && <ErrorBox error={del.error} className="mx-0 my-0" />}
        <p className="text-sm">
          Tem certeza que deseja excluir o plano <strong>{plan?.name}</strong>? Esta ação não pode ser desfeita.
        </p>
      </div>
    </Modal>
  )
}
