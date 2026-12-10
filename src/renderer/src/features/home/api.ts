import { ado, adoList, seg, webUrl, type Project } from '@/lib/api'
import type { WorkItem } from '@/features/boards/lib'
import type { GitPullRequest } from '@/features/repos/repoApi'

export interface ProcessRef {
  id: string
  name: string
  isDefault: boolean
  type: string
  description?: string
}

export interface OperationRef {
  id: string
  status: string
  url?: string
  resultMessage?: string
  detailedMessage?: string
}

/** Estados finais de uma operação assíncrona do ADO. */
export const operationDone = (s?: string) => s === 'succeeded' || s === 'complete' || s === 'failed' || s === 'cancelled'
export const operationFailed = (s?: string) => s === 'failed' || s === 'cancelled'

export const listProcesses = (org: string) => adoList<ProcessRef>({ org, path: '_apis/process/processes', query: { $top: 100 } })

export interface CreateProjectInput {
  name: string
  description: string
  visibility: 'private' | 'public'
  sourceControl: 'Git' | 'Tfvc'
  processId: string
}

/** Cria o projeto. Responde com uma operação que deve ser acompanhada até concluir. */
export const createProject = (org: string, input: CreateProjectInput) =>
  ado<OperationRef>({
    org,
    method: 'POST',
    path: '_apis/projects',
    body: {
      name: input.name.trim(),
      description: input.description.trim(),
      visibility: input.visibility,
      capabilities: {
        versioncontrol: { sourceControlType: input.sourceControl },
        processTemplate: { templateTypeId: input.processId }
      }
    }
  })

export const getOperation = (org: string, id: string) => ado<OperationRef>({ org, path: `_apis/operations/${seg(id)}` })

export const listProjects = (org: string) => adoList<Project>({ org, path: '_apis/projects', query: { $top: 500 } })

/** Link "Abrir no navegador" do projeto. */
export const projectWebUrl = (org: string, name: string) => webUrl(org, seg(name))

export type MyWorkItemPivot = 'assigned' | 'following' | 'mentioned' | 'activity'

const MY_WI_FIELDS = [
  'System.Id',
  'System.Title',
  'System.WorkItemType',
  'System.State',
  'System.AssignedTo',
  'System.TeamProject',
  'System.ChangedDate',
  'System.Tags',
  'System.AreaPath',
  'System.IterationPath',
  'System.CommentCount'
]

function wiqlForPivot(pivot: MyWorkItemPivot): string {
  switch (pivot) {
    case 'assigned':
      return "SELECT [System.Id] FROM WorkItems WHERE [System.AssignedTo] = @Me AND [System.State] <> 'Removed' ORDER BY [System.ChangedDate] DESC"
    case 'following':
      return 'SELECT [System.Id] FROM WorkItems WHERE [System.Id] IN (@Follows) ORDER BY [System.ChangedDate] DESC'
    case 'mentioned':
      return 'SELECT [System.Id] FROM WorkItems WHERE [System.Id] IN (@RecentMentions) ORDER BY [System.ChangedDate] DESC'
    case 'activity':
      return 'SELECT [System.Id] FROM WorkItems WHERE [System.Id] IN (@RecentActivity) ORDER BY [System.ChangedDate] DESC'
  }
}

export async function fetchMyWorkItems(org: string, pivot: MyWorkItemPivot, displayName?: string): Promise<WorkItem[]> {
  let res: { workItems?: { id: number }[] }
  try {
    res = await ado<{ workItems?: { id: number }[] }>({
      org,
      path: '_apis/wit/wiql',
      method: 'POST',
      query: { $top: 200 },
      body: { query: wiqlForPivot(pivot) }
    })
  } catch (err) {
    if (pivot === 'mentioned' && displayName) {
      const escaped = displayName.replace(/'/g, "''")
      res = await ado<{ workItems?: { id: number }[] }>({
        org,
        path: '_apis/wit/wiql',
        method: 'POST',
        query: { $top: 200 },
        body: {
          query: `SELECT [System.Id] FROM WorkItems WHERE [System.History] CONTAINS '${escaped}' ORDER BY [System.ChangedDate] DESC`
        }
      })
    } else {
      throw err
    }
  }
  const ids = (res.workItems ?? []).map((w) => w.id)
  if (ids.length === 0) return []
  const byId = new Map<number, WorkItem>()
  for (let i = 0; i < ids.length; i += 200) {
    const batch = await ado<{ value: WorkItem[] }>({
      org,
      path: '_apis/wit/workitemsbatch',
      method: 'POST',
      body: { ids: ids.slice(i, i + 200), fields: MY_WI_FIELDS }
    })
    for (const w of batch.value ?? []) byId.set(w.id, w)
  }
  return ids.map((id) => byId.get(id)).filter((w): w is WorkItem => !!w)
}

export type MyPrPivot = 'created' | 'assigned'

export async function fetchMyPullRequests(org: string, pivot: MyPrPivot, meId: string): Promise<GitPullRequest[]> {
  return adoList<GitPullRequest>({
    org,
    path: '_apis/git/pullrequests',
    query: {
      $top: 200,
      'searchCriteria.status': 'active',
      ...(pivot === 'created' ? { 'searchCriteria.creatorId': meId } : { 'searchCriteria.reviewerId': meId })
    }
  })
}
