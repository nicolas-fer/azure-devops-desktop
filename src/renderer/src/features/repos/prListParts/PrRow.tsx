// Linha de pull request no formato do portal: avatar do autor, título, "quer mesclar", selos,
// revisores com voto, comentários resolvidos, políticas e tempo relativo.
import { useEffect, useRef, useState } from 'react'
import { Avatar, Badge, StatusIcon, TimeAgo, cx, type Zone } from '@/components/ui'
import { AdoIcon } from '@/components/AdoIcon'
import { prZone, voteLabel } from '@/lib/zones'
import { shortRef, type GitPullRequest, type PrReviewer } from '../repoApi'
import { usePrRowExtra } from './prQueries'

/** Avatar do revisor com o selo do voto (aprovado, com sugestões, aguardando autor, rejeitado). */
export function ReviewerDot({ r, size = 22 }: { r: PrReviewer; size?: number }) {
  const v = r.vote
  const badge =
    v >= 5 ? { cls: 'bg-zone-done text-white', icon: <AdoIcon name="CheckMark" size={8} /> }
    : v === -5 ? { cls: 'bg-zone-progress text-white', icon: <AdoIcon name="Subtract" size={8} /> }
    : v <= -10 ? { cls: 'bg-zone-fail text-white', icon: <AdoIcon name="Cancel" size={8} /> }
    : null
  return (
    <span className="relative inline-flex shrink-0" title={`${r.displayName}${r.isRequired ? ' (obrigatório)' : ''}: ${voteLabel(v)}`}>
      <Avatar identity={r} size={size} />
      {r.isRequired && <span className="absolute -top-0.5 -left-0.5 size-2 rounded-full border border-surface bg-accent" />}
      {badge && (
        <span className={cx('absolute -right-1 -bottom-1 inline-flex size-3 items-center justify-center rounded-full border border-surface', badge.cls)}>
          {badge.icon}
        </span>
      )}
    </span>
  )
}

/** Fica verdadeiro na primeira vez que o elemento entra na área visível. */
export function useSeen<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || seen) return
    if (typeof IntersectionObserver === 'undefined') {
      setSeen(true)
      return
    }
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) {
        setSeen(true)
        io.disconnect()
      }
    })
    io.observe(el)
    return () => io.disconnect()
  }, [seen])
  return [ref, seen] as const
}

function RowExtras({ org, project, pr }: { org: string; project: string; pr: GitPullRequest }) {
  const q = usePrRowExtra(org, project, pr, true)
  const x = q.data
  return (
    <>
      <span className="flex w-14 shrink-0 items-center gap-1 text-[12px] text-muted" title={x ? `${x.resolved} de ${x.total} comentários resolvidos` : 'Comentários'}>
        {x && x.total > 0 && (
          <>
            <AdoIcon name="Comment" size={14} />
            <span className="narrow font-semibold">
              {x.resolved}/{x.total}
            </span>
          </>
        )}
      </span>
      <span className="flex w-10 shrink-0 items-center text-[12px]" title={x?.policy ? `Políticas: ${x.policy.approved} de ${x.policy.total} aprovadas` : 'Sem políticas'}>
        {x?.policy?.state === 'done' && <AdoIcon name="StatusCircleCheckmark" size={16} className="text-done-ink" />}
        {x?.policy?.state === 'fail' && <AdoIcon name="StatusCircleErrorX" size={16} className="text-fail-ink" />}
        {x?.policy?.state === 'progress' && <StatusIcon zone="progress" />}
      </span>
    </>
  )
}

/** Descrição do problema de mesclagem que deixa o PR na zona de falha. */
const mergeProblem = (mergeStatus?: string) =>
  mergeStatus === 'conflicts' ? 'Conflitos de mesclagem' : mergeStatus === 'rejectedByPolicy' ? 'Rejeitado por política' : 'Falha na mesclagem'

export function PrRow({
  pr,
  org,
  project,
  mine,
  showRepo,
  onOpen
}: {
  pr: GitPullRequest
  org: string
  project: string
  mine: boolean
  showRepo: boolean
  onOpen: (pr: GitPullRequest) => void
}) {
  const [ref, seen] = useSeen<HTMLDivElement>()
  const zone: Zone = prZone(pr.status, pr.isDraft, pr.mergeStatus)
  const verb = pr.status === 'completed' ? 'mesclou' : pr.status === 'abandoned' ? 'abandonou' : 'quer mesclar'
  const reviewers = [...(pr.reviewers ?? [])].sort((a, b) => Number(!!b.isRequired) - Number(!!a.isRequired))
  const tags = (pr.labels ?? []).filter((l) => l.active !== false)
  return (
    <div
      ref={ref}
      role="row"
      tabIndex={0}
      onClick={() => onOpen(pr)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onOpen(pr)
      }}
      className="flex min-h-14 cursor-pointer items-stretch border-b border-grid-line bg-surface hover:bg-row-hover focus-visible:outline-2 focus-visible:outline-focus"
    >
      <div className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2">
        <Avatar identity={pr.createdBy} size={28} />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-2">
            {zone === 'fail' && <StatusIcon zone="fail" title={mergeProblem(pr.mergeStatus)} />}
            <span className="truncate text-sm font-semibold">{pr.title}</span>
            {pr.isDraft && <Badge>Rascunho</Badge>}
            {pr.autoCompleteSetBy && (
              <span title={`Conclusão automática definida por ${pr.autoCompleteSetBy.displayName}`} className="shrink-0 text-accent">
                <AdoIcon name="LightningBolt" size={14} />
              </span>
            )}
            {tags.map((t) => (
              <Badge key={t.id ?? t.name}>{t.name}</Badge>
            ))}
          </div>
          <div className="flex min-w-0 items-center gap-1.5 text-[12px] text-muted">
            <span className="narrow text-muted">!{pr.pullRequestId}</span>
            <span className="truncate">
              {pr.createdBy?.displayName} {verb} <span className="font-mono text-fg">{shortRef(pr.sourceRefName)}</span> em{' '}
              <span className="font-mono text-fg">{shortRef(pr.targetRefName)}</span>
              {showRepo && <> · {pr.repository?.name}</>}
            </span>
          </div>
        </div>
        <div className="flex w-36 shrink-0 items-center -space-x-1 overflow-visible" role="group" aria-label="Revisores">
          {reviewers.slice(0, 5).map((r) => (
            <ReviewerDot key={r.id} r={r} size={22} />
          ))}
          {reviewers.length > 5 && <span className="narrow pl-2 text-[12px] font-semibold text-muted">+{reviewers.length - 5}</span>}
        </div>
        {seen ? (
          <RowExtras org={org} project={project} pr={pr} />
        ) : (
          <>
            <span className="w-14 shrink-0" />
            <span className="w-10 shrink-0" />
          </>
        )}
        <span className="w-28 shrink-0 text-right text-[12px] text-muted">
          <TimeAgo date={pr.closedDate ?? pr.creationDate} />
        </span>
      </div>
    </div>
  )
}
