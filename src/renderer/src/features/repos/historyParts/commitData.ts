// Dados auxiliares da lista e do detalhe de commits: pull requests vinculadas, estado do build e selos de branch/tag.
import { useMemo } from 'react'
import { useQueries, useQuery } from '@tanstack/react-query'
import { ado, adoList } from '@/lib/api'
import { useRefs } from '../repoParts'
import { repoKey, repoPath, shortRef, type GitCommit, type GitPullRequest, type GitStatus } from '../repoApi'

export type BuildState = 'fail' | 'progress' | 'done' | 'none'

export function buildState(statuses?: GitStatus[]): BuildState {
  if (!statuses || statuses.length === 0) return 'none'
  if (statuses.some((s) => s.state === 'failure' || s.state === 'error')) return 'fail'
  if (statuses.some((s) => s.state === 'pending')) return 'progress'
  return statuses.every((s) => s.state === 'succeeded') ? 'done' : 'none'
}

/** Pull requests cuja última mesclagem gerou cada commit (POST pullrequestquery). */
export function usePrsByCommit(org: string, project: string, repo: string, ids: string[]) {
  return useQuery({
    queryKey: repoKey(org, project, 'commit-prs', repo, ids.join(',')),
    enabled: ids.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const d = await ado<{ results?: Record<string, GitPullRequest[]>[] }>({
        org,
        method: 'POST',
        path: `${repoPath(project, repo)}/pullrequestquery`,
        body: { queries: [{ items: ids, type: 'lastMergeCommit' }] }
      })
      return d.results?.[0] ?? {}
    }
  })
}

/** Estado de build (statuses do commit) de cada commit da lista. */
export function useBuildStates(org: string, project: string, repo: string, ids: string[]) {
  const qs = useQueries({
    queries: ids.map((id) => ({
      queryKey: repoKey(org, project, 'commit-statuses', repo, id),
      queryFn: () => adoList<GitStatus>({ org, path: `${repoPath(project, repo)}/commits/${id}/statuses` }),
      staleTime: 60_000,
      retry: false
    }))
  })
  const map: Record<string, BuildState> = {}
  ids.forEach((id, i) => {
    const d = qs[i]?.data
    if (d) map[id] = buildState(d)
  })
  return map
}

export interface RefBadge {
  name: string
  kind: 'branch' | 'tag'
}

/** commitId → selos de branch e tag que apontam para ele. */
export function useRefBadges(org: string, project: string, repo: string) {
  const heads = useRefs(org, project, repo, 'heads')
  const tags = useRefs(org, project, repo, 'tags')
  return useMemo(() => {
    const m = new Map<string, RefBadge[]>()
    const add = (id: string, b: RefBadge) => m.set(id, [...(m.get(id) ?? []), b])
    for (const r of heads.data ?? []) add(r.objectId, { name: shortRef(r.name), kind: 'branch' })
    for (const r of tags.data ?? []) add(r.peeledObjectId ?? r.objectId, { name: shortRef(r.name), kind: 'tag' })
    return m
  }, [heads.data, tags.data])
}

/** Busca um commit pelo ID (completo ou abreviado). Devolve null se não existir. */
export async function findCommit(org: string, project: string, repo: string, id: string): Promise<GitCommit | null> {
  try {
    return await ado<GitCommit>({ org, path: `${repoPath(project, repo)}/commits/${id}` })
  } catch {
    return null
  }
}
