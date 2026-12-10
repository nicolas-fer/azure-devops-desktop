// Aprovações e checks de um recurso (environment, grupo de variáveis ou secure file) por _apis/pipelines/checks/configurations.
import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { Button, Empty, ErrorBox, Field, IconButton, Input, Loading, Modal, Select, Textarea, TimeAgo, Table, Section, type Column } from '@/components/ui'
import { ado, adoList, seg } from '@/lib/api'
import { ConfirmModal } from '../common'
import { errorText } from '../errors'
import { KebabMenu } from './KebabMenu'
import { PeoplePicker, type PickedIdentity } from './PeoplePicker'
import type { ResourceType } from './labels'

type Settings = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

export interface CheckConfig {
  id: number
  type: { id: string; name: string }
  settings?: Settings
  timeout?: number
  resource: { type: string; id: string; name?: string }
  createdBy?: { displayName?: string }
  createdOn?: string
}

const T_APPROVAL = '8C6F20A7-A545-4486-9777-F762FAFE0D4D'
const T_TASK = 'fe1de3ee-a436-41b4-bb20-f6eb4cb879a7'
const T_LOCK = '2ef31ad6-bab0-4104-ad67-4dc55d8a8af9'
const T_TEMPLATE = '4020e66e-b0f3-47e1-bc88-48f3cc59b5f3'
const D_BRANCH = '86b05a0c-73e0-4518-8c11-2e4de1c9d8d6'
const D_HOURS = '445fde2f-6c39-441c-807f-8a59ff2e075f'

type Kind = 'approval' | 'branch' | 'hours' | 'lock' | 'template' | 'other'

const KIND_LABEL: Record<Kind, string> = {
  approval: 'Aprovações',
  branch: 'Controle de branch',
  hours: 'Horário comercial',
  lock: 'Lock exclusivo',
  template: 'Template obrigatório',
  other: 'Outro check'
}
const ADD_KINDS: Kind[] = ['approval', 'branch', 'hours', 'lock', 'template']

const same = (a?: string, b?: string) => (a ?? '').toLowerCase() === (b ?? '').toLowerCase()

function kindOf(c: CheckConfig): Kind {
  if (same(c.type.id, T_APPROVAL)) return 'approval'
  if (same(c.type.id, T_LOCK)) return 'lock'
  if (same(c.type.id, T_TEMPLATE)) return 'template'
  if (same(c.type.id, T_TASK)) {
    const ref = c.settings?.definitionRef
    if (same(ref?.id, D_BRANCH) || same(ref?.name, 'evaluatebranchProtection')) return 'branch'
    if (same(ref?.id, D_HOURS) || same(ref?.name, 'ExecuteBusinessHours')) return 'hours'
  }
  return 'other'
}

const DAYS: [string, string][] = [
  ['Monday', 'Seg'],
  ['Tuesday', 'Ter'],
  ['Wednesday', 'Qua'],
  ['Thursday', 'Qui'],
  ['Friday', 'Sex'],
  ['Saturday', 'Sáb'],
  ['Sunday', 'Dom']
]
const ZONES = ['UTC', 'E. South America Standard Time', 'Argentina Standard Time', 'Eastern Standard Time', 'Central Standard Time', 'Pacific Standard Time', 'GMT Standard Time', 'W. Europe Standard Time', 'India Standard Time', 'Tokyo Standard Time']

interface Form {
  approvers: PickedIdentity[]
  executionOrder: string
  minRequired: string
  instructions: string
  allowedBranches: string
  ensureProtection: boolean
  days: string[]
  timeZone: string
  startTime: string
  endTime: string
  lockBehavior: string
  templates: { repositoryType: string; repositoryName: string; repositoryRef: string; templatePath: string }[]
  timeout: string
}

const emptyForm = (): Form => ({
  approvers: [],
  executionOrder: 'anyOrder',
  minRequired: '1',
  instructions: '',
  allowedBranches: 'refs/heads/main',
  ensureProtection: false,
  days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
  timeZone: 'UTC',
  startTime: '09:00',
  endTime: '17:00',
  lockBehavior: 'sequential',
  templates: [{ repositoryType: 'git', repositoryName: '', repositoryRef: 'refs/heads/main', templatePath: '' }],
  timeout: '43200'
})

