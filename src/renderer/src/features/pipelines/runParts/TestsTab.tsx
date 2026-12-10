// Testes: resumo, filtro por resultado, lista agrupada por test run e detalhe do teste (mensagem, stack trace, anexos).
import { useMemo, useState } from 'react'
import { useMutation, useQueries, useQuery } from '@tanstack/react-query'
import { ChevronDown, ChevronRight, Download } from 'lucide-react'
import { Button, Empty, ErrorBox, Loading, Section, SidePanel, StateLabel, cx } from '@/components/ui'
import { ado, adoList, saveBase64, seg } from '@/lib/api'
import type { Zone } from '@/lib/zones'
import { errorText } from '../errors'
import { formatMs } from '../lib'
import { useBuildTests } from '../queries'
import type { TestRun } from '../types'
import { formatBytes, pct, type Notice } from './util'

interface RunStat {
  state?: string
  outcome?: string
  count: number
}

interface TestResult {
  id: number
  testCaseTitle?: string
  automatedTestName?: string
  outcome?: string
  durationInMs?: number
  errorMessage?: string
  stackTrace?: string
  comment?: string
  completedDate?: string
  testCase?: { name?: string }
}

interface Attachment {
  id: number
  fileName: string
  size?: number
  comment?: string
}

type Filter = 'all' | 'passed' | 'failed' | 'other'

const outcomeZone = (o?: string): Zone => (o === 'Passed' ? 'done' : o === 'Failed' ? 'fail' : 'idle')
const outcomeLabel = (o?: string) =>
  ({ Passed: 'Aprovado', Failed: 'Falhou', NotExecuted: 'Não executado', NotApplicable: 'Não aplicável', Inconclusive: 'Inconclusivo', Blocked: 'Bloqueado', Timeout: 'Tempo esgotado', Aborted: 'Abortado', Error: 'Erro', None: 'Sem resultado' })[o ?? ''] ?? (o || '—')
const matches = (f: Filter, o?: string) => f === 'all' || (f === 'passed' && o === 'Passed') || (f === 'failed' && (o === 'Failed' || o === 'Error' || o === 'Aborted' || o === 'Timeout')) || (f === 'other' && o !== 'Passed' && o !== 'Failed')

const runMs = (r: TestRun) => (r.startedDate && r.completedDate ? Math.max(0, new Date(r.completedDate).getTime() - new Date(r.startedDate).getTime()) : null)

function useRunStats(org: string, project: string, runs: TestRun[]) {
  return useQueries({
    queries: runs.map((r) => ({
      queryKey: [org, project, 'pipelines', 'run-stats', r.id],
      queryFn: async () => {
        const d = await ado<{ runStatistics?: RunStat[] }>({ org, path: `${seg(project)}/_apis/test/runs/${r.id}/statistics` })
        return d?.runStatistics ?? []
      }
    }))
  })
}

export function useTestTotals(org: string, project: string, buildId: number) {
  const runs = useBuildTests(org, project, buildId)
  const list = runs.data ?? []
  const total = list.reduce((n, r) => n + (r.totalTests ?? 0), 0)
  const passed = list.reduce((n, r) => n + (r.passedTests ?? 0), 0)
  return { loading: runs.isLoading, runs: list, total, passed }
}

