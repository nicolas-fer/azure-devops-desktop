import { useQuery } from '@tanstack/react-query'
import { ado, adoList, seg, webUrl, type ListResponse } from '@/lib/api'
import type { TaskGroup, TaskGroupRefBuild, TaskGroupRefRelease, TaskGroupRevision } from './types'

export const taskGroupsWebUrl = (org: string, project: string, taskGroupId?: string) =>
  webUrl(org, `${seg(project)}/_taskgroups${taskGroupId ? `?taskGroupId=${seg(taskGroupId)}` : ''}`)

function pickLatestById(items: TaskGroup[]): TaskGroup[] {
  const byId = new Map<string, TaskGroup>()
  for (const item of items) {
    if (item.deleted) continue
    const prev = byId.get(item.id)
    if (!prev) {
      byId.set(item.id, item)
      continue
    }
    const prevMajor = prev.version?.major ?? 0
    const nextMajor = item.version?.major ?? 0
    if (nextMajor > prevMajor || (nextMajor === prevMajor && (item.revision ?? 0) > (prev.revision ?? 0))) {
      byId.set(item.id, item)
    }
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }))
}

export function useTaskGroups(org: string, project: string) {
  return useQuery({
    queryKey: [org, project, 'pipelines', 'taskgroups'],
    enabled: !!org && !!project,
    queryFn: async () => {
      const items = await adoList<TaskGroup>({
        org,
        path: `${seg(project)}/_apis/distributedtask/taskgroups`,
        query: { expanded: true }
      })
      return pickLatestById(items)
    }
  })
}

export function useTaskGroup(org: string, project: string, taskGroupId: string | undefined) {
  return useQuery({
    queryKey: [org, project, 'pipelines', 'taskgroup', taskGroupId],
    enabled: !!org && !!project && !!taskGroupId,
    queryFn: async () => {
      const res = await ado<ListResponse<TaskGroup> | TaskGroup>({
        org,
        path: `${seg(project)}/_apis/distributedtask/taskgroups/${seg(taskGroupId!)}`,
        query: { expanded: true }
      })
      if (Array.isArray((res as ListResponse<TaskGroup>).value)) {
        const list = pickLatestById((res as ListResponse<TaskGroup>).value)
        return list[0] ?? (res as ListResponse<TaskGroup>).value[0] ?? null
      }
      return res as TaskGroup
    }
  })
}

export function useTaskGroupRevisions(org: string, project: string, taskGroupId: string | undefined) {
  return useQuery({
    queryKey: [org, project, 'pipelines', 'taskgroup', taskGroupId, 'revisions'],
    enabled: !!org && !!project && !!taskGroupId,
    queryFn: async () => {
      const list = await adoList<TaskGroupRevision>({
        org,
        path: `${seg(project)}/_apis/distributedtask/taskgroups/${seg(taskGroupId!)}/revisions`
      })
      return [...list].sort((a, b) => b.revision - a.revision)
    }
  })
}

interface RawBuildDef {
  id: number
  name: string
  path?: string
  process?: {
    phases?: {
      steps?: { task?: { id?: string; definitionType?: string } }[]
    }[]
  }
}

interface RawReleaseDef {
  id: number
  name: string
  path?: string
  environments?: {
    name: string
    deployPhases?: {
      workflowTasks?: { taskId?: string; definitionType?: string }[]
    }[]
  }[]
}

export function useTaskGroupReferences(org: string, project: string, taskGroupId: string | undefined) {
  return useQuery({
    queryKey: [org, project, 'pipelines', 'taskgroup', taskGroupId, 'references'],
    enabled: !!org && !!project && !!taskGroupId,
    queryFn: async (): Promise<{ builds: TaskGroupRefBuild[]; releases: TaskGroupRefRelease[] }> => {
      const [buildDefs, releaseDefs] = await Promise.all([
        adoList<RawBuildDef>({
          org,
          path: `${seg(project)}/_apis/build/definitions`,
          query: { includeAllProperties: true, $top: 200 }
        }).catch(() => [] as RawBuildDef[]),
        adoList<RawReleaseDef>({
          org,
          host: 'vsrm',
          path: `${seg(project)}/_apis/release/definitions`,
          query: { $expand: 'environments', $top: 200 }
        }).catch(() => [] as RawReleaseDef[])
      ])

      const idLower = taskGroupId!.toLowerCase()
      const builds: TaskGroupRefBuild[] = []
      for (const def of buildDefs) {
        const used = (def.process?.phases ?? []).some((p) =>
          (p.steps ?? []).some((s) => s.task?.id?.toLowerCase() === idLower && (!s.task.definitionType || s.task.definitionType === 'metaTask'))
        )
        if (used) builds.push({ id: def.id, name: def.name, path: def.path })
      }

      const releases: TaskGroupRefRelease[] = []
      for (const def of releaseDefs) {
        const matchedEnvs = (def.environments ?? [])
          .filter((env) =>
            (env.deployPhases ?? []).some((p) =>
              (p.workflowTasks ?? []).some((t) => t.taskId?.toLowerCase() === idLower && (!t.definitionType || t.definitionType === 'metaTask'))
            )
          )
          .map((env) => env.name)
        if (matchedEnvs.length > 0) {
          releases.push({ id: def.id, name: def.name, path: def.path, environments: matchedEnvs })
        }
      }

      return { builds, releases }
    }
  })
}

export function buildTaskGroupExportPayload(tg: TaskGroup): Record<string, unknown> {
  const {
    id: _id,
    revision: _revision,
    createdBy: _createdBy,
    createdOn: _createdOn,
    modifiedBy: _modifiedBy,
    modifiedOn: _modifiedOn,
    _links: _links,
    ...rest
  } = tg
  return rest
}

export function downloadTaskGroupJson(tg: TaskGroup) {
  const payload = buildTaskGroupExportPayload(tg)
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  const safe = tg.name.replace(/[<>:"/\\|?*]+/g, '_').trim() || 'task-group'
  a.href = url
  a.download = `${safe}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
