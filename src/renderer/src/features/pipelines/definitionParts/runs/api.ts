// Escritas da página do pipeline (definição e execução). Chamadas REST 7.1 via ado().
import { ado, adoList, seg } from '@/lib/api'
import type { Build, BuildDefinition } from '../../types'

export interface RetentionLease {
  leaseId: number
  ownerId: string
  protectPipeline: boolean
  definitionId: number
  runId: number
  validUntil: string
}

/** Lê a definição completa, aplica a mudança e grava com PUT (exige a definição inteira). */
export function updateDefinition(org: string, project: string, id: number, change: (d: BuildDefinition) => BuildDefinition) {
  const path = `${seg(project)}/_apis/build/definitions/${id}`
  return ado<BuildDefinition>({ org, path })
    .then((current) => ado<BuildDefinition>({ org, method: 'PUT', path, body: change(current) }))
}

export function deleteDefinition(org: string, project: string, id: number) {
  return ado({ org, method: 'DELETE', path: `${seg(project)}/_apis/build/definitions/${id}` })
}

export function setBuildKeepForever(org: string, project: string, buildId: number, keepForever: boolean) {
  return ado<Build>({ org, method: 'PATCH', path: `${seg(project)}/_apis/build/builds/${buildId}`, body: { keepForever } })
}

export function deleteBuild(org: string, project: string, buildId: number) {
  return ado({ org, method: 'DELETE', path: `${seg(project)}/_apis/build/builds/${buildId}` })
}

/** Retenções (leases) de uma execução: GET _apis/build/retention/leases?definitionId=&runId= */
export function listLeases(org: string, project: string, definitionId: number, runId: number) {
  return adoList<RetentionLease>({ org, path: `${seg(project)}/_apis/build/retention/leases`, query: { definitionId, runId } })
}
