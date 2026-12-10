// Relacionados: work items, commits e artefatos abrem em painéis a partir dos links do Resumo.
import { Link } from 'react-router-dom'
import { Empty, ErrorBox, Loading, SidePanel } from '@/components/ui'
import { openExternal, seg, webUrl } from '@/lib/api'
import { useBuildArtifacts, useBuildChanges, useBuildWorkItems, useWorkItemTitles } from '../queries'
import type { Build } from '../types'
import { sha7 } from '../lib'
import { ArtifactTree } from './ArtifactTree'
import type { Notice } from './util'
import { AdoIcon } from '@/components/AdoIcon'

export type PanelKind = 'workitems' | 'commits' | 'artifacts'

const TITLES: Record<PanelKind, string> = { workitems: 'Work items relacionados', commits: 'Commits desta execução', artifacts: 'Artefatos publicados' }

function WorkItems({ org, project, buildId }: { org: string; project: string; buildId: number }) {
  const wi = useBuildWorkItems(org, project, buildId)
  const ids = (wi.data ?? []).map((w) => Number(w.id)).filter(Boolean)
  const titles = useWorkItemTitles(org, project, ids)
  if (wi.isLoading) return <Loading label="Carregando work items…" />
  if (wi.isError) return <ErrorBox error={wi.error} onRetry={() => wi.refetch()} />
  if (ids.length === 0) return <Empty title="Nenhum work item associado" />
  const byId = new Map((titles.data ?? []).map((t) => [t.id, t.fields]))
  return (
    <ul className="divide-y divide-border">
      {ids.map((id) => {
        const f = byId.get(id)
        return (
          <li key={id} className="flex items-center gap-3 px-4 py-2 text-sm">
            <span className="mono text-muted">#{id}</span>
            <span className="min-w-0 flex-1 truncate">{f?.['System.Title'] ?? '—'}</span>
            {f?.['System.WorkItemType'] && <span className="text-[12px] text-muted">{f['System.WorkItemType']}</span>}
            {f?.['System.State'] && <span className="text-[12px]">{f['System.State']}</span>}
            <button type="button" aria-label={`Abrir work item ${id} no navegador`} className="text-muted hover:text-fg" onClick={() => openExternal(webUrl(org, `${seg(project)}/_workitems/edit/${id}`))}>
              <AdoIcon name="NavigateExternalInline" size={14} />
            </button>
          </li>
        )
      })}
    </ul>
  )
}

function Commits({ org, project, buildId, build }: { org: string; project: string; buildId: number; build: Build }) {
  const ch = useBuildChanges(org, project, buildId)
  const repo = build.repository?.name
  if (ch.isLoading) return <Loading label="Carregando commits…" />
  if (ch.isError) return <ErrorBox error={ch.error} onRetry={() => ch.refetch()} />
  if (!ch.data?.length) return <Empty title="Nenhum commit associado" />
  return (
    <ul className="divide-y divide-border">
      {ch.data.map((c) => (
        <li key={c.id} className="flex items-center gap-3 px-4 py-2 text-sm">
          <Link className="mono text-link hover:underline" to={repo ? `/${org}/${seg(project)}/repos/commits/${seg(repo)}?c=${c.id}` : `/${org}/${seg(project)}/repos/commits`}>
            {sha7(c.id)}
          </Link>
          <span className="min-w-0 flex-1 truncate" title={c.message}>{c.message.split('\n')[0]}</span>
          <span className="text-[12px] text-muted">{c.author?.displayName}</span>
        </li>
      ))}
    </ul>
  )
}

export function RelatedPanel({
  kind,
  onClose,
  org,
  project,
  build,
  onNote
}: {
  kind: PanelKind | null
  onClose: () => void
  org: string
  project: string
  build: Build
  onNote: (n: Notice) => void
}) {
  const arts = useBuildArtifacts(org, project, build.id)
  return (
    <SidePanel open={!!kind} onClose={onClose} title={kind ? TITLES[kind] : ''}>
      {kind === 'workitems' && <WorkItems org={org} project={project} buildId={build.id} />}
      {kind === 'commits' && <Commits org={org} project={project} buildId={build.id} build={build} />}
      {kind === 'artifacts' && (
        <div>
          {arts.isLoading && <Loading label="Carregando artefatos…" />}
          {arts.isError && <ErrorBox error={arts.error} onRetry={() => arts.refetch()} />}
          {arts.data && arts.data.length === 0 && <Empty title="Sem artefatos publicados" />}
          {arts.data?.map((a) => (
            <ArtifactTree key={a.id} org={org} project={project} buildId={build.id} artifact={a} onNote={onNote} />
          ))}
        </div>
      )}
    </SidePanel>
  )
}
