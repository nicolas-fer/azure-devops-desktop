import type { IdentityRef } from '@/lib/api'

export interface TaskGroupVersion {
  major: number
  minor: number
  patch: number
  isTest?: boolean
}

export interface TaskGroupInput {
  name: string
  label?: string
  type?: string
  defaultValue?: string
  required?: boolean
  helpMarkDown?: string
  groupName?: string
  options?: Record<string, string>
}

export interface TaskGroupStep {
  displayName: string
  enabled: boolean
  continueOnError?: boolean
  alwaysRun?: boolean
  condition?: string
  timeoutInMinutes?: number
  inputs: Record<string, string>
  task: {
    id: string
    versionSpec: string
    definitionType: string
  }
  environment?: Record<string, string>
}

export interface TaskGroup {
  id: string
  name: string
  friendlyName?: string
  description?: string
  category?: string
  version: TaskGroupVersion
  revision?: number
  author?: string
  comment?: string
  runsOn?: string[]
  inputs?: TaskGroupInput[]
  tasks: TaskGroupStep[]
  createdBy?: IdentityRef
  createdOn?: string
  modifiedBy?: IdentityRef
  modifiedOn?: string
  parentDefinitionId?: string
  disabled?: boolean
  deleted?: boolean
  instanceNameFormat?: string
  iconUrl?: string
  groups?: unknown[]
  demands?: unknown[]
  dataSourceBindings?: unknown[]
  sourceDefinitions?: unknown[]
  satisfies?: string[]
  outputVariables?: unknown[]
  _links?: { web?: { href: string } }
}

export interface TaskGroupRevision {
  revision: number
  majorVersion?: number
  changedBy?: IdentityRef
  changedDate?: string
  changeType?: string
  comment?: string
  fileId?: number
}

export interface TaskGroupRefBuild {
  id: number
  name: string
  path?: string
}

export interface TaskGroupRefRelease {
  id: number
  name: string
  path?: string
  environments?: string[]
}
