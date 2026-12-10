// Helpers de links: tipos de link, artefatos de Git/Build e itens vinculados.
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { prZone } from '@/lib/zones'
import { ado, adoList, seg } from '@/lib/api'
import { StateLabel } from '@/components/ui'
import { fetchWorkItems, type WiRelation, type WorkItem } from '../lib'
import { buildZone } from '@/lib/zones'

export interface RelType {
  referenceName: string
  name: string
  attributes?: { usage?: string; topology?: string; enabled?: boolean }
}

const PT_NAME: Record<string, string> = {
  Parent: 'Pai',
  Child: 'Filho',
  Related: 'Relacionado',
  Predecessor: 'Predecessor',
  Successor: 'Sucessor',
  'Duplicate Of': 'Duplicado de',
  Duplicate: 'Duplicado',
  'Tested By': 'Testado por',
  Tests: 'Testa',
  'Tests / Tested By': 'Testa / Testado por',
  Affects: 'Afeta',
  'Affected By': 'Afetado por',
  Branch: 'Branch',
  'Pull Request': 'Pull request',
  'Fixed in Commit': 'Commit',
  'Fixed in Changeset': 'Changeset',
  Build: 'Build',
  'Integrated in build': 'Integrado na build',
  'Found in build': 'Encontrado na build',
  'Hyperlink': 'Hiperlink',
  'Attached File': 'Anexo',
  'Artifact Link': 'Artefato'
}
export const ptRel = (n: string) => PT_NAME[n] ?? n

export function useRelationTypes(org: string) {
  return useQuery({
    queryKey: [org, 'wi-relation-types'],
    staleTime: Infinity,
    queryFn: () => adoList<RelType>({ org, path: '_apis/wit/workitemrelationtypes' })
  })
}

/** Rótulo do tipo de link de uma relação. */
export function relLabel(r: WiRelation, types?: RelType[]): string {
  const attrName = r.attributes?.name as string | undefined
  if (r.rel === 'ArtifactLink' || r.rel === 'Hyperlink' || r.rel === 'AttachedFile') return ptRel(attrName ?? (r.rel === 'Hyperlink' ? 'Hyperlink' : 'Artifact Link'))
  const t = types?.find((x) => x.referenceName === r.rel)
  return ptRel(t?.name ?? attrName ?? r.rel.split('.').pop() ?? r.rel)
}

export const isWorkItemLink = (r: WiRelation) => r.rel.startsWith('System.LinkTypes.') || /^Microsoft\.VSTS\.(Common|TestCase)\.[A-Za-z]*(Link|Affects|Affected|TestedBy|Tests|Shared)/i.test(r.rel) || /workItems\/\d+/i.test(r.url) && r.rel !== 'ArtifactLink' && r.rel !== 'Hyperlink' && r.rel !== 'AttachedFile'
export const wiIdFromUrl = (u: string) => {
  const m = u.match(/workItems\/(\d+)/i)
  return m ? Number(m[1]) : null
}

/** Work items alvo das relações (título, tipo, estado e data), em lote. */
export function useLinkedItems(org: string, project: string, wi: WorkItem) {
  const ids = [...new Set((wi.relations ?? []).filter(isWorkItemLink).map((r) => wiIdFromUrl(r.url)).filter((n): n is number => !!n))]
  return useQuery({
    queryKey: [org, project, 'wi', 'linked', wi.id, wi.rev, ids.join(',')],
    enabled: ids.length > 0,
    queryFn: async () => {
      const items = await fetchWorkItems(org, project, ids, ['System.Id', 'System.Title', 'System.WorkItemType', 'System.State', 'System.ChangedDate', 'System.AssignedTo', 'System.TeamProject'])
      return new Map(items.map((i) => [i.id, i]))
    }
  })
}

// ---------------------------------------------------------------- Artefatos de Git e Build

export type GitArtifact =
  | { kind: 'branch'; repoId: string; name: string }
  | { kind: 'pr'; repoId: string; id: number }
  | { kind: 'commit'; repoId: string; sha: string }
export type Artifact = GitArtifact | { kind: 'build'; id: number }

/**
 * Decodifica os links de artefato do ADO:
 *   vstfs:///Git/Ref/{projeto}%2F{repo}%2FGB{branch}
 *   vstfs:///Git/PullRequestId/{projeto}%2F{repo}%2F{id}
 *   vstfs:///Git/Commit/{projeto}%2F{repo}%2F{sha}
 *   vstfs:///Build/Build/{id}
 */
