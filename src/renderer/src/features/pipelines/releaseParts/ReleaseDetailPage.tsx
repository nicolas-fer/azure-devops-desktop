// Detalhe da release com as abas do portal: Pipeline, Variáveis, Histórico, Logs, Deployments, Commits e Work items.
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { Button, Empty, ErrorBox, Loading, PageHeader, StateLabel, StatusIcon, Tabs, TimeAgo, formatDate, type Zone } from '@/components/ui'
import { openExternal } from '@/lib/api'
import { useScope } from '@/lib/context'
import { pipelinesBase } from '../lib'
import { DetailLogs } from './DetailLogs'
import { DetailCommits, DetailDeployments, DetailHistory, DetailVariables, DetailWorkItems } from './DetailOther'
import { DetailPipeline } from './DetailPipeline'
import { useReleaseFull } from './hooks'
import { portalRelease, stageState, type REnv, type RRelease } from './model'

type TabKey = 'pipeline' | 'variables' | 'history' | 'logs' | 'deployments' | 'commits' | 'workitems'

const TABS: { key: TabKey; label: string }[] = [
  { key: 'pipeline', label: 'Pipeline' },
  { key: 'variables', label: 'Variáveis' },
  { key: 'history', label: 'Histórico' },
  { key: 'logs', label: 'Logs' },
  { key: 'deployments', label: 'Deployments' },
  { key: 'commits', label: 'Commits' },
  { key: 'workitems', label: 'Work items' }
]

const isTab = (v: string | null): v is TabKey => !!v && TABS.some((t) => t.key === v)

/** Zona e rótulo gerais da release: o pior estado entre os stages. */
function overall(r: RRelease): { zone: Zone; label: string } {
  if (r.status === 'abandoned') return { zone: 'idle', label: 'Abandonada' }
  const sts = (r.environments ?? []).map((e: REnv) => stageState(e))
  const has = (z: Zone) => sts.some((s) => s.zone === z)
  if (has('fail')) return { zone: 'fail', label: 'Com falha' }
  if (has('review')) return { zone: 'review', label: 'Aguardando aprovação' }
  if (has('progress')) return { zone: 'progress', label: 'Em andamento' }
  if (sts.length && sts.every((s) => s.zone === 'done')) return { zone: 'done', label: 'Concluída' }
  return { zone: 'new', label: 'Não iniciada' }
}

export function ReleaseDetailPage() {
  const { releaseId } = useParams()
  const id = Number(releaseId)
  const { org, project } = useScope()
  const base = pipelinesBase(org, project)
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [sp, setSp] = useSearchParams()
  const rel = useReleaseFull(org, project, id)
  const rawTab = sp.get('tab')
  const tab: TabKey = isTab(rawTab) ? rawTab : 'pipeline'
  const envParam = Number(sp.get('env')) || undefined

  const go = (t: TabKey, env?: number) => {
    const n = new URLSearchParams(sp)
    n.set('tab', t)
    if (env) n.set('env', String(env))
    setSp(n, { replace: true })
  }
  const refresh = () => qc.invalidateQueries({ queryKey: [org, project, 'releases'] })

  if (rel.isLoading) return <Loading label="Carregando release…" />
  if (rel.isError) return <ErrorBox error={rel.error} onRetry={() => rel.refetch()} />
  if (!rel.data) return <Empty title="Release não encontrada" />
  const r = rel.data
  const o = overall(r)

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title={r.name}
        breadcrumb={
          <>
            <Link className="hover:text-fg" to={`${base}/releases${r.releaseDefinition ? `/${r.releaseDefinition.id}` : ''}`}>Releases</Link>
            {r.releaseDefinition && (
              <button type="button" className="hover:text-fg" onClick={() => navigate(`${base}/releases/${r.releaseDefinition!.id}`)}>/ {r.releaseDefinition.name}</button>
            )}
          </>
        }
        actions={
          <>
            <StateLabel zone={o.zone} icon={<StatusIcon zone={o.zone} />}>{o.label}</StateLabel>
            <Button variant="ghost" icon={<AdoIcon name="NavigateExternalInline" size={14} />} onClick={() => openExternal(portalRelease(org, project, id))}>
              Abrir no navegador
            </Button>
          </>
        }
      >
        <div className="mb-1 text-sm text-muted">
          Criada <TimeAgo date={r.createdOn} /> · {formatDate(r.createdOn, 'dd/MM/yyyy HH:mm')}
          {r.createdBy && <> · por {r.createdBy.displayName}</>}
          {r.description && <> · {r.description}</>}
        </div>
        <Tabs tabs={TABS} value={tab} onChange={(t) => go(t)} />
      </PageHeader>

      <div className="flex min-h-0 flex-1 flex-col overflow-auto">
        {tab === 'pipeline' && <DetailPipeline org={org} project={project} rel={r} onChanged={refresh} openLogs={(e) => go('logs', e)} />}
        {tab === 'variables' && <DetailVariables rel={r} />}
        {tab === 'history' && <DetailHistory rel={r} />}
        {tab === 'logs' && <DetailLogs org={org} project={project} rel={r} envId={envParam} onEnv={(e) => go('logs', e)} />}
        {tab === 'deployments' && <DetailDeployments rel={r} onOpenLogs={(e) => go('logs', e)} />}
        {tab === 'commits' && <DetailCommits org={org} project={project} rel={r} />}
        {tab === 'workitems' && <DetailWorkItems org={org} project={project} rel={r} />}
      </div>
    </div>
  )
}
