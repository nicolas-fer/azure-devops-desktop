// Aba Analytics da página do pipeline: três cartões como no portal, cada um abre o relatório com tendência e principais falhas.
import { useMemo, useState } from 'react'
import { Button, Empty, ErrorBox, ExternalButton, Loading, Modal, cx } from '@/components/ui'
import { seg, webUrl } from '@/lib/api'
import { formatMs, median, runDurationMs, zoneBgFor } from '../../lib'
import type { Build } from '../../types'
import { useRunsWindowDays, useTaskFailures, useTestDaily, type TestDay } from './hooks'

type Kind = 'pipeline' | 'tests' | 'duration'

const DAY = 864e5
const isDone = (b: Build) => b.status === 'completed' && (b.result === 'succeeded' || b.result === 'failed' || b.result === 'partiallySucceeded')
const rate = (ok: number, total: number) => (total ? Math.round((ok / total) * 100) : null)
const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export function AnalyticsCards({ org, project, definitionId }: { org: string; project: string; definitionId: number }) {
  const [open, setOpen] = useState<Kind | null>(null)
  const win = useRunsWindowDays(org, project, definitionId, 14)
  const tests = useTestDaily(org, project, definitionId, 14)
  const runs = win.data ?? []
  const done = runs.filter(isDone)
  const passRate = rate(done.filter((b) => b.result === 'succeeded').length, done.length)
  const testRows = tests.data ?? []
  const testPass = rate(
    testRows.reduce((s, r) => s + (r.PassedTests ?? 0), 0),
    testRows.reduce((s, r) => s + (r.TotalTests ?? 0), 0)
  )
  const dur = median(runs.filter((b) => b.status === 'completed').map(runDurationMs).filter((x): x is number => x !== null))

  const cards: { kind: Kind; title: string; value: string; hint: string }[] = [
    {
      kind: 'pipeline',
      title: 'Taxa de aprovação do pipeline',
      value: passRate === null ? '—' : `${passRate}%`,
      hint: `${done.length} execuções concluídas em 14 dias`
    },
    {
      kind: 'tests',
      title: 'Taxa de aprovação dos testes',
      value: tests.isError || testPass === null ? '—' : `${testPass}%`,
      hint: tests.isError ? 'Analytics indisponível' : 'Testes executados em 14 dias'
    },
    { kind: 'duration', title: 'Duração', value: formatMs(dur), hint: 'Mediana das execuções concluídas em 14 dias' }
  ]
  const current = cards.find((c) => c.kind === open)

  if (win.isLoading) return <Loading label="Carregando analytics…" />
  if (win.isError) return <ErrorBox error={win.error} onRetry={() => win.refetch()} />

  return (
    <>
      <div className="grid gap-4 p-6 md:grid-cols-3">
        {cards.map((c) => (
          <button
            key={c.kind}
            type="button"
            onClick={() => setOpen(c.kind)}
            className="flex flex-col gap-2 rounded-md bg-surface shadow-sm p-4 text-left hover:bg-fill"
          >
            <span className="text-base font-semibold">{c.title}</span>
            <span className="narrow text-[28px] leading-none font-semibold">{c.value}</span>
            <span className="text-[12px] text-muted">{c.hint}</span>
          </button>
        ))}
      </div>
      {current && (
        <AnalyticsReport
          title={current.title}
          kind={current.kind}
          org={org}
          project={project}
          definitionId={definitionId}
          runs={runs}
          testRows={testRows}
          testsError={tests.isError}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  )
}

function AnalyticsReport({
  title,
  kind,
  org,
  project,
  definitionId,
  runs,
  testRows,
  testsError,
  onClose
}: {
  title: string
  kind: Kind
  org: string
  project: string
  definitionId: number
  runs: Build[]
  testRows: TestDay[]
  testsError: boolean
  onClose: () => void
}) {
  const failures = useTaskFailures(org, project, definitionId, 14)
  const unavailable = failures.isError || (kind === 'tests' && testsError)

  const trend = useMemo(() => {
    const out: { key: string; label: string; value: number | null; text: string }[] = []
    const now = new Date()
    now.setHours(0, 0, 0, 0)
    const testByDay = new Map<number, TestDay>(testRows.map((r) => [r.DateSK, r]))
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now.getTime() - i * DAY)
      const key = dayKey(d)
      const label = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`
      const dayRuns = runs.filter((b) => b.queueTime && dayKey(new Date(b.queueTime)) === key)
      if (kind === 'tests') {
        const t = testByDay.get(Number(key.replace(/-/g, '')))
        const r = rate(t?.PassedTests ?? 0, t?.TotalTests ?? 0)
        out.push({ key, label, value: r, text: r === null ? '—' : `${r}%` })
      } else if (kind === 'pipeline') {
        const dn = dayRuns.filter(isDone)
        const r = rate(dn.filter((b) => b.result === 'succeeded').length, dn.length)
        out.push({ key, label, value: r, text: r === null ? '—' : `${r}%` })
      } else {
        const m = median(dayRuns.filter((b) => b.status === 'completed').map(runDurationMs).filter((x): x is number => x !== null))
        out.push({ key, label, value: m, text: formatMs(m) })
      }
    }
    return out
  }, [runs, testRows, kind])

  const maxValue = Math.max(1, ...trend.map((d) => d.value ?? 0))
  const zoneFor = (r: number): 'done' | 'progress' | 'fail' => (r >= 80 ? 'done' : r >= 50 ? 'progress' : 'fail')

  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      width={760}
      footer={<Button onClick={onClose}>Fechar</Button>}
    >
      <div className="grid gap-6 text-sm">
        <section>
          <div className="mb-2 flex items-baseline gap-3">
            <span className="text-base font-semibold">Tendência por dia</span>
            <span className="text-[12px] text-muted">últimos 14 dias</span>
          </div>
          <div className="flex h-36 items-end gap-2 border-b border-border pb-1">
            {trend.map((d) => (
              <div key={d.key} className="flex h-full min-w-0 flex-1 flex-col justify-end gap-1">
                <span className="narrow text-center text-[12px] font-semibold">{d.text}</span>
                {d.value === null ? (
                  <span className="h-px w-full bg-rule" />
                ) : (
                  <span
                    className={cx('w-full rounded-t-[3px]', zoneBgFor(kind === 'duration' ? 'new' : zoneFor(d.value)))}
                    style={{ height: `${Math.max(4, kind === 'duration' ? (d.value / maxValue) * 100 : d.value)}%` }}
                  />
                )}
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            {trend.map((d) => (
              <span key={d.key} className="narrow flex-1 text-center text-[12px] text-muted">
                {d.label}
              </span>
            ))}
          </div>
        </section>

        {kind !== 'duration' && (
          <section>
            <div className="mb-2 flex items-baseline gap-3">
              <span className="text-base font-semibold">Principais falhas</span>
              <span className="text-[12px] text-muted">tarefas que mais falham · 14 dias</span>
            </div>
            {failures.isLoading && <Loading label="Carregando falhas…" />}
            {unavailable && (
              <div className="grid gap-2 rounded-sm bg-surface-2 p-3 text-muted">
                <span>
                  O Analytics não está disponível para este projeto (extensão não instalada ou sem permissão). Os dados
                  acima usam as execuções recentes quando possível.
                </span>
                <span>
                  <ExternalButton
                    url={webUrl(org, `${seg(project)}/_build/analytics?definitionId=${definitionId}`)}
                    label="Abrir no portal"
                  />
                </span>
              </div>
            )}
            {!unavailable && failures.data && failures.data.length === 0 && <Empty title="Nenhuma falha nos últimos 14 dias" />}
            {!unavailable && failures.data && failures.data.length > 0 && (
              <ul className="grid">
                {failures.data.map((f) => (
                  <li key={f.task} className="flex items-center justify-between gap-3 border-b border-border py-2">
                    <span className="truncate">{f.task}</span>
                    <span className="narrow shrink-0 font-medium">{f.count}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </Modal>
  )
}
