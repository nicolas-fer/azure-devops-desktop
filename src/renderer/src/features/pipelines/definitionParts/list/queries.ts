// Hooks de leitura da lista de pipelines (aba Execuções, assistente Novo pipeline, pastas). Chaves começam com [org, project, 'pipelines'].
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { ado, adoList, adoRaw, seg, type ListResponse } from '@/lib/api'
import { isRunning } from '../../lib'
import type { Build, BuildRepo, GitRef } from '../../types'

export interface ProjectBuildFilter {
  definitionId?: number
  statusFilter?: string
  resultFilter?: string
  branch?: string
  requestedFor?: string
  repositoryId?: string
  tag?: string
}

/** Todas as execuções do projeto (sem definitions), paginadas por continuationToken. */
export function useProjectBuilds(org: string, project: string, f: ProjectBuildFilter) {
  return useInfiniteQuery({
    queryKey: [org, project, 'pipelines', 'project-builds', f],
    enabled: !!org && !!project,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const { data, continuationToken } = await adoRaw<ListResponse<Build>>({
        org,
        path: `${seg(project)}/_apis/build/builds`,
        query: {
          definitions: f.definitionId,
          $top: 50,
          continuationToken: pageParam ?? undefined,
          statusFilter: f.statusFilter || undefined,
          resultFilter: f.resultFilter || undefined,
          branchName: f.branch ? `refs/heads/${f.branch}` : undefined,
          requestedFor: f.requestedFor || undefined,
          repositoryId: f.repositoryId || undefined,
          repositoryType: f.repositoryId ? 'TfsGit' : undefined,
          tagFilters: f.tag || undefined
        }
      })
      return { items: data?.value ?? [], next: continuationToken }
    },
    getNextPageParam: (last) => last.next ?? undefined,
    refetchInterval: (q) => (q.state.data?.pages.some((p) => p.items.some(isRunning)) ? 5000 : false)
  })
}

/** Pastas de pipelines (inclui pastas vazias). */
export function useBuildFolders(org: string, project: string) {
  return useQuery({
    queryKey: [org, project, 'pipelines', 'folders'],
    enabled: !!org && !!project,
    queryFn: () => adoList<{ path: string; description?: string }>({ org, path: `${seg(project)}/_apis/build/folders` })
  })
}

/** Tags usadas nas execuções do projeto. */
export function useBuildTags(org: string, project: string) {
  return useQuery({
    queryKey: [org, project, 'pipelines', 'tags'],
    enabled: !!org && !!project,
    queryFn: () => adoList<string>({ org, path: `${seg(project)}/_apis/build/tags` })
  })
}

/** Repositórios Git do projeto. */
export function useGitRepos(org: string, project: string) {
  return useQuery({
    queryKey: [org, project, 'pipelines', 'git-repos'],
    enabled: !!org && !!project,
    queryFn: () => adoList<BuildRepo & { defaultBranch?: string; isDisabled?: boolean }>({ org, path: `${seg(project)}/_apis/git/repositories` })
  })
}

/** Branches (heads) de um repositório. */
export function useHeadRefs(org: string, project: string, repoId: string | undefined) {
  return useQuery({
    queryKey: [org, project, 'pipelines', 'new-refs', repoId],
    enabled: !!org && !!project && !!repoId,
    queryFn: () => adoList<GitRef>({ org, path: `${seg(project)}/_apis/git/repositories/${repoId}/refs`, query: { filter: 'heads/', $top: 1000 } })
  })
}

/** Arquivos .yml/.yaml da raiz e subpastas de um repositório em uma branch. */
export function useYamlFiles(org: string, project: string, repoId: string | undefined, branch: string | undefined) {
  return useQuery({
    queryKey: [org, project, 'pipelines', 'yaml-files', repoId, branch],
    enabled: !!org && !!project && !!repoId && !!branch,
    queryFn: async () => {
      const items = await adoList<{ path: string; isFolder?: boolean }>({
        org,
        path: `${seg(project)}/_apis/git/repositories/${repoId}/items`,
        query: {
          recursionLevel: 'full',
          scopePath: '/',
          'versionDescriptor.version': branch,
          'versionDescriptor.versionType': 'branch'
        }
      })
      return items.filter((i) => !i.isFolder && /\.ya?ml$/i.test(i.path)).map((i) => i.path.replace(/^\//, ''))
    }
  })
}

/** Conteúdo de um arquivo em uma branch (para revisar o YAML existente). */
export function useRepoText(org: string, project: string, repoId: string | undefined, branch: string | undefined, path: string | undefined) {
  return useQuery({
    queryKey: [org, project, 'pipelines', 'new-file', repoId, branch, path],
    enabled: !!org && !!project && !!repoId && !!branch && !!path,
    retry: false,
    queryFn: async () => {
      const data = await ado<{ content?: string }>({
        org,
        path: `${seg(project)}/_apis/git/repositories/${repoId}/items`,
        query: { path: `/${path}`, includeContent: true, 'versionDescriptor.version': branch, 'versionDescriptor.versionType': 'branch' }
      })
      return data?.content ?? ''
    }
  })
}
