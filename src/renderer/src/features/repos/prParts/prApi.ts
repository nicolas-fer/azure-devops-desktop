// Helpers e chamadas da REST 7.1 usadas pelas partes novas do detalhe da pull request.
import { useQuery } from '@tanstack/react-query'
import { ado, adoList } from '@/lib/api'
import { repoKey, repoPath, useRepoMutation, type GitPullRequest, type PrPolicyEvaluation } from '../repoApi'
import { MERGE_OPTIONS, prPath } from '../prData'

export const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** Política "Require a merge strategy" (limita os tipos de merge permitidos). */
const MERGE_STRATEGY_POLICY_ID = 'fa4e907d-c16b-4a4c-9dfa-4916e5d171ab'

/** Tipos de merge que as políticas permitem; sem política de estratégia, todos. */
export function allowedMergeStrategies(policies: PrPolicyEvaluation[] = []): string[] {
  const all = MERGE_OPTIONS.map((o) => o.value)
  const p = policies.find((e) => {
    const t = e.configuration.type as { id?: string; displayName?: string }
    return e.configuration.isEnabled && (t.id === MERGE_STRATEGY_POLICY_ID || /merge strategy|estrat[eé]gia de merge/i.test(t.displayName ?? ''))
  })
  if (!p) return all
  const s = (p.configuration.settings ?? {}) as unknown as Record<string, unknown>
  const out: string[] = []
  if (s.allowNoFastForward) out.push('noFastForward')
  if (s.allowSquash) out.push('squash')
  if (s.allowRebase) out.push('rebase')
  if (s.allowRebaseMerge) out.push('rebaseMerge')
  return out.length ? out : all
}

export interface PrConflict {
  conflictId: number
  conflictPath?: string
  conflictType?: string
  resolutionStatus?: string
}

/** Conflitos do merge da PR (só consulta quando o merge acusa conflito). */
export function usePrConflicts(org: string, project: string, pr: GitPullRequest | undefined) {
  return useQuery({
    queryKey: repoKey(org, project, 'pr-conflicts', pr?.pullRequestId ?? 0, pr?.lastMergeSourceCommit?.commitId ?? ''),
    enabled: !!pr && pr.mergeStatus === 'conflicts',
    queryFn: () => adoList<PrConflict>({ org, path: `${prPath(project, pr!.repository.name, pr!.pullRequestId)}/conflicts` })
  })
}

/** Branches (heads) do repositório, para o destino do cherry-pick / reversão. */
export function useRepoBranches(org: string, project: string, repo: string, enabled: boolean) {
  return useQuery({
    queryKey: repoKey(org, project, 'branches-pr-dialog', repo),
    enabled,
    queryFn: () => adoList<{ name: string }>({ org, path: `${repoPath(project, repo)}/refs`, query: { filter: 'heads/', $top: 1000 } })
  })
}

/** Cria um cherry-pick ou uma reversão da PR concluída numa branch nova a partir do destino escolhido. */
export function useRefOperation(org: string, project: string, pr: GitPullRequest, kind: 'cherryPicks' | 'reverts') {
  return useRepoMutation(org, project, (v: { onto: string; generated: string }) =>
    ado<{ cherryPickId?: number; revertId?: number }>({
      org,
      method: 'POST',
      path: `${repoPath(project, pr.repository.name)}/${kind}`,
      body: { source: { pullRequestId: pr.pullRequestId }, ontoRefName: `refs/heads/${v.onto}`, generatedRefName: `refs/heads/${v.generated}` }
    })
  )
}

/** Exclui a branch de origem da PR (atualiza a ref para o objeto zero). */
export function useDeleteSourceBranch(org: string, project: string, pr: GitPullRequest) {
  return useRepoMutation(org, project, () =>
    ado({
      org,
      method: 'POST',
      path: `${repoPath(project, pr.repository.name)}/refs`,
      body: [{ name: pr.sourceRefName, oldObjectId: pr.lastMergeSourceCommit?.commitId, newObjectId: '0000000000000000000000000000000000000000' }]
    })
  )
}

export function useAddLabel(org: string, project: string, pr: GitPullRequest) {
  return useRepoMutation(org, project, (name: string) =>
    ado({ org, method: 'POST', path: `${prPath(project, pr.repository.name, pr.pullRequestId)}/labels`, body: { name } })
  )
}

export function useRemoveLabel(org: string, project: string, pr: GitPullRequest) {
  return useRepoMutation(org, project, (labelId: string) =>
    ado({ org, method: 'DELETE', path: `${prPath(project, pr.repository.name, pr.pullRequestId)}/labels/${labelId}` })
  )
}
