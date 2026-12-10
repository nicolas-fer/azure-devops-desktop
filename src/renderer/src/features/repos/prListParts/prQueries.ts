// Consultas da lista de pull requests: por escopo (repositório ou projeto), por seção da aba Meus,
// times do usuário, políticas/comentários de cada linha e último push sem PR.
import { useQuery } from '@tanstack/react-query'
import { adoList, seg } from '@/lib/api'
import type { Team } from '@/lib/api'
import { repoKey, repoPath, shortRef, ZERO, type GitPullRequest, type GitRepo, type PrPolicyEvaluation } from '../repoApi'
import { prPath } from '../prData'
import type { PrStatus, SectionSpec } from './prTypes'
import { matchesSection, sortRecent, uniqueBy } from './prTypes'

export interface ListScope {
  org: string
  project: string
  /** Sem repositório = todas as pull requests do projeto. */
  repo?: string
}

export const TOP_DEFAULT = 300

export function prsPath(s: ListScope): string {
  return s.repo ? `${repoPath(s.project, s.repo)}/pullrequests` : `${seg(s.project)}/_apis/git/pullrequests`
}

export interface PrQuery {
  status: PrStatus | 'all'
  creatorId?: string
  reviewerId?: string
  sourceRefName?: string
  top?: number
}

export function fetchPrs(scope: ListScope, q: PrQuery): Promise<GitPullRequest[]> {
  return adoList<GitPullRequest>({
    org: scope.org,
    path: prsPath(scope),
    query: {
      'searchCriteria.status': q.status,
      'searchCriteria.creatorId': q.creatorId,
      'searchCriteria.reviewerId': q.reviewerId,
      'searchCriteria.sourceRefName': q.sourceRefName,
      $top: q.top ?? TOP_DEFAULT
    }
  })
}

const scopeKey = (s: ListScope) => repoKey(s.org, s.project, 'prs', s.repo ?? 'all')

/** Lista de uma aba (Ativos, Concluídos, Abandonados). */
export function prListOptions(scope: ListScope, status: PrStatus, top = TOP_DEFAULT) {
  return {
    queryKey: [...scopeKey(scope), 'tab', status, top],
    enabled: !!scope.org && !!scope.project,
    queryFn: () => fetchPrs(scope, { status, top })
  }
}

export function usePrTabList(scope: ListScope, status: PrStatus, enabled = true) {
  const o = prListOptions(scope, status)
  return useQuery({ ...o, enabled: o.enabled && enabled })
}

/** Times de que o usuário faz parte no projeto. */
export function useMyTeams(org: string, project: string) {
  return useQuery({
    queryKey: [org, project, 'my-teams'],
    enabled: !!org && !!project,
    staleTime: 5 * 60_000,
    queryFn: () => adoList<Team>({ org, path: `_apis/projects/${seg(project)}/teams`, query: { $mine: true, $top: 500 } })
  })
}

export interface MineCtx {
  scope: ListScope
  meId: string | undefined
  teamIds: string[]
}

/** Opções da query de uma seção da aba Meus (usadas pela seção e pela contagem da aba). */
export function sectionOptions(ctx: MineCtx, spec: SectionSpec) {
  const { scope, meId, teamIds } = ctx
  const ready = !!scope.org && !!scope.project && (spec.kind === 'any' || !!meId)
  return {
    queryKey: [...scopeKey(scope), 'section', spec.kind, spec.status, spec.kind === 'teams' ? teamIds.join(',') : (meId ?? '')],
    enabled: ready,
    queryFn: async (): Promise<GitPullRequest[]> => {
      let all: GitPullRequest[] = []
      if (spec.kind === 'creator') all = await fetchPrs(scope, { status: spec.status, creatorId: meId })
      else if (spec.kind === 'reviewer') all = await fetchPrs(scope, { status: spec.status, reviewerId: meId })
      else if (spec.kind === 'teams')
        all = (await Promise.all(teamIds.map((t) => fetchPrs(scope, { status: spec.status, reviewerId: t })))).flat()
      else all = await fetchPrs(scope, { status: spec.status })
      return uniqueBy(all, (p) => String(p.pullRequestId)).sort(sortRecent)
    }
  }
}

export const applySection = (rows: GitPullRequest[] | undefined, spec: SectionSpec) => (rows ?? []).filter((p) => matchesSection(p, spec))

// ---------------------------------------------------------------- Detalhes de cada linha (comentários e políticas)

export interface RowExtra {
  resolved: number
  total: number
  policy: { state: 'done' | 'fail' | 'progress'; approved: number; total: number } | null
}

const RESOLVED = new Set(['fixed', 'wontFix', 'closed', 'byDesign'])
const STATUS_NAMES = ['active', 'active', 'fixed', 'wontFix', 'closed', 'byDesign', 'pending']

