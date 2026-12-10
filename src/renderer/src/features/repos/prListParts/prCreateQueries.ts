// Consultas e escrita da criação de pull request: prévia (commits e alterações), PR ativa para o par,
// template do repositório, busca de pessoas/grupos e de work items, criação com tags e vínculos.
import { useQuery } from '@tanstack/react-query'
import { ado, adoList, seg } from '@/lib/api'
import { fileText } from '../CommitsScreen'
import { refName, repoKey, repoPath, type GitChange, type GitCommit, type GitPullRequest, type WorkItemMini } from '../repoApi'

export interface Preview {
  changes: GitChange[]
  aheadCount: number
  behindCount: number
}

export function usePrPreview(org: string, project: string, repo: string, source: string, target: string) {
  const ok = !!source && !!target && source !== target
  const diff = useQuery({
    queryKey: repoKey(org, project, 'pr-preview', repo, source, target),
    enabled: ok,
    queryFn: () =>
      ado<Preview>({
        org,
        path: `${repoPath(project, repo)}/diffs/commits`,
        query: { baseVersion: target, baseVersionType: 'branch', targetVersion: source, targetVersionType: 'branch', $top: 2000 }
      })
  })
  const commits = useQuery({
    queryKey: repoKey(org, project, 'pr-preview-commits', repo, source, target),
    enabled: ok,
    queryFn: () =>
      adoList<GitCommit>({
        org,
        path: `${repoPath(project, repo)}/commits`,
        query: {
          'searchCriteria.itemVersion.version': source,
          'searchCriteria.itemVersion.versionType': 'branch',
          'searchCriteria.compareVersion.version': target,
          'searchCriteria.compareVersion.versionType': 'branch',
          $top: 100
        }
      })
  })
  return { diff, commits }
}

/** PR ativa já existente para o par origem/destino. */
export function useActivePrForPair(org: string, project: string, repo: string, source: string, target: string) {
  return useQuery({
    queryKey: repoKey(org, project, 'pr-pair', repo, source, target),
    enabled: !!source && !!target && source !== target,
    queryFn: async () =>
      (
        await adoList<GitPullRequest>({
          org,
          path: `${repoPath(project, repo)}/pullrequests`,
          query: {
            'searchCriteria.status': 'active',
            'searchCriteria.sourceRefName': refName(source),
            'searchCriteria.targetRefName': refName(target),
            $top: 5
          }
        })
      )[0] ?? null
  })
}

/** Template de PR do repositório (pull_request_template.md), lido da branch de destino. */
export function usePrTemplate(org: string, project: string, repo: string, target: string) {
  return useQuery({
    queryKey: repoKey(org, project, 'pr-template', repo, target),
    enabled: !!target,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<{ path: string; text: string } | null> => {
      const paths = [
        `/.azuredevops/pull_request_template/branches/${target}.md`,
        '/.azuredevops/pull_request_template.md',
        '/.vsts/pull_request_template.md',
        '/docs/pull_request_template.md',
        '/pull_request_template.md'
      ]
      for (const path of paths) {
        const text = await fileText(org, project, repo, path, { type: 'branch', name: target })
        if (text.trim()) return { path, text }
      }
      return null
    }
  })
}

export interface IdentityHit {
  id: string
  providerDisplayName: string
  isContainer?: boolean
}

/** Pessoas e grupos (API de identidades). */
export function useIdentitySearch(org: string, project: string, text: string) {
  const t = text.trim()
  return useQuery({
    queryKey: repoKey(org, project, 'pr-who', t),
    enabled: t.length >= 2,
    staleTime: 60_000,
    queryFn: () =>
      adoList<IdentityHit>({ org, host: 'vssps', path: '_apis/identities', query: { searchFilter: 'General', filterValue: t, queryMembership: 'None' } })
  })
}

const wiql = (s: string) => s.replace(/'/g, "''")

/** Work items por ID ou trecho do título; sem texto, os alterados recentemente por mim. */
export function useWorkItemSearch(org: string, project: string, text: string) {
  const t = text.trim().replace(/^#/, '')
  return useQuery({
    queryKey: repoKey(org, project, 'pr-wi-search', t),
    staleTime: 30_000,
    queryFn: async (): Promise<WorkItemMini[]> => {
      const where = !t
        ? '[System.ChangedBy] = @Me'
        : /^\d+$/.test(t)
          ? `[System.Id] = ${t} OR [System.Title] CONTAINS '${wiql(t)}'`
          : `[System.Title] CONTAINS '${wiql(t)}'`
      const q = await ado<{ workItems?: { id: number }[] }>({
        org,
        method: 'POST',
        path: `${seg(project)}/_apis/wit/wiql`,
        query: { $top: 15 },
        body: { query: `SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND (${where}) ORDER BY [System.ChangedDate] DESC` }
      })
      const ids = (q.workItems ?? []).map((w) => w.id).slice(0, 15)
      if (!ids.length) return []
      return adoList<WorkItemMini>({
        org,
        path: `${seg(project)}/_apis/wit/workitems`,
        query: { ids: ids.join(','), fields: 'System.Id,System.Title,System.State,System.WorkItemType' }
      })
    }
  })
}

export interface CreatePrInput {
  source: string
  target: string
  title: string
  description: string
  isDraft: boolean
  reviewers: { id: string; isRequired: boolean }[]
  workItems: string[]
  tags: string[]
}

/** Cria a PR e garante que tags e work items foram gravados (reaplica o que a resposta não trouxer). */
export async function createPullRequest(org: string, project: string, repo: { id: string; name: string; project: { id: string } }, v: CreatePrInput): Promise<GitPullRequest> {
  const rp = repoPath(project, repo.name)
  const pr = await ado<GitPullRequest>({
    org,
    method: 'POST',
    path: `${rp}/pullrequests`,
    body: {
      sourceRefName: refName(v.source),
      targetRefName: refName(v.target),
      title: v.title.trim(),
      description: v.description.trim(),
      isDraft: v.isDraft,
      reviewers: v.reviewers.map((r) => ({ id: r.id, isRequired: r.isRequired })),
      workItemRefs: v.workItems.map((id) => ({ id })),
      labels: v.tags.map((name) => ({ name }))
    }
  })
  const have = new Set((pr.labels ?? []).map((l) => l.name.toLowerCase()))
  for (const name of v.tags) {
    if (have.has(name.toLowerCase())) continue
    await ado({ org, method: 'POST', path: `${rp}/pullrequests/${pr.pullRequestId}/labels`, body: { name } }).catch(() => undefined)
  }
  if (v.workItems.length) {
    const linked = await adoList<{ id: string }>({ org, path: `${rp}/pullrequests/${pr.pullRequestId}/workitems` }).catch(() => null)
    if (linked) {
      const ids = new Set(linked.map((w) => String(w.id)))
      for (const id of v.workItems.filter((i) => !ids.has(i))) {
        await ado({
          org,
          method: 'PATCH',
          path: `_apis/wit/workitems/${id}`,
          contentType: 'application/json-patch+json',
          body: [
            {
              op: 'add',
              path: '/relations/-',
              value: {
                rel: 'ArtifactLink',
                url: `vstfs:///Git/PullRequestId/${repo.project.id}%2F${repo.id}%2F${pr.pullRequestId}`,
                attributes: { name: 'Pull Request' }
              }
            }
          ]
        }).catch(() => undefined)
      }
    }
  }
  return pr
}
