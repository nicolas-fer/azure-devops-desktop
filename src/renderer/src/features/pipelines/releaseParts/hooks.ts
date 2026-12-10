// Consultas (react-query) da área de Releases. Chaves começam com [org, project, 'releases'] para invalidar junto com as demais.
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { ado, adoList, adoRaw, seg, type ListResponse } from '@/lib/api'
import type { RDef, RDefRevision, RDeployment, RFolder, RRelease } from './model'
import { vsrmPath } from './model'

export function useFolders(org: string, project: string) {
  return useQuery({
    queryKey: [org, project, 'releases', 'folders'],
    enabled: !!org && !!project,
    queryFn: () => adoList<RFolder>({ org, host: 'vsrm', path: vsrmPath(project, 'folders') })
  })
}

export function useFullDefinition(org: string, project: string, id: number | undefined) {
  return useQuery({
    queryKey: [org, project, 'releases', 'fulldef', id],
    enabled: !!org && !!project && !!id,
    queryFn: () => ado<RDef>({ org, host: 'vsrm', path: vsrmPath(project, `definitions/${id}`) })
  })
}

export function useDefinitionRevisions(org: string, project: string, id: number | undefined) {
  return useQuery({
    queryKey: [org, project, 'releases', 'defrevisions', id],
    enabled: !!org && !!project && !!id,
    queryFn: () => adoList<RDefRevision>({ org, host: 'vsrm', path: vsrmPath(project, `definitions/${id}/revisions`) })
  })
}

export interface ReleaseListFilter {
  definitionId: number | undefined
  /** draft | active | abandoned (vazio = todos). */
  statusFilter?: string
}

/** Releases da definição com environments e artefatos, paginadas por continuationToken. */
export function useReleasesPaged(org: string, project: string, f: ReleaseListFilter) {
  return useInfiniteQuery({
    queryKey: [org, project, 'releases', 'paged', f],
    enabled: !!org && !!project && !!f.definitionId,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const { data, continuationToken } = await adoRaw<ListResponse<RRelease>>({
        org,
        host: 'vsrm',
        path: vsrmPath(project, 'releases'),
        query: {
          definitionId: f.definitionId,
          $top: 50,
          $expand: 'environments,artifacts',
          queryOrder: 'descending',
          statusFilter: f.statusFilter || undefined,
          continuationToken: pageParam ?? undefined
        }
      })
      return { items: data?.value ?? [], next: continuationToken }
    },
    getNextPageParam: (last) => last.next ?? undefined,
    refetchInterval: 15000
  })
}

export function useReleaseFull(org: string, project: string, id: number) {
  return useQuery({
    queryKey: [org, project, 'releases', 'release-full', id],
    enabled: !!org && !!project && !!id,
    queryFn: () => ado<RRelease>({ org, host: 'vsrm', path: vsrmPath(project, `releases/${id}`) }),
    refetchInterval: 10000
  })
}

export function useDeployments(org: string, project: string, definitionId: number | undefined, deploymentStatus?: string, definitionEnvironmentId?: number) {
  return useQuery({
    queryKey: [org, project, 'releases', 'deployments', definitionId, deploymentStatus ?? '', definitionEnvironmentId ?? 0],
    enabled: !!org && !!project && !!definitionId,
    queryFn: () =>
      adoList<RDeployment>({
        org,
        host: 'vsrm',
        path: vsrmPath(project, 'deployments'),
        query: {
          definitionId,
          $top: 100,
          queryOrder: 'descending',
          deploymentStatus: deploymentStatus || undefined,
          definitionEnvironmentId: definitionEnvironmentId || undefined
        }
      }),
    refetchInterval: 20000
  })
}

export interface ArtifactVersions {
  alias: string
  defaultVersion?: { id: string; name: string; sourceId?: string }
  versions?: { id: string; name: string; sourceId?: string }[]
  errorMessage?: string
}

export function useArtifactVersions(org: string, project: string, definitionId: number | undefined) {
  return useQuery({
    queryKey: [org, project, 'releases', 'artifact-versions', definitionId],
    enabled: !!org && !!project && !!definitionId,
    queryFn: async () => {
      const r = await ado<{ artifactVersions?: ArtifactVersions[] }>({
        org,
        host: 'vsrm',
        path: vsrmPath(project, 'artifacts/versions'),
        query: { releaseDefinitionId: definitionId }
      })
      return r?.artifactVersions ?? []
    }
  })
}

export function useLogText(org: string, logUrl: string | null | undefined, live: boolean) {
  return useQuery({
    queryKey: ['releases-log', org, logUrl],
    enabled: !!logUrl,
    queryFn: () => ado<string>({ org, path: logUrl!, responseType: 'text', apiVersion: null }),
    refetchInterval: live ? 5000 : false
  })
}

export interface BuildChangeRow {
  id: string
  message?: string
  timestamp?: string
  author?: { displayName?: string }
}

export function useBuildChanges(org: string, project: string, buildId: number | undefined) {
  return useQuery({
    queryKey: [org, project, 'releases', 'build-changes', buildId],
    enabled: !!org && !!project && !!buildId,
    queryFn: () => adoList<BuildChangeRow>({ org, path: `${seg(project)}/_apis/build/builds/${buildId}/changes`, query: { $top: 100 } })
  })
}

export interface WorkItemRow {
  id: number
  fields: Record<string, unknown>
}

export function useBuildWorkItems(org: string, project: string, buildId: number | undefined) {
  return useQuery({
    queryKey: [org, project, 'releases', 'build-workitems', buildId],
    enabled: !!org && !!project && !!buildId,
    queryFn: async () => {
      const refs = await adoList<{ id: string }>({ org, path: `${seg(project)}/_apis/build/builds/${buildId}/workitems`, query: { $top: 100 } })
      const ids = refs.map((r) => r.id).slice(0, 100)
      if (!ids.length) return [] as WorkItemRow[]
      return adoList<WorkItemRow>({
        org,
        path: `${seg(project)}/_apis/wit/workitems`,
        query: { ids: ids.join(','), fields: 'System.Title,System.State,System.WorkItemType,System.AssignedTo' }
      })
    }
  })
}

export interface VarGroupLite {
  id: number
  name: string
  variables: Record<string, { value?: string | null; isSecret?: boolean }>
}

export function useVariableGroupsByIds(org: string, project: string, ids: number[]) {
  return useQuery({
    queryKey: [org, project, 'releases', 'vargroups', ids.join(',')],
    enabled: !!org && !!project && ids.length > 0,
    queryFn: () =>
      adoList<VarGroupLite>({
        org,
        path: `${seg(project)}/_apis/distributedtask/variablegroups`,
        query: { groupIds: ids.join(',') },
        apiVersion: '7.1'
      })
  })
}