interface ThreadMini {
  status?: string | number
  isDeleted?: boolean
  comments?: { isDeleted?: boolean; commentType?: string | number }[]
}

export function usePrRowExtra(org: string, project: string, pr: GitPullRequest, enabled: boolean) {
  return useQuery({
    queryKey: repoKey(org, project, 'pr-row-extra', pr.repository.id, pr.pullRequestId),
    enabled,
    staleTime: 60_000,
    queryFn: async (): Promise<RowExtra> => {
      const [threads, evals] = await Promise.all([
        adoList<ThreadMini>({ org, path: `${prPath(project, pr.repository.name, pr.pullRequestId)}/threads` }).catch(() => [] as ThreadMini[]),
        pr.status === 'active'
          ? adoList<PrPolicyEvaluation>({
              org,
              path: `${seg(project)}/_apis/policy/evaluations`,
              query: { artifactId: `vstfs:///CodeReview/CodeReviewId/${pr.repository.project.id}/${pr.codeReviewId ?? pr.pullRequestId}` },
              apiVersion: '7.1-preview.1'
            }).catch(() => [] as PrPolicyEvaluation[])
          : Promise.resolve([] as PrPolicyEvaluation[])
      ])
      const real = threads.filter(
        (t) => !t.isDeleted && (t.comments ?? []).some((c) => !c.isDeleted && String(c.commentType ?? '').toLowerCase() !== 'system')
      )
      const resolved = real.filter((t) => {
        const k = typeof t.status === 'number' ? (STATUS_NAMES[t.status] ?? 'active') : String(t.status ?? 'active')
        return RESOLVED.has(k)
      }).length
      const pol = evals.filter((e) => e.configuration?.isEnabled !== false)
      const approved = pol.filter((e) => e.status === 'approved').length
      let policy: RowExtra['policy'] = null
      if (pol.length) {
        const bad = pol.some((e) => e.configuration?.isBlocking && (e.status === 'rejected' || e.status === 'broken'))
        const running = pol.some((e) => e.status === 'running' || e.status === 'queued')
        policy = { state: bad ? 'fail' : approved === pol.length ? 'done' : running || approved < pol.length ? 'progress' : 'done', approved, total: pol.length }
      }
      return { resolved, total: real.length, policy }
    }
  })
}

// ---------------------------------------------------------------- Último push sem PR

export interface RecentPush {
  repo: string
  branch: string
  date: Date
}

interface PushMini {
  date: string
  refUpdates?: { name: string; newObjectId: string }[]
}

/** Último push do usuário (24 h) numa branch que não é a padrão e que ainda não tem PR. */
export function useRecentPush(scope: ListScope, repos: GitRepo[] | undefined, meId: string | undefined) {
  const list = (scope.repo ? repos?.filter((r) => r.name === scope.repo) : repos)?.filter((r) => !r.isDisabled).slice(0, 15)
  return useQuery({
    queryKey: [...scopeKey(scope), 'recent-push', meId ?? '', (list ?? []).map((r) => r.name).join(',')],
    enabled: !!meId && !!list?.length,
    staleTime: 60_000,
    queryFn: async (): Promise<RecentPush | null> => {
      const from = new Date(Date.now() - 24 * 3600_000).toISOString()
      const perRepo = await Promise.all(
        list!.map(async (r) => {
          const pushes = await adoList<PushMini>({
            org: scope.org,
            path: `${repoPath(scope.project, r.name)}/pushes`,
            query: { 'searchCriteria.pusherId': meId, 'searchCriteria.fromDate': from, 'searchCriteria.includeRefUpdates': true, $top: 10 }
          }).catch(() => [] as PushMini[])
          const out: RecentPush[] = []
          for (const p of pushes)
            for (const u of p.refUpdates ?? []) {
              if (!u.name.startsWith('refs/heads/') || u.newObjectId === ZERO) continue
              const branch = shortRef(u.name)
              if (r.defaultBranch && shortRef(r.defaultBranch) === branch) continue
              out.push({ repo: r.name, branch, date: new Date(p.date) })
            }
          return out
        })
      )
      const cands = perRepo.flat().sort((a, b) => b.date.getTime() - a.date.getTime())
      const seen = new Set<string>()
      for (const c of cands.slice(0, 8)) {
        const k = c.repo + '/' + c.branch
        if (seen.has(k)) continue
        seen.add(k)
        const prs = await fetchPrs({ ...scope, repo: c.repo }, { status: 'all', sourceRefName: 'refs/heads/' + c.branch, top: 20 }).catch(() => [] as GitPullRequest[])
        const blocked = prs.some((p) => p.status === 'active' || new Date(p.closedDate ?? p.creationDate).getTime() >= c.date.getTime() - 60_000)
        if (!blocked) return c
      }
      return null
    }
  })
}