function toForm(c: CheckConfig): Form {
  const f = emptyForm()
  const s = c.settings ?? {}
  f.timeout = String(c.timeout ?? 43200)
  switch (kindOf(c)) {
    case 'approval':
      f.approvers = ((s.approvers ?? []) as { id: string; displayName?: string; uniqueName?: string }[]).map((a) => ({ id: a.id, displayName: a.displayName ?? a.uniqueName ?? a.id, uniqueName: a.uniqueName }))
      f.executionOrder = s.executionOrder ?? 'anyOrder'
      f.minRequired = String(s.minRequiredApprovers ?? 1)
      f.instructions = s.instructions ?? ''
      break
    case 'branch':
      f.allowedBranches = s.inputs?.allowedBranches ?? ''
      f.ensureProtection = String(s.inputs?.ensureProtectionOfBranch) === 'true'
      break
    case 'hours':
      f.days = String(s.inputs?.businessDays ?? '').split(',').filter(Boolean)
      f.timeZone = s.inputs?.timeZone ?? 'UTC'
      f.startTime = s.inputs?.startTime ?? '09:00'
      f.endTime = s.inputs?.endTime ?? '17:00'
      break
    case 'lock':
      f.lockBehavior = s.lockBehavior ?? 'sequential'
      break
    case 'template':
      f.templates = ((s.extendsChecks ?? []) as Form['templates']).map((t) => ({ repositoryType: t.repositoryType ?? 'git', repositoryName: t.repositoryName ?? '', repositoryRef: t.repositoryRef ?? '', templatePath: t.templatePath ?? '' }))
      if (f.templates.length === 0) f.templates = emptyForm().templates
      break
  }
  return f
}

function toBody(kind: Kind, f: Form, resource: { type: string; id: string }) {
  const timeout = Math.max(1, Number(f.timeout) || 43200)
  const base = { resource: { type: resource.type, id: resource.id }, timeout }
  switch (kind) {
    case 'approval':
      return {
        ...base,
        type: { id: T_APPROVAL, name: 'Approval' },
        settings: {
          approvers: f.approvers.map((a) => ({ id: a.id, displayName: a.displayName, uniqueName: a.uniqueName })),
          executionOrder: f.executionOrder,
          minRequiredApprovers: f.executionOrder === 'inSequence' ? 0 : Math.max(0, Number(f.minRequired) || 0),
          instructions: f.instructions,
          blockedApprovers: []
        }
      }
    case 'branch':
      return {
        ...base,
        type: { id: T_TASK, name: 'Task Check' },
        settings: {
          definitionRef: { id: D_BRANCH, name: 'evaluatebranchProtection', version: '0.0.1' },
          displayName: 'Branch Control',
          inputs: { allowedBranches: f.allowedBranches.trim(), ensureProtectionOfBranch: String(f.ensureProtection), allowUnknownStatusBranch: 'false' },
          retryInterval: 5
        }
      }
    case 'hours':
      return {
        ...base,
        type: { id: T_TASK, name: 'Task Check' },
        settings: {
          definitionRef: { id: D_HOURS, name: 'ExecuteBusinessHours', version: '0.0.1' },
          displayName: 'Business Hours',
          inputs: { businessDays: f.days.join(','), timeZone: f.timeZone, startTime: f.startTime, endTime: f.endTime },
          retryInterval: 5
        }
      }
    case 'lock':
      return { ...base, type: { id: T_LOCK, name: 'ExclusiveLock' }, settings: { lockBehavior: f.lockBehavior } }
    case 'template':
      return { ...base, type: { id: T_TEMPLATE, name: 'Required Template' }, settings: { extendsChecks: f.templates.filter((t) => t.repositoryName.trim() && t.templatePath.trim()) } }
    default:
      throw new Error('Tipo de check sem editor.')
  }
}

function validate(kind: Kind, f: Form): string | null {
  if (kind === 'approval' && f.approvers.length === 0) return 'Escolha ao menos um aprovador.'
  if (kind === 'branch' && !f.allowedBranches.trim()) return 'Informe os branches permitidos.'
  if (kind === 'hours' && f.days.length === 0) return 'Escolha ao menos um dia.'
  if (kind === 'template' && !f.templates.some((t) => t.repositoryName.trim() && t.templatePath.trim())) return 'Informe repositório e caminho do template.'
  return null
}

