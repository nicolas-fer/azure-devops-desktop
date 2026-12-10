// Linha do tempo da Visão geral: threads de comentário e eventos do sistema (votos, pushes, políticas,
// revisores) em ordem cronológica, com filtro (Mostrar tudo, Comentários ativos, Resolvidos, Meus
// comentários e Novidades) e caixa de novo comentário.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { AdoIcon, type AdoIconName } from '@/components/AdoIcon'
import { Button, ErrorBox, Loading, Section, Select, TimeAgo } from '@/components/ui'
import { isMe, useMe } from '@/lib/context'
import type { GitPullRequest, PrThread } from '../repoApi'
import { NewThreadForm, ThreadCard } from '../PrThreads'
import { threadStatusKey } from '../prData'

export type TimelineFilter = 'all' | 'active' | 'resolved' | 'mine' | 'news'

const FILTERS: { key: TimelineFilter; label: string }[] = [
  { key: 'all', label: 'Mostrar tudo' },
  { key: 'active', label: 'Comentários ativos' },
  { key: 'resolved', label: 'Resolvidos' },
  { key: 'mine', label: 'Meus comentários' },
  { key: 'news', label: 'Novidades' }
]

const isSystem = (t: PrThread) => t.comments.some((c) => c.commentType === 'system')
const dateOf = (t: PrThread) => t.publishedDate ?? t.comments[0]?.publishedDate ?? ''

export function OverviewTimeline({
  org,
  project,
  pr,
  threads,
  describe
}: {
  org: string
  project: string
  pr: GitPullRequest
  threads: { data?: PrThread[]; isLoading: boolean; isError: boolean; error: unknown; refetch: () => unknown }
  describe: (t: PrThread) => { icon: AdoIconName; text: ReactNode }
}) {
  const me = useMe(org)
  const [filter, setFilter] = useState<TimelineFilter>('all')
  const [newGeneral, setNewGeneral] = useState(false)
  // "Novidades": o que chegou depois da última vez que esta pull request foi aberta aqui
  const seenKey = `devops-desktop:pr-seen:${org}/${project}/${pr.pullRequestId}`
  const seenAt = useRef<number>(0)
  useEffect(() => {
    try {
      seenAt.current = Number(localStorage.getItem(seenKey) ?? 0)
    } catch {
      seenAt.current = 0
    }
    return () => {
      try {
        localStorage.setItem(seenKey, String(Date.now()))
      } catch {
        /* sem armazenamento: só perde o marcador de novidades */
      }
    }
  }, [seenKey])

  const all = threads.data ?? []
  const visible = useMemo(() => {
    const keep = (t: PrThread): boolean => {
      if (filter === 'all') return true
      if (isSystem(t)) return filter === 'news' && new Date(dateOf(t)).getTime() > seenAt.current
      const k = threadStatusKey(t.status)
      if (filter === 'active') return k === 'active' || k === 'pending'
      if (filter === 'resolved') return k !== 'active' && k !== 'pending'
      if (filter === 'mine') return t.comments.some((c) => isMe(me.data, c.author))
      return t.comments.some((c) => new Date(c.lastUpdatedDate ?? c.publishedDate).getTime() > seenAt.current)
    }
    return all.filter(keep).sort((a, b) => dateOf(a).localeCompare(dateOf(b)))
  }, [all, filter, me.data])

  const commentCount = all.filter((t) => !isSystem(t)).length
  return (
    <Section
      title={`Linha do tempo · ${commentCount} ${commentCount === 1 ? 'comentário' : 'comentários'}`}
      actions={
        <div className="flex items-center gap-2">
          <Select aria-label="Filtrar linha do tempo" className="h-7 w-48 text-[12px]" value={filter} onChange={(e) => setFilter(e.target.value as TimelineFilter)}>
            {FILTERS.map((f) => (
              <option key={f.key} value={f.key}>
                {f.label}
              </option>
            ))}
          </Select>
          <Button size="sm" variant="ghost" onClick={() => setNewGeneral((v) => !v)}>
            {newGeneral ? 'Fechar' : 'Novo comentário'}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3 p-3">
        {newGeneral && <NewThreadForm org={org} project={project} pr={pr} onDone={() => setNewGeneral(false)} />}
        {threads.isLoading && <Loading label="Carregando comentários…" />}
        {threads.isError && <ErrorBox error={threads.error} onRetry={() => threads.refetch()} />}
        {threads.data && visible.length === 0 && !newGeneral && <div className="text-muted">{filter === 'all' ? 'Nada na linha do tempo ainda.' : 'Nada neste filtro.'}</div>}
        {visible.map((t) => {
          if (isSystem(t)) {
            const c = t.comments[0]
            if (!c) return null
            const ev = describe(t)
            return (
              <div key={t.id} className="flex items-start gap-2 border-b border-border px-1 py-1.5 last:border-b-0">
                <AdoIcon name={ev.icon} size={16} className="mt-0.5 shrink-0 text-muted" />
                <div className="min-w-0 flex-1">{ev.text}</div>
                <span className="text-[12px] text-muted whitespace-nowrap">
                  <TimeAgo date={c.publishedDate} />
                </span>
              </div>
            )
          }
          return <ThreadCard key={t.id} org={org} project={project} pr={pr} thread={t} />
        })}
      </div>
    </Section>
  )
}
