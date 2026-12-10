// Resumo: disparo, repositório, commit, relacionados, testes e cobertura, aprovações, stages, jobs e erros/avisos.
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Button, Code, ErrorBox, Loading, Person, Section, StateLabel, StatusIcon, TimeAgo, formatDate, formatDuration } from '@/components/ui'
import { seg } from '@/lib/api'
import { isMe, useMe } from '@/lib/context'
import { commitMessage, formatMs, isRunning, recordStateLabel, recordZone, runDurationMs, runStateLabel, runZone, sha7, shortRef } from '../lib'
import { useBuildArtifacts, useBuildChanges, useBuildWorkItems } from '../queries'
import type { Build, PipelineApproval, TimelineRecord } from '../types'
import { useStageAction } from './actions'
import { WaitingStrip } from './Approvals'
import { coverageHeadline, useCoverage } from './CoverageTab'
import type { LogsTarget } from './LogsView'
import type { PanelKind } from './Related'
import { useTestTotals } from './TestsTab'
import { reasonLabel, recordDuration, type MainTab, type Notice, type RunTree } from './util'
import { AdoIcon } from '@/components/AdoIcon'

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-md bg-surface shadow-sm">
      <h3 className="border-b border-border px-3 py-1.5 text-[12px] font-semibold text-muted">{title}</h3>
      <div className="flex flex-col gap-1.5 p-3 text-sm">{children}</div>
    </section>
  )
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-24 shrink-0 text-muted">{label}</span>
      <span className="flex min-w-0 flex-1 items-center gap-2">{children}</span>
    </div>
  )
}

const linkCls = 'text-link underline-offset-2 hover:underline text-left'