function summary(c: CheckConfig): string {
  const s = c.settings ?? {}
  switch (kindOf(c)) {
    case 'approval': {
      const names = ((s.approvers ?? []) as { displayName?: string }[]).map((a) => a.displayName).filter(Boolean)
      return names.length ? names.join(', ') : 'Sem aprovadores'
    }
    case 'branch':
      return s.inputs?.allowedBranches ?? ''
    case 'hours':
      return `${s.inputs?.startTime ?? ''}–${s.inputs?.endTime ?? ''} · ${s.inputs?.timeZone ?? ''}`
    case 'lock':
      return s.lockBehavior === 'runLatest' ? 'Executar só a mais recente' : 'Sequencial'
    case 'template':
      return ((s.extendsChecks ?? []) as { repositoryName?: string; templatePath?: string }[]).map((t) => `${t.repositoryName}/${t.templatePath}`).join(', ')
    default:
      return c.type.name
  }
}

const checksPath = (project: string) => `${seg(project)}/_apis/pipelines/checks/configurations`
const AV = '7.1-preview.1'

function useChecks(org: string, project: string, type: ResourceType, id: string | number) {
  return useQuery({
    queryKey: [org, project, 'checks', type, String(id)],
    enabled: !!org && !!project && !!id,
    queryFn: () => adoList<CheckConfig>({ org, path: checksPath(project), query: { resourceType: type, resourceId: String(id), $expand: 'settings' }, apiVersion: AV })
  })
}

export function ChecksPanel({ org, project, resourceType, resourceId }: { org: string; project: string; resourceType: ResourceType; resourceId: string | number }) {
  const qc = useQueryClient()
  const checks = useChecks(org, project, resourceType, resourceId)
  const [editing, setEditing] = useState<{ kind: Kind; check?: CheckConfig } | null>(null)
  const [removing, setRemoving] = useState<CheckConfig | null>(null)
  const refresh = () => qc.invalidateQueries({ queryKey: [org, project, 'checks', resourceType, String(resourceId)] })

  const remove = useMutation({
    mutationFn: (c: CheckConfig) => ado({ org, path: `${checksPath(project)}/${c.id}`, method: 'DELETE', apiVersion: AV }),
    onSuccess: () => {
      setRemoving(null)
      refresh()
    }
  })

  const cols: Column<CheckConfig>[] = [
    { key: 'type', header: 'Tipo', width: '24%', render: (c) => <span className="font-medium">{KIND_LABEL[kindOf(c)]}</span> },
    { key: 'detail', header: 'Detalhes', render: (c) => <span className="block truncate text-muted">{summary(c)}</span> },
    { key: 'timeout', header: 'Tempo limite', width: 130, render: (c) => <span className="text-[12px] text-muted">{c.timeout ? `${c.timeout} min` : '—'}</span> },
    { key: 'by', header: 'Criado por', width: 160, render: (c) => <span className="truncate text-[12px] text-muted">{c.createdBy?.displayName ?? '—'}</span> },
    { key: 'on', header: 'Criado em', width: 110, render: (c) => <span className="text-[12px] text-muted"><TimeAgo date={c.createdOn} /></span> },
    {
      key: 'act',
      header: '',
      width: 76,
      render: (c) => (
        <div className="flex">
          <IconButton title="Editar check" disabled={kindOf(c) === 'other'} onClick={() => setEditing({ kind: kindOf(c), check: c })}>
            <AdoIcon name="Edit" size={14} />
          </IconButton>
          <IconButton title="Remover check" onClick={() => setRemoving(c)}>
            <AdoIcon name="Delete" size={14} />
          </IconButton>
        </div>
      )
    }
  ]

  return (
    <div className="p-6">
      <Section
        title="Aprovações e checks"
        actions={<KebabMenu label="Adicionar check" icon={<AdoIcon name="CalculatorAddition" size={14} />} variant="primary" items={ADD_KINDS.map((k) => ({ label: KIND_LABEL[k], onClick: () => setEditing({ kind: k }) }))} />}
      >
        {checks.isLoading && <Loading label="Carregando checks…" />}
        {checks.isError && <ErrorBox error={checks.error} onRetry={() => checks.refetch()} />}
        {checks.data && checks.data.length === 0 && <Empty title="Nenhum check configurado">Adicione aprovações ou checks para controlar o uso deste recurso.</Empty>}
        {checks.data && checks.data.length > 0 && <Table persistKey="pipelines.checks" rows={checks.data} columns={cols} rowKey={(c) => c.id} />}
      </Section>
      {editing && (
        <CheckEditor
          key={editing.check?.id ?? editing.kind}
          org={org}
          project={project}
          kind={editing.kind}
          check={editing.check}
          resource={{ type: resourceType, id: String(resourceId) }}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            refresh()
          }}
        />
      )}
      <ConfirmModal
        open={!!removing}
        title="Remover check"
        message={`Remover "${removing ? KIND_LABEL[kindOf(removing)] : ''}"? Os pipelines deixam de passar por este check.`}
        confirmLabel="Remover"
        danger
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() => removing && remove.mutate(removing)}
        onClose={() => setRemoving(null)}
      />
    </div>
  )
}

