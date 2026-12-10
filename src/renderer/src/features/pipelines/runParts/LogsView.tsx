// Logs de um job: steps à esquerda (estado e duração) e o log do step à direita.
import { useMemo, useState } from 'react'
import { Button, Empty, ErrorBox, Loading, Select, StatusIcon, cx } from '@/components/ui'
import { openExternal } from '@/lib/api'
import { buildWebUrl, recordStateLabel, recordZone } from '../lib'
import { useBuildLog } from '../queries'
import type { TimelineRecord } from '../types'
import { LogPane } from './LogPane'
import { recordDuration, type RunTree } from './util'
import { AdoIcon } from '@/components/AdoIcon'

export interface LogsTarget {
  jobId: string
  taskId?: string
  focus?: string
}

export function LogsView({
  org,
  project,
  buildId,
  buildNumber,
  running,
  tree,
  target,
  onTarget,
  onBack
}: {
  org: string
  project: string
  buildId: number
  buildNumber: string
  running: boolean
  tree: RunTree
  target: LogsTarget
  onTarget: (t: LogsTarget) => void
  onBack: () => void
}) {
  const job = tree.jobs.find((j) => j.id === target.jobId) ?? tree.jobs[0]
  const steps = useMemo<TimelineRecord[]>(() => {
    if (!job) return []
    const tasks = tree.tasksOf(job)
    return job.log ? [job, ...tasks] : tasks
  }, [job, tree])
  const [autoPick] = useState(true)

  const defaultStep =
    steps.find((s) => s.type === 'Task' && s.result === 'failed') ??
    steps.find((s) => s.state === 'inProgress' && s.type === 'Task') ??
    (job?.log ? job : undefined) ??
    [...steps].reverse().find((s) => s.log)
  const selected = (target.taskId ? steps.find((s) => s.id === target.taskId) : undefined) ?? (autoPick ? defaultStep : undefined) ?? null
  const selectedRunning = !!selected && selected.state === 'inProgress'
  const log = useBuildLog(org, project, buildId, selected?.log?.id, running && selectedRunning)

  if (!job) {
    return (
      <div className="p-6">
        <Button size="sm" icon={<AdoIcon name="Back" size={14} />} onClick={onBack}>
          Voltar ao resumo
        </Button>
        <Empty title="Job não encontrado na timeline" />
      </div>
    )
  }

  const portal = `${buildWebUrl(org, project, buildId)}&view=logs&j=${job.id}`

  return (
    <div className="flex min-h-0 flex-1">
      <aside className="flex w-80 shrink-0 flex-col border-r border-border bg-surface">
        <div className="flex flex-col gap-2 border-b border-border p-3">
          <Button size="sm" variant="ghost" icon={<AdoIcon name="Back" size={14} />} onClick={onBack} className="self-start">
            Voltar ao resumo
          </Button>
          <Select aria-label="Job" value={job.id} onChange={(e) => onTarget({ jobId: e.target.value })}>
            {tree.stages.length > 0
              ? tree.stages.map((s) => (
                  <optgroup key={s.id} label={s.name}>
                    {tree.jobsOf(s).map((j) => (
                      <option key={j.id} value={j.id}>
                        {j.name}
                      </option>
                    ))}
                  </optgroup>
                ))
              : tree.jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.name}
                  </option>
                ))}
          </Select>
          <div className="flex items-center gap-2 text-[12px] text-muted">
            <StatusIcon zone={recordZone(job)} />
            <span>{recordStateLabel(job)}</span>
            <span className="narrow">{recordDuration(job)}</span>
          </div>
        </div>
        <ul className="min-h-0 flex-1 overflow-auto py-1">
          {steps.map((s) => {
            const active = selected?.id === s.id
            return (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => onTarget({ jobId: job.id, taskId: s.id })}
                  className={cx('flex w-full items-center gap-2 h-8 px-3 text-left text-sm hover:bg-row-hover', active && 'bg-row-selected font-semibold')}
                >
                  <StatusIcon zone={recordZone(s)} />
                  <span className="min-w-0 flex-1 truncate" title={s.name}>
                    {s.type === 'Job' ? 'Log completo do job' : s.name}
                  </span>
                  {!!s.errorCount && <span className="text-[12px] text-fail-ink">{s.errorCount} erro(s)</span>}
                  {!s.errorCount && !!s.warningCount && <span className="text-[12px] text-progress-ink">{s.warningCount} aviso(s)</span>}
                  <span className="narrow text-[12px] text-muted">{recordDuration(s)}</span>
                </button>
              </li>
            )
          })}
          {steps.length === 0 && <li className="px-3 py-3 text-muted">Este job ainda não tem steps.</li>}
        </ul>
        <div className="border-t border-border p-2">
          <Button size="sm" variant="ghost" icon={<AdoIcon name="NavigateExternalInline" size={14} />} onClick={() => openExternal(portal)}>
            Abrir logs no portal
          </Button>
        </div>
      </aside>
      <section className="flex min-w-0 flex-1 flex-col gap-2 p-4">
        {!selected ? (
          <Empty title="Selecione um step para ver o log" />
        ) : !selected.log ? (
          <Empty title="Este step não gerou log" />
        ) : log.isLoading ? (
          <Loading label="Carregando log…" />
        ) : log.isError ? (
          <ErrorBox error={log.error} onRetry={() => log.refetch()} />
        ) : (
          <div className="min-h-[360px] flex-1">
            <LogPane
              key={selected.id}
              text={log.data}
              running={running && selectedRunning}
              title={selected.type === 'Job' ? job.name : selected.name}
              fileName={`build-${buildNumber}-${(selected.name || 'log').replace(/[^\w.-]+/g, '_')}.log`}
              lineUrl={(n) => `${portal}&t=${selected.id}&l=${n}`}
              focusText={target.taskId === selected.id ? target.focus : undefined}
            />
          </div>
        )}
      </section>
    </div>
  )
}
