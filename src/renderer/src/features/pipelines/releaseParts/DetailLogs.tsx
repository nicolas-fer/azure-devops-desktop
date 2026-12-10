// Aba Logs da release: por stage, fases e tasks com duração, visualizador de log e "Baixar todos os logs".
import { useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { Button, Empty, ErrorBox, Loading, Select, StateLabel, StatusIcon, cx, formatDuration } from '@/components/ui'
import { ado, saveBase64 } from '@/lib/api'
import { LogViewer } from '../common'
import { errorText } from '../errors'
import { useLogText } from './hooks'
import { lastStep, stageState, taskEnd, taskLabel, taskStart, taskZone, vsrmPath, type RRelease } from './model'
import type { ReleaseTask } from '../types'

export function DetailLogs({ org, project, rel, envId, onEnv }: { org: string; project: string; rel: RRelease; envId: number | undefined; onEnv: (id: number) => void }) {
  const envs = (rel.environments ?? []).slice().sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
  const env = envs.find((e) => e.id === envId) ?? envs.find((e) => e.status !== 'notStarted') ?? envs[0]
  const [attempt, setAttempt] = useState<number | null>(null)
  const [task, setTask] = useState<ReleaseTask | null>(null)

  useEffect(() => {
    setAttempt(null)
    setTask(null)
  }, [env?.id])

  const steps = (env?.deploySteps ?? []).slice().sort((a, b) => b.attempt - a.attempt)
  const step = steps.find((s) => s.attempt === attempt) ?? (env ? lastStep(env) : undefined)
  const live = !!task && (task.status.toLowerCase() === 'inprogress')
  const log = useLogText(org, task?.logUrl, live)

  const dl = useMutation({
    mutationFn: async () => {
      const b64 = await ado<string>({ org, host: 'vsrm', path: vsrmPath(project, `releases/${rel.id}/logs`), responseType: 'base64' })
      saveBase64(b64, `${rel.name}-logs.zip`, 'application/zip')
    }
  })

  if (!envs.length) return <Empty title="Esta release não tem stages" />

  return (
    <div className="flex min-h-0 flex-1">
      <div className="w-56 shrink-0 overflow-auto border-r border-border bg-surface">
        <div className="text-[12px] font-semibold text-muted border-b border-border px-3 py-2">Stages</div>
        <ul>
          {envs.map((e) => {
            const st = stageState(e)
            return (
              <li key={e.id}>
                <button
                  type="button"
                  onClick={() => onEnv(e.id)}
                  className={cx('flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-fill', e.id === env?.id && 'bg-row-selected font-semibold')}
                >
                  <StatusIcon zone={st.zone} size={14} />
                  <span className="min-w-0 flex-1 truncate">{e.name}</span>
                </button>
              </li>
            )
          })}
        </ul>
        <div className="border-t border-border p-3">
          <Button size="sm" icon={<AdoIcon name="Download" size={14} />} loading={dl.isPending} onClick={() => dl.mutate()}>Baixar todos os logs</Button>
          {dl.isError && <div className="mt-2 text-[12px] text-fail-ink">{errorText(dl.error)}</div>}
        </div>
      </div>

      <div className="w-96 shrink-0 overflow-auto border-r border-border bg-surface">
        <div className="flex items-center gap-2 border-b border-border px-3 py-2">
          <span className="text-[12px] font-semibold text-muted flex-1 truncate">{env?.name}</span>
          {steps.length > 1 && (
            <Select aria-label="Tentativa" value={step?.attempt ?? ''} onChange={(e) => setAttempt(Number(e.target.value))} className="w-28 min-w-0">
              {steps.map((s) => (
                <option key={s.id} value={s.attempt}>Tentativa {s.attempt}</option>
              ))}
            </Select>
          )}
        </div>
        {!step && <div className="px-3 py-4 text-[12px] text-muted">Este stage ainda não foi implantado.</div>}
        {(step?.releaseDeployPhases ?? []).slice().sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0)).map((ph) => (
          <div key={ph.id} className="border-b border-border">
            <div className="flex items-center gap-2 bg-surface-2 px-3 py-1.5">
              <StatusIcon zone={taskZone(ph.status)} size={14} />
              <span className="min-w-0 flex-1 truncate font-semibold">{ph.name}</span>
              <span className="text-[12px] text-muted">{taskLabel(ph.status)}</span>
            </div>
            {(ph.deploymentJobs ?? []).flatMap((j) => j.tasks ?? []).map((t) => (
              <button
                key={t.id}
                type="button"
                disabled={!t.logUrl}
                onClick={() => setTask(t)}
                className={cx('flex w-full items-center gap-2 px-3 py-1.5 pl-6 text-left hover:bg-fill disabled:cursor-default disabled:text-disabled', task?.id === t.id && 'bg-row-selected font-semibold')}
              >
                <StatusIcon zone={taskZone(t.status)} size={14} />
                <span className="min-w-0 flex-1 truncate" title={t.name}>{t.name}</span>
                <span className="narrow shrink-0 text-[12px] text-muted">{formatDuration(taskStart(t), taskEnd(t))}</span>
              </button>
            ))}
          </div>
        ))}
        {step && (step.releaseDeployPhases ?? []).length === 0 && <div className="px-3 py-4 text-[12px] text-muted">Sem fases registradas para esta tentativa.</div>}
      </div>

      <div className="flex min-w-0 flex-1 flex-col p-3">
        {!task && <Empty title="Selecione uma task para ver o log" />}
        {task && (
          <>
            <div className="mb-2 flex items-center gap-3">
              <span className="font-semibold">{task.name}</span>
              <StateLabel zone={taskZone(task.status)} icon={<StatusIcon zone={taskZone(task.status)} />}>{taskLabel(task.status)}</StateLabel>
              {task.agentName && <span className="text-[12px] text-muted">Agente: {task.agentName}</span>}
            </div>
            {log.isLoading && <Loading label="Carregando log…" />}
            {log.isError && <ErrorBox className="mx-0" error={log.error} onRetry={() => log.refetch()} />}
            {log.data !== undefined && (
              <div className="min-h-0 flex-1">
                <LogViewer text={log.data} running={live} />
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
