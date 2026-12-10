// Tipos, rótulos e helpers puros das telas de Releases (vsrm). Só leitura dos arquivos compartilhados da feature.
import { seg, webUrl, type IdentityRef } from '@/lib/api'
import type { Zone } from '@/components/ui'
import type { ReleaseTask } from '../types'

export interface RApproval {
  id: number
  approvalType?: string
  status: string
  approver?: IdentityRef
  approvedBy?: IdentityRef
  comments?: string
  createdOn?: string
  modifiedOn?: string
  rank?: number
  isAutomated?: boolean
  trialNumber?: number
  attempt?: number
}

export interface RGates {
  id?: number
  status?: string
  startedOn?: string
  stabilizationCompletedOn?: string
  succeedingSince?: string
}

export interface RJob {
  job?: { id?: number; name?: string; status?: string; startTime?: string | null; finishTime?: string | null }
  tasks?: ReleaseTask[]
}

export interface RPhase {
  id: number
  phaseId?: string
  name: string
  status: string
  rank?: number
  startedOn?: string
  deploymentJobs?: RJob[]
}

export interface RDeployStep {
  id: number
  attempt: number
  status: string
  reason?: string
  operationStatus?: string
  requestedBy?: IdentityRef
  requestedFor?: IdentityRef
  queuedOn?: string
  lastModifiedOn?: string
  releaseDeployPhases?: RPhase[]
}

export interface RCondition {
  name: string
  conditionType: string
  value?: string
}

export interface REnv {
  id: number
  name: string
  status: string
  rank?: number
  definitionEnvironmentId?: number
  conditions?: RCondition[]
  preDeployApprovals?: RApproval[]
  postDeployApprovals?: RApproval[]
  preDeploymentGates?: RGates
  postDeploymentGates?: RGates
  deploySteps?: RDeployStep[]
  variables?: Record<string, { value?: string | null; isSecret?: boolean }>
  modifiedOn?: string
  triggerReason?: string
}

export interface RArtifact {
  alias: string
  type: string
  isPrimary?: boolean
  definitionReference?: Record<string, { id?: string; name?: string } | undefined>
}

export interface RRelease {
  id: number
  name: string
  status: string
  createdOn?: string
  modifiedOn?: string
  createdBy?: IdentityRef
  modifiedBy?: IdentityRef
  reason?: string
  description?: string
  keepForever?: boolean
  environments?: REnv[]
  artifacts?: RArtifact[]
  variables?: Record<string, { value?: string | null; isSecret?: boolean }>
  variableGroups?: { id: number; name: string; variables?: Record<string, { value?: string | null; isSecret?: boolean }> }[]
  releaseDefinition?: { id: number; name: string; path?: string }
  tags?: string[]
}

export interface RDeployment {
  id: number
  release?: { id: number; name: string }
  releaseEnvironment?: { id: number; name: string }
  definitionEnvironmentId?: number
  attempt?: number
  reason?: string
  deploymentStatus?: string
  operationStatus?: string
  requestedBy?: IdentityRef
  requestedFor?: IdentityRef
  queuedOn?: string
  startedOn?: string
  completedOn?: string
}

export interface RDefApproval {
  id?: number
  rank: number
  isAutomated: boolean
  isNotificationOn?: boolean
  approver?: { id: string; displayName: string; uniqueName?: string }
}

export interface RWorkflowTask {
  taskId?: string
  version?: string
  name: string
  enabled?: boolean
  condition?: string
  continueOnError?: boolean
  timeoutInMinutes?: number
  inputs?: Record<string, string>
  refName?: string
  definitionType?: string
}

export interface RDefPhase {
  name: string
  phaseType?: number
  rank?: number
  workflowTasks?: RWorkflowTask[]
}

export interface RDefEnv {
  id: number
  name: string
  rank?: number
  conditions?: RCondition[]
  preDeployApprovals?: { approvals?: RDefApproval[] }
  postDeployApprovals?: { approvals?: RDefApproval[] }
  deployPhases?: RDefPhase[]
  variables?: Record<string, { value?: string | null; isSecret?: boolean }>
  retentionPolicy?: { daysToKeep?: number; releasesToKeep?: number; retainBuild?: boolean }
  [k: string]: unknown
}

export interface RDefVariable {
  value?: string | null
  isSecret?: boolean
  allowOverride?: boolean
}

export interface RDefTrigger {
  triggerType: string
  artifactAlias?: string
  triggerConditions?: unknown[]
  schedule?: { daysToRelease?: number; startHours?: number; startMinutes?: number; timeZoneId?: string }
  [k: string]: unknown
}

