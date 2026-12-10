import { useQuery } from '@tanstack/react-query'
import { ado, adoList, adoListAll, seg, webUrl } from '@/lib/api'
import { buildZone, type Zone } from '@/lib/zones'
import type { DeploymentGroup, DeploymentMachine, DeploymentPoolRef, TaskAgentJobRequest } from './types'

export const deploymentGroupsWebUrl = (org: string, project: string, groupId?: number) =>
  webUrl(org, `${seg(project)}/_machinegroup${groupId ? `?mgId=${groupId}` : ''}`)

export function useDeploymentGroups(org: string, project: string) {
  return useQuery({
    queryKey: [org, project, 'pipelines', 'deploymentgroups'],
    enabled: !!org && !!project,
    queryFn: () =>
      adoListAll<DeploymentGroup>({
        org,
        path: `${seg(project)}/_apis/distributedtask/deploymentgroups`,
        query: { expand: 'machines' }
      })
  })
}

export function useDeploymentGroup(org: string, project: string, groupId: number) {
  return useQuery({
    queryKey: [org, project, 'pipelines', 'deploymentgroup', groupId],
    enabled: !!org && !!project && !isNaN(groupId) && groupId > 0,
    queryFn: () =>
      ado<DeploymentGroup>({
        org,
        path: `${seg(project)}/_apis/distributedtask/deploymentgroups/${groupId}`,
        query: { expand: 'machines' }
      })
  })
}

export function useDeploymentTargets(org: string, project: string, groupId: number) {
  return useQuery({
    queryKey: [org, project, 'pipelines', 'deploymentgroup', groupId, 'targets'],
    enabled: !!org && !!project && !isNaN(groupId) && groupId > 0,
    queryFn: () =>
      adoListAll<DeploymentMachine>({
        org,
        path: `${seg(project)}/_apis/distributedtask/deploymentgroups/${groupId}/targets`,
        query: { $expand: 'capabilities,lastJob' }
      })
  })
}

export function useDeploymentTargetDetail(org: string, project: string, groupId: number, targetId: number | null) {
  return useQuery({
    queryKey: [org, project, 'pipelines', 'deploymentgroup', groupId, 'target', targetId],
    enabled: !!org && !!project && !isNaN(groupId) && !!targetId,
    queryFn: () =>
      ado<DeploymentMachine>({
        org,
        path: `${seg(project)}/_apis/distributedtask/deploymentgroups/${groupId}/targets/${targetId}`,
        query: { $expand: 'capabilities,lastJob' }
      })
  })
}

export function useTargetJobHistory(org: string, poolId: number | undefined, agentId: number | undefined) {
  return useQuery({
    queryKey: [org, 'pipelines', 'pool', poolId, 'agent', agentId, 'jobrequests'],
    enabled: !!org && !!poolId && !!agentId,
    queryFn: () =>
      adoList<TaskAgentJobRequest>({
        org,
        path: `_apis/distributedtask/pools/${poolId}/jobrequests`,
        query: { agentId, completedRequestCount: 25 }
      })
  })
}

export function useAvailableDeploymentPools(org: string) {
  return useQuery({
    queryKey: [org, 'pipelines', 'deploymentpools'],
    enabled: !!org,
    queryFn: () =>
      adoList<DeploymentPoolRef>({
        org,
        path: '_apis/distributedtask/pools',
        query: { poolType: 'deployment' }
      })
  })
}

export function jobResultZone(job?: TaskAgentJobRequest | null): Zone {
  if (!job) return 'new'
  if (!job.finishTime) return 'progress'
  return buildZone('completed', job.result)
}

export function jobResultLabel(job?: TaskAgentJobRequest | null): string {
  if (!job) return 'Sem implantação'
  if (!job.finishTime) return 'Em andamento'
  switch (job.result) {
    case 'succeeded':
      return 'Sucesso'
    case 'succeededWithIssues':
    case 'partiallySucceeded':
      return 'Parcial'
    case 'failed':
      return 'Falhou'
    case 'canceled':
    case 'abandoned':
      return 'Cancelado'
    default:
      return 'Concluído'
  }
}

export function deploymentGroupStats(dg: DeploymentGroup): {
  online: number
  offline: number
  total: number
  deployZone: Zone
  deployLabel: string
} {
  const machines = dg.machines ?? []
  const online = machines.filter((m) => m.agent?.status === 'online').length
  const total = machines.length || dg.machineCount || 0
  const offline = Math.max(0, total - online)

  const jobs = machines.map((m) => m.lastJob).filter((j): j is TaskAgentJobRequest => !!j)
  if (jobs.length === 0) {
    return { online, offline, total, deployZone: 'new', deployLabel: 'Sem implantação' }
  }
  const sorted = [...jobs].sort(
    (a, b) => new Date(b.finishTime ?? b.receiveTime ?? b.queueTime ?? 0).getTime() - new Date(a.finishTime ?? a.receiveTime ?? a.queueTime ?? 0).getTime()
  )
  const latest = sorted[0]
  return {
    online,
    offline,
    total,
    deployZone: jobResultZone(latest),
    deployLabel: jobResultLabel(latest)
  }
}
