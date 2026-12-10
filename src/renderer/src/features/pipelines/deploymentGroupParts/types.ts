import type { IdentityRef } from '@/lib/api'

export interface TaskAgentJobRequest {
  requestId: number
  queueTime?: string
  assignTime?: string
  receiveTime?: string
  finishTime?: string
  result?: string
  definition?: { id?: number; name?: string }
  owner?: { id?: number; name?: string }
  planType?: string
}

export interface DeploymentTargetAgent {
  id: number
  name: string
  version?: string
  osDescription?: string
  status?: 'online' | 'offline' | string
  enabled?: boolean
  systemCapabilities?: Record<string, string>
  userCapabilities?: Record<string, string>
}

export interface DeploymentMachine {
  id: number
  tags?: string[]
  agent: DeploymentTargetAgent
  lastJob?: TaskAgentJobRequest
}

export interface DeploymentPoolRef {
  id: number
  name: string
  size?: number
  poolType?: string
  autoProvision?: boolean
  isHosted?: boolean
  createdBy?: IdentityRef
}

export interface DeploymentGroup {
  id: number
  name: string
  description?: string
  machineCount?: number
  pool?: DeploymentPoolRef
  machines?: DeploymentMachine[]
}
