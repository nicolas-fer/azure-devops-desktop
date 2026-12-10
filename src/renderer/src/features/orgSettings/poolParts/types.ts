export interface AgentPool {
  id: number
  name: string
  isHosted: boolean
  poolType?: string
  size?: number
  isLegacy?: boolean
  autoProvision?: boolean
  autoSize?: boolean
  autoUpdate?: boolean
  createdOn?: string
  owner?: { displayName?: string }
}

export interface Agent {
  id: number
  name: string
  version?: string
  enabled: boolean
  status: string
  osDescription?: string
  provisioningState?: string
  systemCapabilities?: Record<string, string>
  userCapabilities?: Record<string, string>
  assignedRequest?: { requestId?: number; pipelineId?: number; finishTime?: string }
}

export interface JobRequest {
  requestId: number
  queueTime?: string
  assignTime?: string
  receiveTime?: string
  finishTime?: string
  result?: string
  definition?: { name?: string }
  owner?: { name?: string }
  reservedAgent?: { name?: string }
  pipelineOwner?: { name?: string }
}

export interface DeploymentPool extends AgentPool {
  onlineAgentsCount?: number
  offlineAgentsCount?: number
}

export interface ResourceSlice {
  resourceLimit?: number
  totalCount?: number
  usedCount?: number
  queuedCount?: number
}