export interface RDef {
  id: number
  name: string
  path: string
  revision?: number
  description?: string
  releaseNameFormat?: string
  source?: string
  comment?: string
  tags?: string[]
  createdOn?: string
  modifiedOn?: string
  createdBy?: IdentityRef
  modifiedBy?: IdentityRef
  artifacts?: RArtifact[]
  environments?: RDefEnv[]
  variables?: Record<string, RDefVariable>
  variableGroups?: number[]
  triggers?: RDefTrigger[]
  retentionPolicy?: { daysToKeep?: number; releasesToKeep?: number; retainBuild?: boolean }
  properties?: Record<string, unknown>
  [k: string]: unknown
}

export interface RDefRevision {
  revision: number
  changedBy?: IdentityRef
  changedDate?: string
  changeType?: string
  comment?: string
}

export interface RFolder {
  path: string
  description?: string
}

// ---------------------------------------------------------------- Estados

export const STAGE_LABEL: Record<string, string> = {
  succeeded: 'Sucesso',
  rejected: 'Rejeitado',
  partiallySucceeded: 'Parcial',
  inProgress: 'Em implantação',
  queued: 'Na fila',
  scheduled: 'Agendado',
  canceled: 'Cancelado',
  notStarted: 'Não iniciado',
  undefined: 'Indefinido'
}

export const stageLabel = (s?: string) => STAGE_LABEL[s ?? 'undefined'] ?? 'Indefinido'

export function stageZone(s?: string): Zone {
  switch (s) {
    case 'succeeded':
      return 'done'
    case 'rejected':
    case 'partiallySucceeded':
      return 'fail'
    case 'inProgress':
    case 'queued':
    case 'scheduled':
      return 'progress'
    case 'canceled':
      return 'idle'
    default:
      return 'new'
  }
}

export const pendingApprovals = (e: REnv): { a: RApproval; kind: 'pre' | 'post' }[] => [
  ...(e.preDeployApprovals ?? []).filter((a) => a.status === 'pending' && !a.isAutomated).map((a) => ({ a, kind: 'pre' as const })),
  ...(e.postDeployApprovals ?? []).filter((a) => a.status === 'pending' && !a.isAutomated).map((a) => ({ a, kind: 'post' as const }))
]

/** Estado exibido do stage: aprovação pendente tem prioridade sobre "não iniciado". */
export function stageState(e: REnv): { zone: Zone; label: string } {
  const pend = pendingApprovals(e)
  if (pend.length && (e.status === 'notStarted' || e.status === 'inProgress' || e.status === 'queued')) {
    return { zone: 'review', label: pend[0]!.kind === 'pre' ? 'Aguardando aprovação' : 'Aguardando aprovação (pós)' }
  }
  return { zone: stageZone(e.status), label: stageLabel(e.status) }
}

export const APPROVAL_LABEL: Record<string, string> = {
  pending: 'Pendente',
  approved: 'Aprovada',
  rejected: 'Rejeitada',
  reassigned: 'Reatribuída',
  canceled: 'Cancelada',
  skipped: 'Ignorada',
  undefined: 'Indefinida'
}

export function approvalZone(s?: string): Zone {
  if (s === 'approved') return 'done'
  if (s === 'rejected') return 'fail'
  if (s === 'pending') return 'review'
  if (s === 'canceled' || s === 'skipped') return 'idle'
  return 'new'
}

export const GATE_LABEL: Record<string, string> = {
  none: 'Sem gates',
  pending: 'Avaliando',
  succeeded: 'Aprovados',
  failed: 'Falharam',
  canceled: 'Cancelados'
}

export function gateZone(s?: string): Zone {
  if (s === 'succeeded') return 'done'
  if (s === 'failed') return 'fail'
  if (s === 'pending') return 'progress'
  if (s === 'canceled') return 'idle'
  return 'new'
}

export function taskZone(s?: string): Zone {
  switch ((s ?? '').toLowerCase()) {
    case 'succeeded':
      return 'done'
    case 'failed':
    case 'rejected':
      return 'fail'
    case 'inprogress':
    case 'partiallysucceeded':
      return 'progress'
    case 'canceled':
    case 'skipped':
    case 'abandoned':
      return 'idle'
    default:
      return 'new'
  }
}