export function parseArtifact(url: string): Artifact | null {
  const b = url.match(/^vstfs:\/\/\/Build\/Build\/(\d+)$/i)
  if (b) return { kind: 'build', id: Number(b[1]) }
  const m = url.match(/^vstfs:\/\/\/Git\/(Ref|PullRequestId|Commit)\/(.+)$/i)
  if (!m) return null
  const parts = m[2]!.split(/%2F/i)
  if (parts.length < 3) return null
  const repoId = decodeURIComponent(parts[1]!)
  const rest = parts.slice(2).join('%2F')
  const kind = m[1]!.toLowerCase()
  try {
    if (kind === 'ref') {
      const ref = decodeURIComponent(decodeURIComponent(rest))
      if (!ref.startsWith('GB')) return null
      return { kind: 'branch', repoId, name: ref.slice(2) }
    }
    if (kind === 'pullrequestid') return { kind: 'pr', repoId, id: Number(decodeURIComponent(rest)) }
    return { kind: 'commit', repoId, sha: decodeURIComponent(rest) }
  } catch {
    return null
  }
}

const PR_STATUS_LABEL: Record<string, string> = { active: 'Ativo', completed: 'Concluído', abandoned: 'Abandonado' }
const BUILD_LABEL: Record<string, string> = { inProgress: 'Em andamento', notStarted: 'Na fila', completed: 'Concluída', cancelling: 'Cancelando', postponed: 'Adiada' }
const RESULT_LABEL: Record<string, string> = { succeeded: 'Sucesso', failed: 'Falhou', partiallySucceeded: 'Parcial', canceled: 'Cancelada' }

/** Link para a tela do app (branch, commit, PR ou build), com estado quando existe. */
export function ArtifactLink({ org, project, artifact }: { org: string; project: string; artifact: Artifact }) {
  const navigate = useNavigate()
  const repoId = artifact.kind === 'build' ? '' : artifact.repoId
  const repo = useQuery({
    queryKey: [org, 'git-repo-by-id', repoId],
    enabled: artifact.kind !== 'build',
    staleTime: 10 * 60_000,
    queryFn: () => ado<{ name: string; project: { name: string } }>({ org, path: '_apis/git/repositories/' + repoId })
  })
  const pr = useQuery({
    queryKey: [org, 'git-pr-by-id', artifact.kind === 'pr' ? artifact.id : null],
    enabled: artifact.kind === 'pr',
    staleTime: 60_000,
    queryFn: () => ado<{ title: string; status: string; isDraft?: boolean; mergeStatus?: string }>({ org, path: '_apis/git/pullrequests/' + (artifact as { id: number }).id })
  })
  const build = useQuery({
    queryKey: [org, project, 'build-by-id', artifact.kind === 'build' ? artifact.id : null],
    enabled: artifact.kind === 'build',
    staleTime: 60_000,
    queryFn: () => ado<{ buildNumber: string; status: string; result?: string; definition?: { name: string } }>({ org, path: seg(project) + '/_apis/build/builds/' + (artifact as { id: number }).id })
  })
  const linkCls = 'min-w-0 truncate text-left text-link hover:text-link-hover hover:underline disabled:text-disabled disabled:no-underline'

  if (artifact.kind === 'build')
    return (
      <span className="flex min-w-0 items-center gap-2">
        <button type="button" onClick={() => navigate('/' + org + '/' + seg(project) + '/pipelines/run/' + artifact.id)} className={linkCls}>
          <span className="narrow mr-1.5 text-muted">{build.data?.buildNumber ?? '#' + artifact.id}</span>
          {build.data?.definition?.name}
        </button>
        {build.data && <StateLabel zone={buildZone(build.data.status, build.data.result)}>{(build.data.result ? RESULT_LABEL[build.data.result] : BUILD_LABEL[build.data.status]) ?? build.data.status}</StateLabel>}
      </span>
    )

  const base = repo.data ? '/' + org + '/' + seg(repo.data.project.name) + '/repos' : null
  const go = (path: string) => base && navigate(base + path)
  const repoName = repo.data ? seg(repo.data.name) : ''
  if (artifact.kind === 'branch')
    return (
      <button type="button" disabled={!base} onClick={() => go('/files/' + repoName + '?v=' + encodeURIComponent('branch:' + artifact.name))} className={linkCls + ' font-mono text-[12px]'} title={repo.data ? repo.data.name + ' · ' + artifact.name : artifact.name}>
        {artifact.name}
      </button>
    )
  if (artifact.kind === 'commit')
    return (
      <button type="button" disabled={!base} onClick={() => go('/commits/' + repoName + '?c=' + artifact.sha)} className={linkCls + ' font-mono text-[12px]'} title={artifact.sha}>
        {artifact.sha.slice(0, 8)}
      </button>
    )
  return (
    <span className="flex min-w-0 items-center gap-2">
      <button type="button" disabled={!base} onClick={() => go('/pullrequest/' + repoName + '/' + artifact.id)} className={linkCls} title={pr.data?.title}>
        <span className="narrow mr-1.5 text-muted">!{artifact.id}</span>
        {pr.data?.title ?? (pr.isError ? '' : '…')}
      </button>
      {pr.data && <StateLabel zone={prZone(pr.data.status, pr.data.isDraft, pr.data.mergeStatus)}>{PR_STATUS_LABEL[pr.data.status] ?? pr.data.status}</StateLabel>}
    </span>
  )
}