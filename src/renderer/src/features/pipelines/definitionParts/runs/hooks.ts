// Hooks de leitura e invalidação da página do pipeline (parte "runs"). Chaves sempre começam por [org, project, 'pipelines'].
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { ado, adoListAll, adoRaw, seg, type ListResponse } from '@/lib/api'
import { isRunning } from '../../lib'
import type { Build } from '../../types'
import { listLeases } from './api'

const DAY = 864e5

/** Invalida tudo do pipeline (definições, execuções, análises). */
export function useInvalidatePipelines(org: string, project: string) {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: [org, project, 'pipelines'] })
}

export interface RunsFilter {
  definitionId: number
  branch?: string
  statusFilter?: string
  resultFilter?: string
  requestedFor?: string
  tags?: string
  minTime?: string
  maxTime?: string
}

/** Execuções de um pipeline com os filtros do portal (solicitante, tags e intervalo de datas). */
export function useRunsFiltered(org: string, project: string, f: RunsFilter) {
  return useInfiniteQuery({
    queryKey: [org, project, 'pipelines', 'builds', 'filtered', f],
    enabled: !!org && !!project && !!f.definitionId,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const { data, continuationToken } = await adoRaw<ListResponse<Build>>({
        org,
        path: `${seg(project)}/_apis/build/builds`,
        query: {
          definitions: f.definitionId,
          $top: 50,
          continuationToken: pageParam ?? undefined,
          branchName: f.branch ? `refs/heads/${f.branch}` : undefined,
          statusFilter: f.statusFilter,
          resultFilter: f.resultFilter,
          requestedFor: f.requestedFor,
          tagFilters: f.tags,
          minTime: f.minTime,
          maxTime: f.maxTime
        }
      })
      return { items: data?.value ?? [], next: continuationToken }
    },
    getNextPageParam: (last) => last.next ?? undefined,
    refetchInterval: (q) => (q.state.data?.pages.some((p) => p.items.some(isRunning)) ? 5000 : false)
  })
}

/** Execuções dos últimos N dias (análise por período e analytics). Até 1000 runs. */
export function useRunsWindowDays(org: string, project: string, definitionId: number | undefined, days: number) {
  return useQuery({
    queryKey: [org, project, 'pipelines', 'window-days', definitionId, days],
    enabled: !!org && !!project && !!definitionId,
    queryFn: () =>
      adoListAll<Build>(
        {
          org,
          path: `${seg(project)}/_apis/build/builds`,
          query: { definitions: definitionId, minTime: new Date(Date.now() - days * DAY).toISOString(), $top: 200 }
        },
        5
      ),
    refetchInterval: (q) => (q.state.data?.some(isRunning) ? 10000 : false)
  })
}

/** Retenções de uma execução (carregado só quando o diálogo abre). */
export function useLeases(org: string, project: string, definitionId: number, runId: number, enabled: boolean) {
  return useQuery({
    queryKey: [org, project, 'pipelines', 'leases', runId],
    enabled: enabled && !!org && !!project && !!runId,
    retry: false,
    queryFn: () => listLeases(org, project, definitionId, runId)
  })
}

/** yyyymmdd (inteiro, como DateSK do Analytics) de N dias atrás. */
const dateSk = (days: number) => {
  const d = new Date(Date.now() - days * DAY)
  const p = (n: number) => String(n).padStart(2, '0')
  return Number(`${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`)
}

export interface TestDay {
  DateSK: number
  PassedTests?: number
  TotalTests?: number
}

/** Testes por dia (OData Analytics). Falha quando o Analytics não está instalado. */
export function useTestDaily(org: string, project: string, definitionId: number, days: number) {
  return useQuery({
    queryKey: [org, project, 'pipelines', 'analytics', 'tests', definitionId, days],
    enabled: !!org && !!project && !!definitionId,
    retry: false,
    queryFn: async () => {
      const res = await ado<{ value: TestDay[] }>({
        org,
        host: 'analytics',
        path: `${seg(project)}/_odata/v4.0-preview/TestResultsDaily`,
        query: { $filter: `Pipeline/PipelineId eq ${definitionId} and DateSK ge ${dateSk(days)}` }
      })
      return res.value ?? []
    }
  })
}

export interface TaskFailure {
  task: string
  count: number
}

/** Tarefas que mais falham no período (OData Analytics, agrupado no cliente). */
export function useTaskFailures(org: string, project: string, definitionId: number, days: number) {
  return useQuery({
    queryKey: [org, project, 'pipelines', 'analytics', 'failures', definitionId, days],
    enabled: !!org && !!project && !!definitionId,
    retry: false,
    queryFn: async () => {
      const res = await ado<{ value: { TaskName?: string; Count?: number }[] }>({
        org,
        host: 'analytics',
        path: `${seg(project)}/_odata/v4.0-preview/TaskResultsDaily`,
        query: { $filter: `Pipeline/PipelineId eq ${definitionId} and DateSK ge ${dateSk(days)} and Result eq 'failed'` }
      })
      const m = new Map<string, number>()
      for (const r of res.value ?? []) {
        const k = r.TaskName ?? '(sem nome)'
        m.set(k, (m.get(k) ?? 0) + (r.Count ?? 1))
      }
      return [...m.entries()]
        .map(([task, count]) => ({ task, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 10)
    }
  })
}
