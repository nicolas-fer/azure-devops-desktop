import { AdoIcon } from '@/components/AdoIcon'
// Linha de push: "pessoa enviou N commits para a branch", hash antigo → novo, data, force push e commits expansíveis.
import { useQuery } from '@tanstack/react-query'
import { Avatar, Badge, Code, ErrorBox, Loading, TimeAgo, formatDate } from '@/components/ui'
import { ado } from '@/lib/api'
import { ZERO, firstLine, repoKey, repoPath, shortHash, shortRef, type GitCommit, type GitPush } from '../repoApi'

const INCLUDE = 50

type RefUpdate = GitPush['refUpdates'][number]

/** Heurística: a ref andou sem que nenhum commit novo descenda do hash antigo (reescrita de histórico). */
export function isForcePush(ref: RefUpdate, commits: GitCommit[]): boolean {
  if (ref.oldObjectId === ZERO || ref.newObjectId === ZERO) return false
  if (commits.length >= INCLUDE) return false
  return !commits.some((c) => c.parents?.includes(ref.oldObjectId))
}

export function usePushDetail(org: string, project: string, repo: string, pushId: number) {
  return useQuery({
    queryKey: repoKey(org, project, 'push', repo, pushId),
    staleTime: 60_000,
    queryFn: () => ado<GitPush>({ org, path: `${repoPath(project, repo)}/pushes/${pushId}`, query: { includeCommits: INCLUDE, includeRefUpdates: true } })
  })
}

function Sentence({ push, update, count }: { push: GitPush; update: RefUpdate; count: number | null }) {
  const created = update.oldObjectId === ZERO
  const deleted = update.newObjectId === ZERO
  const what = deleted ? 'excluiu' : created ? 'criou' : 'enviou'
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <span className="font-semibold">{push.pushedBy.displayName}</span>
      <span>
        {what}
        {!deleted && count !== null && ` ${count}${count >= INCLUDE ? '+' : ''} ${count === 1 ? 'commit' : 'commits'}`}
        {deleted ? ' a branch' : created && count !== null ? ' e criou a branch' : ''}
        {deleted ? '' : ' para'}
      </span>
      <Code>{shortRef(update.name)}</Code>
    </span>
  )
}

export function PushRow({
  org,
  project,
  repo,
  push,
  expanded,
  onToggle
}: {
  org: string
  project: string
  repo: string
  push: GitPush
  expanded: boolean
  onToggle: () => void
}) {
  const detail = usePushDetail(org, project, repo, push.pushId)
  const commits: GitCommit[] = detail.data?.commits ?? []
  const refs = push.refUpdates.length ? push.refUpdates : (detail.data?.refUpdates ?? [])
  const count = detail.data ? commits.length : null
  const forced = !!detail.data && refs.some((r) => isForcePush(r, commits))
  return (
    <>
      <tr className="cursor-pointer border-b border-grid-line align-top hover:bg-row-hover" onClick={onToggle}>
        <td className="pt-2 pl-2 text-muted">{expanded ? <AdoIcon name="ChevronDown" className="size-3.5" /> : <AdoIcon name="ChevronRight" className="size-3.5" />}</td>
        <td className="narrow px-3 py-1.5 text-right text-muted">#{push.pushId}</td>
        <td className="px-3 py-1.5">
          <div className="flex gap-2">
            <Avatar identity={push.pushedBy} size={20} />
            <div className="flex min-w-0 flex-col gap-0.5">
              {refs.map((r) => (
                <Sentence key={r.name} push={push} update={r} count={count} />
              ))}
            </div>
            {forced && <span title="O histórico da branch foi reescrito (força de push detectada)"><Badge tone="danger">Force push</Badge></span>}
          </div>
        </td>
        <td className="px-3 py-1.5">
          <div className="flex flex-col gap-0.5">
            {refs.map((r) => (
              <span key={r.name} className="inline-flex items-center gap-1 whitespace-nowrap">
                <Code>{r.oldObjectId === ZERO ? '—' : shortHash(r.oldObjectId)}</Code>→<Code>{r.newObjectId === ZERO ? '—' : shortHash(r.newObjectId)}</Code>
              </span>
            ))}
          </div>
        </td>
        <td className="px-3 py-1.5 whitespace-nowrap text-muted" title={formatDate(push.date)}>
          <TimeAgo date={push.date} />
        </td>
      </tr>
      {expanded && (
        <tr className="border-b border-border bg-surface-2">
          <td />
          <td colSpan={4} className="px-3 py-2">
            {detail.isLoading ? (
              <Loading label="Carregando commits do push…" />
            ) : detail.isError ? (
              <ErrorBox error={detail.error} onRetry={() => detail.refetch()} />
            ) : commits.length === 0 ? (
              <div className="text-muted">Nenhum commit neste push.</div>
            ) : (
              <ul className="flex flex-col gap-1">
                {commits.map((c) => (
                  <li key={c.commitId} className="flex items-center gap-3">
                    <Code>{shortHash(c.commitId)}</Code>
                    <span className="flex-1 truncate">{firstLine(c.comment)}</span>
                    <span className="text-[12px] text-muted">{c.author.name}</span>
                  </li>
                ))}
              </ul>
            )}
          </td>
        </tr>
      )}
    </>
  )
}