function ResultDetail({ org, project, runId, resultId, onNote }: { org: string; project: string; runId: number; resultId: number; onNote: (n: Notice) => void }) {
  const detail = useQuery({
    queryKey: [org, project, 'pipelines', 'test-result', runId, resultId],
    queryFn: () => ado<TestResult>({ org, path: `${seg(project)}/_apis/test/runs/${runId}/results/${resultId}` })
  })
  const atts = useQuery({
    queryKey: [org, project, 'pipelines', 'test-attachments', runId, resultId],
    queryFn: () => adoList<Attachment>({ org, path: `${seg(project)}/_apis/test/runs/${runId}/results/${resultId}/attachments`, apiVersion: '7.1-preview.1' })
  })
  const download = useMutation({
    mutationFn: async (a: Attachment) => {
      const data = await ado<string>({
        org,
        path: `${seg(project)}/_apis/test/runs/${runId}/results/${resultId}/attachments/${a.id}`,
        responseType: 'base64',
        apiVersion: '7.1-preview.1'
      })
      saveBase64(data, a.fileName)
    },
    onError: (e) => onNote({ kind: 'err', text: `Falha ao baixar anexo: ${errorText(e)}` })
  })
  if (detail.isLoading) return <Loading label="Carregando teste…" />
  if (detail.isError) return <ErrorBox error={detail.error} onRetry={() => detail.refetch()} />
  const t = detail.data
  if (!t) return <Empty title="Teste não encontrado" />
  return (
    <div className="flex flex-col gap-4 p-4 text-[13px]">
      <div className="flex flex-wrap items-center gap-3">
        <StateLabel zone={outcomeZone(t.outcome)}>{outcomeLabel(t.outcome)}</StateLabel>
        <span className="narrow text-muted">{formatMs(t.durationInMs ?? null)}</span>
      </div>
      {t.automatedTestName && <div className="mono break-all text-[12px] text-muted">{t.automatedTestName}</div>}
      <div>
        <div className="mb-1 text-[12px] font-semibold text-muted">Mensagem de erro</div>
        <pre className="max-h-60 overflow-auto bg-surface-2 p-2 font-mono text-[12px] whitespace-pre-wrap">{t.errorMessage || 'Sem mensagem.'}</pre>
      </div>
      <div>
        <div className="mb-1 text-[12px] font-semibold text-muted">Stack trace</div>
        <pre className="max-h-80 overflow-auto bg-surface-2 p-2 font-mono text-[12px] whitespace-pre">{t.stackTrace || 'Sem stack trace.'}</pre>
      </div>
      {t.comment && (
        <div>
          <div className="mb-1 text-[12px] font-semibold text-muted">Comentário</div>
          <div>{t.comment}</div>
        </div>
      )}
      <div>
        <div className="mb-1 text-[12px] font-semibold text-muted">Anexos</div>
        {atts.isLoading && <Loading label="Carregando anexos…" />}
        {atts.isError && <div className="text-muted">Não foi possível listar os anexos.</div>}
        {atts.data && atts.data.length === 0 && <div className="text-muted">Sem anexos.</div>}
        <ul className="divide-y divide-border">
          {atts.data?.map((a) => (
            <li key={a.id} className="flex items-center gap-2 py-1.5">
              <span className="min-w-0 flex-1 truncate">{a.fileName}</span>
              <span className="narrow text-[12px] text-muted">{formatBytes(a.size)}</span>
              <Button size="sm" icon={<Download className="size-3.5" />} loading={download.isPending && download.variables?.id === a.id} onClick={() => download.mutate(a)}>
                Baixar
              </Button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function RunGroup({ org, project, run, filter, defaultOpen, onPick }: { org: string; project: string; run: TestRun; filter: Filter; defaultOpen: boolean; onPick: (runId: number, r: TestResult) => void }) {
  const [open, setOpen] = useState(defaultOpen)
  const res = useQuery({
    queryKey: [org, project, 'pipelines', 'run-results', run.id],
    enabled: open,
    queryFn: () => adoList<TestResult>({ org, path: `${seg(project)}/_apis/test/runs/${run.id}/results`, query: { $top: 1000 } })
  })
  const rows = (res.data ?? []).filter((r) => matches(filter, r.outcome))
  return (
    <div className="border-b border-border last:border-b-0">
      <button type="button" className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-surface-2" onClick={() => setOpen((o) => !o)}>
        {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
        <span className="min-w-0 flex-1 truncate font-medium">{run.name}</span>
        <span className="narrow text-[12px] text-muted">
          {run.passedTests}/{run.totalTests} aprovados
        </span>
        <span className="narrow text-[12px] text-muted">{formatMs(runMs(run))}</span>
      </button>
      {open && (
        <div>
          {res.isLoading && <Loading label="Carregando resultados…" />}
          {res.isError && <ErrorBox error={res.error} onRetry={() => res.refetch()} />}
          {res.data && rows.length === 0 && <div className="px-9 py-2 text-muted">Nenhum teste neste filtro.</div>}
          <ul>
            {rows.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => onPick(run.id, r)} className="flex w-full items-center gap-3 py-1.5 pr-3 pl-9 text-left text-[13px] hover:bg-surface-2">
                  <StateLabel zone={outcomeZone(r.outcome)}>{outcomeLabel(r.outcome)}</StateLabel>
                  <span className="min-w-0 flex-1 truncate" title={r.automatedTestName}>
                    {r.testCaseTitle || r.testCase?.name || r.automatedTestName}
                  </span>
                  <span className="narrow text-[12px] text-muted">{formatMs(r.durationInMs ?? null)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function Stat({ label, value, tone }: { label: string; value: string | number; tone?: 'done' | 'fail' }) {
  return (
    <div className="flex min-w-28 flex-col border-l-2 border-border px-3 py-1" style={tone ? { borderColor: `var(--color-zone-${tone})` } : undefined}>
      <span className="text-[11px] text-muted">{label}</span>
      <span className="narrow text-lg font-semibold">{value}</span>
    </div>
  )
}

export function TestsTab({ org, project, buildId, onNote }: { org: string; project: string; buildId: number; onNote: (n: Notice) => void }) {
  const t = useTestTotals(org, project, buildId)
  const stats = useRunStats(org, project, t.runs)
  const [filter, setFilter] = useState<Filter>('all')
  const [picked, setPicked] = useState<{ runId: number; result: TestResult } | null>(null)

  const agg = useMemo(() => {
    let passed = 0
    let failed = 0
    let total = 0
    let known = false
    for (const q of stats) {
      if (!q.data) continue
      known = true
      for (const s of q.data) {
        total += s.count
        if (s.outcome === 'Passed') passed += s.count
        else if (s.outcome === 'Failed') failed += s.count
      }
    }
    if (!known) return { total: t.total, passed: t.passed, failed: null as number | null }
    return { total, passed, failed }
  }, [stats, t.total, t.passed])
  const durationMs = t.runs.reduce((n, r) => n + (runMs(r) ?? 0), 0)

  if (t.loading) return <Loading label="Carregando testes…" />
  if (t.runs.length === 0) return <Empty title="Nenhum teste publicado nesta execução" />

  return (
    <div className="flex flex-col gap-4 p-6">
      <div className="flex flex-wrap gap-4 bg-surface py-2">
        <Stat label="Total de testes" value={agg.total} />
        <Stat label="Aprovados" value={agg.passed} tone="done" />
        <Stat label="Falhos" value={agg.failed ?? '—'} tone="fail" />
        <Stat label="Taxa de aprovação" value={agg.total ? `${pct(agg.passed, agg.total)}%` : '—'} />
        <Stat label="Duração" value={formatMs(durationMs || null)} />
      </div>
      <div className="flex items-center gap-1" role="group" aria-label="Filtrar por resultado">
        {([['all', 'Todos'], ['passed', 'Aprovados'], ['failed', 'Falhos'], ['other', 'Outros']] as [Filter, string][]).map(([k, l]) => (
          <button
            key={k}
            type="button"
            aria-pressed={filter === k}
            onClick={() => setFilter(k)}
            className={cx('border border-border px-3 py-1 text-[12px]', filter === k ? 'bg-surface-2 font-semibold' : 'bg-surface text-muted hover:text-fg')}
          >
            {l}
          </button>
        ))}
      </div>
      <Section title={`Execuções de teste (${t.runs.length})`}>
        {t.runs.map((r) => (
          <RunGroup key={r.id} org={org} project={project} run={r} filter={filter} defaultOpen={t.runs.length === 1} onPick={(runId, result) => setPicked({ runId, result })} />
        ))}
      </Section>
      <SidePanel open={!!picked} onClose={() => setPicked(null)} title={picked?.result.testCaseTitle || picked?.result.testCase?.name || picked?.result.automatedTestName || 'Teste'}>
        {picked && <ResultDetail org={org} project={project} runId={picked.runId} resultId={picked.result.id} onNote={onNote} />}
      </SidePanel>
    </div>
  )
}