export const taskLabel = (s?: string) =>
  ({
    succeeded: 'Sucesso',
    failed: 'Falhou',
    inprogress: 'Em execução',
    pending: 'Pendente',
    notstarted: 'Não iniciado',
    canceled: 'Cancelado',
    skipped: 'Ignorado',
    partiallysucceeded: 'Parcial',
    rejected: 'Rejeitado',
    abandoned: 'Abandonado'
  })[(s ?? '').toLowerCase()] ?? (s || 'Indefinido')

export const DEPLOY_LABEL: Record<string, string> = {
  succeeded: 'Sucesso',
  failed: 'Falhou',
  partiallySucceeded: 'Parcial',
  inProgress: 'Em implantação',
  notDeployed: 'Não implantado',
  all: 'Todos',
  undefined: 'Indefinido'
}

export function deployZone(s?: string): Zone {
  if (s === 'succeeded') return 'done'
  if (s === 'failed' || s === 'partiallySucceeded') return 'fail'
  if (s === 'inProgress') return 'progress'
  return 'new'
}

export function lastStep(e: REnv): RDeployStep | undefined {
  const s = e.deploySteps ?? []
  return s.reduce<RDeployStep | undefined>((best, x) => (!best || x.attempt > best.attempt ? x : best), undefined)
}

export function taskStart(t: ReleaseTask) {
  return t.startTime ?? t.dateStarted ?? null
}
export function taskEnd(t: ReleaseTask) {
  return t.finishTime ?? t.dateEnded ?? null
}

// ---------------------------------------------------------------- Artefatos

export const shortBranch = (b?: string | null) => (b ? b.replace(/^refs\/(heads|tags)\//, '') : '')

export function artifactInfo(a: RArtifact): { version: string; branch: string; source: string; versionId: string } {
  const d = a.definitionReference ?? {}
  return {
    version: d.version?.name ?? '',
    versionId: d.version?.id ?? '',
    branch: shortBranch(d.branch?.name ?? d.branch?.id ?? ''),
    source: d.definition?.name ?? d.repository?.name ?? ''
  }
}

/** Ambiente que dispara com o release (gatilho automático "após release"). */
export const triggersOnRelease = (c?: RCondition[]) => !!c?.some((x) => x.conditionType === 'event' && x.name === 'ReleaseStarted')

// ---------------------------------------------------------------- Links do portal

const proj = (project: string) => encodeURIComponent(project)

export const portalRelease = (org: string, project: string, id: number) =>
  webUrl(org, `${proj(project)}/_releaseProgress?_a=release-pipeline-progress&releaseId=${id}`)
export const portalReleaseLogs = (org: string, project: string, id: number) =>
  webUrl(org, `${proj(project)}/_releaseProgress?_a=release-environment-logs&releaseId=${id}`)
export const portalDefinitionEditor = (org: string, project: string, id: number) =>
  webUrl(org, `${proj(project)}/_releaseDefinition?definitionId=${id}&_a=environments-editor-preview`)
export const portalNewDefinition = (org: string, project: string) =>
  webUrl(org, `${proj(project)}/_releaseDefinition?definitionId=0&_a=environments-editor-preview`)
export const portalDefinition = (org: string, project: string, id: number) =>
  webUrl(org, `${proj(project)}/_release?_a=releases&view=mine&definitionId=${id}`)
export const portalWorkItem = (org: string, project: string, id: number) => webUrl(org, `${proj(project)}/_workitems/edit/${id}`)

export const vsrmPath = (project: string, rest: string) => `${seg(project)}/_apis/release/${rest}`

// ---------------------------------------------------------------- Pastas e favoritos

/** "\\Portal\\Api" → ["Portal", "Api"]. */
export const pathParts = (p?: string) => (p ?? '').split('\\').filter(Boolean)

const favKey = (org: string, project: string) => `devops.releases.favs.${org}/${project}`

/** Favoritos ficam só neste computador: o portal não expõe API pública para eles. */
export function loadFavs(org: string, project: string): number[] {
  try {
    const v = JSON.parse(localStorage.getItem(favKey(org, project)) ?? '[]') as unknown
    return Array.isArray(v) ? v.filter((x): x is number => typeof x === 'number') : []
  } catch {
    return []
  }
}

export function saveFavs(org: string, project: string, ids: number[]) {
  try {
    localStorage.setItem(favKey(org, project), JSON.stringify(ids))
  } catch {
    /* sem armazenamento: ignora */
  }
}

export const MASK = '••••••••'

/** Baixa um texto como arquivo pelo download do navegador. */
export function downloadText(text: string, filename: string, mime = 'application/json') {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  bytes.forEach((b) => (bin += String.fromCharCode(b)))
  return { b64: btoa(bin), filename, mime }
}