function CheckEditor({ org, project, kind, check, resource, onClose, onSaved }: { org: string; project: string; kind: Kind; check?: CheckConfig; resource: { type: string; id: string }; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<Form>(() => (check ? toForm(check) : emptyForm()))
  const [err, setErr] = useState<string | null>(null)
  const set = (p: Partial<Form>) => setF((x) => ({ ...x, ...p }))
  const save = useMutation({
    mutationFn: () => {
      const body = toBody(kind, f, resource)
      return check
        ? ado({ org, path: `${checksPath(project)}/${check.id}`, method: 'PATCH', body, apiVersion: AV })
        : ado({ org, path: checksPath(project), method: 'POST', body, apiVersion: AV })
    },
    onSuccess: onSaved,
    onError: (e) => setErr(errorText(e))
  })
  const submit = () => {
    const v = validate(kind, f)
    if (v) return setErr(v)
    setErr(null)
    save.mutate()
  }
  const ids = useMemo(() => f.approvers.map((a) => a.id), [f.approvers])

  return (
    <Modal
      open
      onClose={onClose}
      title={`${check ? 'Editar' : 'Adicionar'} · ${KIND_LABEL[kind]}`}
      width={560}
      footer={
        <>
          <Button onClick={onClose} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button variant="primary" loading={save.isPending} onClick={submit}>
            {check ? 'Salvar' : 'Criar'}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {kind === 'approval' && (
          <>
            <Field label="Aprovadores">
              <div className="flex flex-col gap-1">
                {f.approvers.map((a) => (
                  <div key={a.id} className="flex items-center gap-2 rounded-md bg-surface-2 px-2 py-1 text-sm">
                    <span className="min-w-0 flex-1 truncate">{a.displayName}</span>
                    <IconButton title="Remover aprovador" onClick={() => set({ approvers: f.approvers.filter((x) => x.id !== a.id) })}>
                      <AdoIcon name="Cancel" size={14} />
                    </IconButton>
                  </div>
                ))}
                <PeoplePicker org={org} exclude={ids} onPick={(p) => set({ approvers: [...f.approvers, p] })} />
              </div>
            </Field>
            <Field label="Ordem de aprovação">
              <Select className="w-full" value={f.executionOrder} onChange={(e) => set({ executionOrder: e.target.value })}>
                <option value="anyOrder">Qualquer ordem</option>
                <option value="inSequence">Em sequência</option>
              </Select>
            </Field>
            {f.executionOrder === 'anyOrder' && (
              <Field label="Mínimo de aprovadores necessários" hint="0 exige todos os aprovadores.">
                <Input type="number" min={0} value={f.minRequired} onChange={(e) => set({ minRequired: e.target.value })} />
              </Field>
            )}
            <Field label="Instruções para os aprovadores">
              <Textarea value={f.instructions} onChange={(e) => set({ instructions: e.target.value })} />
            </Field>
          </>
        )}
        {kind === 'branch' && (
          <>
            <Field label="Branches permitidos" hint="Separe por vírgula. Ex.: refs/heads/main, refs/heads/release/*">
              <Input value={f.allowedBranches} onChange={(e) => set({ allowedBranches: e.target.value })} />
            </Field>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={f.ensureProtection} onChange={(e) => set({ ensureProtection: e.target.checked })} />
              Exigir que o branch tenha proteção (política de branch)
            </label>
          </>
        )}
        {kind === 'hours' && (
          <>
            <Field label="Dias úteis">
              <div className="flex flex-wrap gap-3">
                {DAYS.map(([v, l]) => (
                  <label key={v} className="flex items-center gap-1 text-sm">
                    <input type="checkbox" checked={f.days.includes(v)} onChange={(e) => set({ days: e.target.checked ? [...f.days, v] : f.days.filter((d) => d !== v) })} />
                    {l}
                  </label>
                ))}
              </div>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Início">
                <Input type="time" value={f.startTime} onChange={(e) => set({ startTime: e.target.value })} />
              </Field>
              <Field label="Fim">
                <Input type="time" value={f.endTime} onChange={(e) => set({ endTime: e.target.value })} />
              </Field>
            </div>
            <Field label="Fuso horário">
              <Select className="w-full" value={f.timeZone} onChange={(e) => set({ timeZone: e.target.value })}>
                {(ZONES.includes(f.timeZone) ? ZONES : [f.timeZone, ...ZONES]).map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
              </Select>
            </Field>
          </>
        )}
        {kind === 'lock' && (
          <Field label="Quando várias execuções esperam o lock">
            <Select className="w-full" value={f.lockBehavior} onChange={(e) => set({ lockBehavior: e.target.value })}>
              <option value="sequential">Sequencial: executa todas, uma por vez</option>
              <option value="runLatest">Só a mais recente: cancela as intermediárias</option>
            </Select>
          </Field>
        )}
        {kind === 'template' && (
          <div className="flex flex-col gap-2">
            {f.templates.map((t, i) => {
              const upd = (p: Partial<Form['templates'][number]>) => set({ templates: f.templates.map((x, j) => (j === i ? { ...x, ...p } : x)) })
              return (
                <div key={i} className="grid grid-cols-[110px_1fr_auto] items-end gap-2 border-b border-border pb-2">
                  <Field label="Tipo de repositório">
                    <Select className="w-full" value={t.repositoryType} onChange={(e) => upd({ repositoryType: e.target.value })}>
                      <option value="git">Azure Repos</option>
                      <option value="github">GitHub</option>
                      <option value="bitbucket">Bitbucket</option>
                    </Select>
                  </Field>
                  <Field label="Repositório">
                    <Input value={t.repositoryName} placeholder="projeto/repositório" onChange={(e) => upd({ repositoryName: e.target.value })} />
                  </Field>
                  <IconButton title="Remover template" disabled={f.templates.length === 1} onClick={() => set({ templates: f.templates.filter((_, j) => j !== i) })}>
                    <AdoIcon name="Delete" size={14} />
                  </IconButton>
                  <Field label="Ref (branch ou tag)">
                    <Input value={t.repositoryRef} onChange={(e) => upd({ repositoryRef: e.target.value })} />
                  </Field>
                  <Field label="Caminho do template" className="col-span-2">
                    <Input value={t.templatePath} placeholder="templates/deploy.yml" onChange={(e) => upd({ templatePath: e.target.value })} />
                  </Field>
                </div>
              )
            })}
            <div>
              <Button size="sm" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={() => set({ templates: [...f.templates, { repositoryType: 'git', repositoryName: '', repositoryRef: 'refs/heads/main', templatePath: '' }] })}>
                Outro template
              </Button>
            </div>
          </div>
        )}
        {kind !== 'lock' && (
          <Field label="Tempo limite (minutos)" hint="Depois deste tempo sem resolução o check falha. Padrão: 43200 (30 dias).">
            <Input type="number" min={1} value={f.timeout} onChange={(e) => set({ timeout: e.target.value })} />
          </Field>
        )}
        {err && <ErrorBox className="mx-0" error={err} />}
      </div>
    </Modal>
  )
}