function StageCard({
  stage,
  tree,
  onRun,
  pending,
  onOpenLogs
}: {
  stage: TimelineRecord
  tree: RunTree
  onRun: (action: 'rerun' | 'retryFailed' | 'cancel') => void
  pending: boolean
  onOpenLogs: (t: LogsTarget) => void
}) {
  const jobs = tree.jobsOf(stage)
  const done = jobs.filter((j) => j.state === 'completed').length
  const failed = jobs.filter((j) => j.result === 'failed').length
  const active = stage.state === 'inProgress'
  const finished = stage.state === 'completed'
  return (
    <div className="flex w-64 shrink-0 flex-col gap-2 rounded-md bg-surface shadow-sm p-3">
      <div className="flex items-center gap-2">
        <StatusIcon zone={recordZone(stage)} />
        <span className="min-w-0 flex-1 truncate font-semibold" title={stage.name}>
          {stage.name}
        </span>
      </div>
      <div className="flex items-center gap-2 text-[12px] text-muted">
        <StateLabel zone={recordZone(stage)}>{recordStateLabel(stage)}</StateLabel>
        <span className="narrow">{recordDuration(stage)}</span>
      </div>
      <div className="text-[12px] text-muted">
        {jobs.length === 0 ? 'Sem jobs' : `${done} de ${jobs.length} job(s) concluído(s)${failed ? ` · ${failed} com falha` : ''}`}
      </div>
      {jobs.length > 0 && (
        <button type="button" className={`${linkCls} text-[12px]`} onClick={() => onOpenLogs({ jobId: (jobs.find((j) => j.result === 'failed') ?? jobs[0]!).id })}>
          Ver logs
        </button>
      )}
      <div className="mt-auto flex flex-wrap gap-1">
        <Button size="sm" variant="ghost" icon={<AdoIcon name="Refresh" size={14} />} disabled={!finished || pending} onClick={() => onRun('rerun')} title={finished ? undefined : 'Disponível quando o stage terminar'}>
          Reexecutar stage
        </Button>
        <Button size="sm" variant="ghost" icon={<AdoIcon name="Refresh" size={14} />} disabled={!finished || failed === 0 || pending} onClick={() => onRun('retryFailed')} title={failed === 0 ? 'Nenhum job falhou' : undefined}>
          Reexecutar jobs com falha
        </Button>
        <Button size="sm" variant="ghost" icon={<AdoIcon name="Blocked" size={14} />} disabled={!active || pending} onClick={() => onRun('cancel')}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}

export function SummaryTab({
  org,
  project,
  build,
  records,
  tree,
  timelineLoading,
  timelineError,
  approvals,
  onOpenLogs,
  onPanel,
  onTab,
  onNote,
  onChanged
}: {
  org: string
  project: string
  build: Build
  records: TimelineRecord[]
  tree: RunTree
  timelineLoading: boolean
  timelineError?: unknown
  approvals: PipelineApproval[]
  onOpenLogs: (t: LogsTarget) => void
  onPanel: (k: PanelKind) => void
  onTab: (t: MainTab) => void
  onNote: (n: Notice) => void
  onChanged: () => void
}) {
  const me = useMe(org)
  const running = isRunning(build)
  const wi = useBuildWorkItems(org, project, build.id)
  const ch = useBuildChanges(org, project, build.id)
  const arts = useBuildArtifacts(org, project, build.id)
  const tests = useTestTotals(org, project, build.id)
  const cov = useCoverage(org, project, build.id)
  const head = coverageHeadline(cov.data)
  const stageAction = useStageAction(org, project, build.id, (m) => {
    onNote({ kind: 'ok', text: m })
    onChanged()
  })

  const repoName = build.repository?.name
  const sha = build.sourceVersion
  const msg = commitMessage(build)

  const issues = useMemo(() => {
    const out: { key: string; type: string; message: string; where: string; target: LogsTarget | null }[] = []
    for (const r of records) {
      if ((r.type !== 'Task' && r.type !== 'Job') || !r.issues?.length) continue
      const jobId = r.type === 'Job' ? r.id : (r.parentId ?? '')
      r.issues.forEach((is, i) =>
        out.push({
          key: `${r.id}-${i}`,
          type: is.type,
          message: is.message,
          where: r.name,
          target: r.log && jobId ? { jobId, taskId: r.id, focus: is.message } : null
        })
      )
    }
    return out.sort((a, b) => Number(b.type === 'error') - Number(a.type === 'error')).slice(0, 300)
  }, [records])

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(300px,1fr))]">
        <Card title="Detalhes da execução">
          <Line label="Estado">
            <StateLabel zone={runZone(build)}>{runStateLabel(build)}</StateLabel>
          </Line>
          <Line label="Disparado por">
            <Person identity={build.requestedFor ?? build.requestedBy ?? null} size={18} />
            {isMe(me.data, build.requestedFor) && <span className="text-[12px] font-semibold whitespace-nowrap text-link">(você)</span>}
            {build.reason && <Badge>{reasonLabel(build.reason)}</Badge>}
          </Line>
          <Line label="Repositório">
            {repoName ? (
              <Link className={`${linkCls} min-w-0 truncate`} to={`/${org}/${seg(project)}/repos/files/${seg(repoName)}`}>
                {repoName}
              </Link>
            ) : (
              '—'
            )}
          </Line>
          <Line label="Branch">
            {build.sourceBranch ? (
              <Code className="min-w-0 truncate">
                <AdoIcon name="OpenSource" size={12} className="mr-1 inline" />
                {shortRef(build.sourceBranch)}
              </Code>
            ) : (
              '—'
            )}
          </Line>
          <Line label="Commit">
            {sha ? (
              <>
                <Link className={`${linkCls} mono whitespace-nowrap`} title={`Commit ${sha}`} to={repoName ? `/${org}/${seg(project)}/repos/commits/${seg(repoName)}?c=${sha}` : `/${org}/${seg(project)}/repos/commits`}>
                  {sha7(sha)}
                </Link>
                {msg && <span className="min-w-0 truncate text-muted" title={msg}>{msg}</span>}
              </>
            ) : (
              '—'
            )}
          </Line>
          <Line label="Início">
            {build.startTime || build.queueTime ? (
              <>
                <span className="whitespace-nowrap">{formatDate(build.startTime ?? build.queueTime)}</span>
                <span className="whitespace-nowrap text-muted">
                  (<TimeAgo date={build.startTime ?? build.queueTime} />)
                </span>
              </>
            ) : (
              '—'
            )}
          </Line>
          <Line label="Duração">
            <span className="narrow whitespace-nowrap">{running ? formatDuration(build.startTime ?? build.queueTime, null) : formatMs(runDurationMs(build))}</span>
          </Line>
        </Card>
        <Card title="Relacionados">
          <button type="button" className={linkCls} onClick={() => onPanel('workitems')}>
            {wi.isLoading ? 'Work items…' : `${wi.data?.length ?? 0} work item(s)`}
          </button>
          <button type="button" className={linkCls} onClick={() => onPanel('commits')}>
            {ch.isLoading ? 'Commits…' : `${ch.data?.length ?? 0} commit(s)`}
          </button>
          <button type="button" className={linkCls} onClick={() => onPanel('artifacts')}>
            {arts.isLoading ? 'Artefatos…' : `${arts.data?.length ?? 0} artefato(s) publicado(s)`}
          </button>
        </Card>
        <Card title="Testes e cobertura">
          <button type="button" className={linkCls} onClick={() => onTab('tests')}>
            {tests.loading ? 'Testes…' : tests.runs.length === 0 ? 'Nenhum teste publicado' : `${tests.passed} de ${tests.total} teste(s) aprovado(s)`}
          </button>
          <button type="button" className={linkCls} onClick={() => onTab('coverage')}>
            {cov.isLoading ? 'Cobertura…' : head ? `${head.percent}% de cobertura (${head.label})` : 'Sem cobertura de código'}
          </button>
        </Card>
      </div>

      <WaitingStrip tree={tree} approvals={approvals} onDone={() => { onNote({ kind: 'ok', text: 'Decisão registrada.' }); onChanged() }} />

      <Section title="Stages">
        {timelineLoading && <Loading label="Carregando stages…" />}
        {!!timelineError && <ErrorBox error={timelineError} />}
        {!timelineLoading && tree.stages.length === 0 && <div className="px-3 py-4 text-muted">Esta execução não tem stages na timeline.</div>}
        {tree.stages.length > 0 && (
          <div className="flex gap-3 overflow-x-auto p-3">
            {tree.stages.map((s) => (
              <StageCard key={s.id} stage={s} tree={tree} pending={stageAction.isPending} onOpenLogs={onOpenLogs} onRun={(action) => stageAction.mutate({ stage: s, action })} />
            ))}
          </div>
        )}
        {stageAction.isError && <ErrorBox error={stageAction.error} />}
      </Section>

      <Section title={`Jobs (${tree.jobs.length})`}>
        {tree.jobs.length === 0 ? (
          <div className="px-3 py-4 text-muted">Nenhum job ainda.</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-[12px] text-muted">
                <th className="colhead px-3 py-1">Nome</th>
                <th className="colhead px-3 py-1">Estado</th>
                <th className="colhead px-3 py-1">Duração</th>
                <th className="colhead px-3 py-1">Agente</th>
              </tr>
            </thead>
            <tbody>
              {tree.jobs.map((j) => (
                <tr key={j.id} className="cursor-pointer border-t border-grid-line hover:bg-row-hover" onClick={() => onOpenLogs({ jobId: j.id })}>
                  <td className="px-3 py-1.5">
                    <span className="flex items-center gap-2">
                      <StatusIcon zone={recordZone(j)} />
                      <span className="truncate">{j.name}</span>
                      {tree.stageOfJob(j) && tree.stages.length > 1 && <span className="text-[12px] text-muted">{tree.stageOfJob(j)!.name}</span>}
                    </span>
                  </td>
                  <td className="px-3 py-1.5">
                    <StateLabel zone={recordZone(j)}>{recordStateLabel(j)}</StateLabel>
                  </td>
                  <td className="narrow px-3 py-1.5">{recordDuration(j)}</td>
                  <td className="px-3 py-1.5 text-muted">{j.workerName ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      <Section title={`Erros e avisos (${issues.length})`}>
        {issues.length === 0 ? (
          <div className="px-3 py-4 text-muted">Nenhum erro ou aviso.</div>
        ) : (
          <ul className="divide-y divide-border">
            {issues.map((is) => (
              <li key={is.key} className="flex items-start gap-3 px-3 py-2 text-sm">
                {is.type === 'error' ? <AdoIcon name="StatusCircleErrorX" size={16} className="mt-0.5 shrink-0 text-fail-ink" /> : <AdoIcon name="Warning" size={16} className="mt-0.5 shrink-0 text-progress-ink" />}
                <div className="min-w-0 flex-1">
                  <div className="break-words">{is.message}</div>
                  <div className="text-[12px] text-muted">{is.where}</div>
                </div>
                {is.target && (
                  <button type="button" className={`${linkCls} shrink-0 text-[12px]`} onClick={() => onOpenLogs(is.target!)}>
                    Ver no log
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  )
}
