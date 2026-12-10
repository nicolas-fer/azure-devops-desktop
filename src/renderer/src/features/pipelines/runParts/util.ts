// Utilitários da tela de detalhe da execução: árvore da timeline, rótulos e downloads locais.
import { useMemo } from 'react'
import { formatDuration } from '@/components/ui'
import { formatMs, runDurationMs } from '../lib'
import type { PipelineApproval, TimelineRecord } from '../types'

export type Notice = { kind: 'ok' | 'err'; text: string }

export type MainTab = 'summary' | 'tests' | 'coverage' | 'environments'

export function reasonLabel(reason: string) {
  const map: Record<string, string> = {
    manual: 'Manual',
    individualCI: 'CI (push)',
    batchedCI: 'CI em lote',
    schedule: 'Agendado',
    pullRequest: 'Pull request',
    buildCompletion: 'Conclusão de build',
    triggered: 'Disparado',
    validateShelveset: 'Validação',
    checkInShelveset: 'Shelveset',
    resourceTrigger: 'Trigger de recurso'
  }
  return map[reason] ?? reason
}

/** Aprovação pertence a este run se o owner/pipeline id for o id do build. */
export function approvalBelongsTo(a: PipelineApproval, buildId: number) {
  return a.pipeline?.owner?.id === buildId || a.pipeline?.id === buildId
}

const byOrder = (a: TimelineRecord, b: TimelineRecord) => (a.order ?? 0) - (b.order ?? 0)

export interface RunTree {
  stages: TimelineRecord[]
  jobs: TimelineRecord[]
  jobsOf: (stage: TimelineRecord) => TimelineRecord[]
  tasksOf: (job: TimelineRecord) => TimelineRecord[]
  checksOf: (stage: TimelineRecord) => TimelineRecord[]
  stageOfJob: (job: TimelineRecord) => TimelineRecord | undefined
}

/** Organiza a timeline: Stage → (Phase) → Job → Task, mais os checks (Checkpoint.*) de cada stage. */
export function useTree(records: TimelineRecord[]): RunTree {
  return useMemo(() => {
    const children = new Map<string, TimelineRecord[]>()
    const byId = new Map<string, TimelineRecord>()
    for (const r of records) {
      byId.set(r.id, r)
      if (r.parentId) {
        const l = children.get(r.parentId) ?? []
        l.push(r)
        children.set(r.parentId, l)
      }
    }
    const descendants = (id: string, pred: (r: TimelineRecord) => boolean): TimelineRecord[] => {
      const out: TimelineRecord[] = []
      const stack = [...(children.get(id) ?? [])]
      while (stack.length) {
        const r = stack.shift()!
        if (pred(r)) out.push(r)
        stack.push(...(children.get(r.id) ?? []))
      }
      return out.sort(byOrder)
    }
    const stages = records.filter((r) => r.type === 'Stage').sort(byOrder)
    const jobs = records.filter((r) => r.type === 'Job').sort(byOrder)
    return {
      stages,
      jobs,
      jobsOf: (s) => descendants(s.id, (r) => r.type === 'Job'),
      tasksOf: (j) => (children.get(j.id) ?? []).filter((r) => r.type === 'Task').sort(byOrder),
      checksOf: (s) => {
        const list = descendants(s.id, (r) => r.type.startsWith('Checkpoint.'))
        return list.length ? list : descendants(s.id, (r) => r.type === 'Checkpoint')
      },
      stageOfJob: (j) => {
        let cur: TimelineRecord | undefined = j
        while (cur && cur.type !== 'Stage') cur = cur.parentId ? byId.get(cur.parentId) : undefined
        return cur
      }
    }
  }, [records])
}

/** Duração de um registro da timeline (em andamento conta até agora). */
export function recordDuration(r: Pick<TimelineRecord, 'startTime' | 'finishTime'>): string {
  if (r.finishTime) return formatMs(runDurationMs({ startTime: r.startTime, finishTime: r.finishTime }))
  if (r.startTime) return formatDuration(r.startTime, null)
  return '—'
}

export function formatBytes(n?: number | string | null): string {
  const v = Number(n)
  if (!isFinite(v) || n === null || n === undefined || n === '') return '—'
  if (v < 1024) return `${v} B`
  if (v < 1024 * 1024) return `${(v / 1024).toFixed(1)} KB`
  if (v < 1024 * 1024 * 1024) return `${(v / 1024 / 1024).toFixed(1)} MB`
  return `${(v / 1024 / 1024 / 1024).toFixed(2)} GB`
}

/** Baixa um texto como arquivo (log bruto, YAML). */
export function downloadText(filename: string, text: string, mime = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

export const pct = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 1000) / 10 : 0)
