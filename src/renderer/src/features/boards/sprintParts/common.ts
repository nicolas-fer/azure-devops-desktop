// Tipos, constantes e hooks compartilhados pelas partes da tela de Sprints.
import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ado, adoList, seg } from '@/lib/api'
import { asIdentity, fetchWorkItems, idsOf, runWiql, sq, teamPath, wiKey, WI_FIELDS, type TeamIteration, type WorkItem } from '../lib'

export const REMAINING = 'Microsoft.VSTS.Scheduling.RemainingWork'
export const COMPLETED = 'Microsoft.VSTS.Scheduling.CompletedWork'
export const ACTIVITY = 'Microsoft.VSTS.Common.Activity'
export const STACK_RANK = 'Microsoft.VSTS.Common.StackRank'
export const NONE = '__none__'

/** Atividades padrão do processo (picklist de Microsoft.VSTS.Common.Activity). */
export const ACTIVITIES = ['Development', 'Testing', 'Requirements', 'Design', 'Deployment', 'Documentation']

export interface CapacityActivity {
  name: string
  capacityPerDay: number
}
export interface DayOff {
  start: string
  end: string
}
export interface CapacityMember {
  teamMember: { id: string; displayName: string; uniqueName?: string; imageUrl?: string }
  activities: CapacityActivity[]
  daysOff: DayOff[]
}
export interface Capacity {
  teamMembers: CapacityMember[]
  totalCapacityPerDay?: number
  totalDaysOff?: number
}

export const capacityPath = (project: string, team: string, sprintId: string) => `${teamPath(project, team)}/_apis/work/teamsettings/iterations/${sprintId}`

export function useCapacity(org: string, project: string, team: string, sprintId: string | undefined) {
  return useQuery({
    queryKey: [...wiKey(org, project), 'capacity', sprintId],
    enabled: !!sprintId,
    queryFn: () => ado<Capacity>({ org, path: `${capacityPath(project, team, sprintId as string)}/capacities` })
  })
}

export function useTeamDaysOff(org: string, project: string, team: string, sprintId: string | undefined) {
  return useQuery({
    queryKey: [...wiKey(org, project), 'teamdaysoff', sprintId],
    enabled: !!sprintId,
    queryFn: async () => {
      const r = await ado<{ daysOff?: DayOff[] }>({ org, path: `${capacityPath(project, team, sprintId as string)}/teamdaysoff` })
      return r?.daysOff ?? []
    }
  })
}

export interface TeamMemberRef {
  id: string
  displayName: string
  uniqueName?: string
  imageUrl?: string
}

export function useTeamMembers(org: string, project: string, team: string) {
  return useQuery({
    queryKey: [...wiKey(org, project), 'team-members', team],
    queryFn: async () => {
      const list = await adoList<{ identity: TeamMemberRef }>({ org, path: `_apis/projects/${seg(project)}/teams/${seg(team)}/members`, query: { $top: 500 } })
      return list.map((m) => m.identity).sort((a, b) => a.displayName.localeCompare(b.displayName, 'pt-BR'))
    }
  })
}

/** Itens do sprint (todos os tipos), na ordem do backlog. */
export function useSprintItems(org: string, project: string, sprint: TeamIteration | undefined) {
  return useQuery({
    queryKey: [...wiKey(org, project), 'sprint-items', sprint?.id],
    enabled: !!sprint,
    queryFn: async () => {
      const wiql = `SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.IterationPath] = '${sq((sprint as TeamIteration).path)}' ORDER BY [Microsoft.VSTS.Common.StackRank] ASC, [System.Id] ASC`
      // Com 200 (o padrão) uma sprint grande vinha cortada: tarefas sumiam e os pais apareciam sem filhas
      return fetchWorkItems(org, project, idsOf(await runWiql(org, project, wiql, 2000)), WI_FIELDS)
    }
  })
}

// ---------- Árvore de iterações ----------

export interface IterationNode {
  /** Nomes a partir da raiz de iterações (vazio na raiz). */
  rel: string[]
  name: string
  depth: number
  identifier?: string
  startDate?: string
  finishDate?: string
}

interface RawNode {
  identifier?: string
  name: string
  attributes?: { startDate?: string; finishDate?: string }
  children?: RawNode[]
}

export const iterationUrlPath = (project: string, rel: string[]) => `${seg(project)}/_apis/wit/classificationnodes/Iterations${rel.map((r) => '/' + seg(r)).join('')}`

export function useIterationTree(org: string, project: string) {
  return useQuery({
    queryKey: [...wiKey(org, project), 'iteration-tree'],
    queryFn: async () => {
      const root = await ado<RawNode>({ org, path: iterationUrlPath(project, []), query: { $depth: 10 } })
      const out: IterationNode[] = []
      const walk = (n: RawNode, rel: string[], depth: number) => {
        out.push({ rel, name: n.name, depth, identifier: n.identifier, startDate: n.attributes?.startDate, finishDate: n.attributes?.finishDate })
        for (const c of n.children ?? []) walk(c, [...rel, c.name], depth + 1)
      }
      walk(root, [], 0)
      return out
    }
  })
}

/** Caminho relativo da iteração do time (Projeto\\Sprint 1 -> ['Sprint 1']). */
export const relOfPath = (path: string) => path.split('\\').slice(1)

// ---------- Datas ----------

export const day = (iso?: string) => (iso ? iso.slice(0, 10) : '')
const parse = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}
export const toDay = (d: Date) => d.toISOString().slice(0, 10)
export const todayDay = () => {
  const n = new Date()
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`
}

export function eachDay(a: string, b: string) {
  const out: string[] = []
  if (!a || !b) return out
  const end = parse(b)
  for (const d = parse(a); d <= end; d.setUTCDate(d.getUTCDate() + 1)) out.push(toDay(d))
  return out
}

export const isWeekend = (s: string) => {
  const w = parse(s).getUTCDay()
  return w === 0 || w === 6
}

/** Conjunto de dias cobertos por intervalos de folga. */
export function offSet(ranges: DayOff[] | undefined) {
  const s = new Set<string>()
  for (const r of ranges ?? []) for (const d of eachDay(day(r.start), day(r.end))) s.add(d)
  return s
}

/** Dias úteis (seg–sex, sem folgas) entre duas datas, inclusive. */
export function workingDaysBetween(a: string, b: string, off?: Set<string>) {
  return eachDay(a, b).filter((d) => !isWeekend(d) && !off?.has(d)).length
}

export const fmtShort = (d?: string) => (d ? new Date(d).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '')

export const range = (a?: string, b?: string) => (!a || !b ? '' : `${fmtShort(a)} – ${fmtShort(b)}`)

/** Dias úteis que faltam no sprint (a partir de hoje). */
export function daysRemaining(sprint: TeamIteration | undefined, teamOff?: DayOff[]) {
  const s = day(sprint?.attributes?.startDate)
  const f = day(sprint?.attributes?.finishDate)
  if (!s || !f) return null
  const t = todayDay()
  if (t > f) return 0
  return workingDaysBetween(t > s ? t : s, f, offSet(teamOff))
}

/** Capacidade em horas de uma pessoa de hoje até o fim do sprint (ou o sprint inteiro, se ainda não começou). */
export function memberHours(m: CapacityMember, sprint: TeamIteration, teamOff: DayOff[]) {
  const s = day(sprint.attributes?.startDate)
  const f = day(sprint.attributes?.finishDate)
  if (!s || !f) return { total: 0, byActivity: {} as Record<string, number> }
  const t = todayDay()
  const from = t > s ? t : s
  const off = offSet([...teamOff, ...(m.daysOff ?? [])])
  const days = t > f ? 0 : workingDaysBetween(from, f, off)
  const byActivity: Record<string, number> = {}
  let total = 0
  for (const a of m.activities ?? []) {
    const h = (a.capacityPerDay || 0) * days
    byActivity[a.name || 'Sem atividade'] = (byActivity[a.name || 'Sem atividade'] ?? 0) + h
    total += h
  }
  return { total, byActivity }
}

// ---------- Itens ----------

export const remainingOf = (w: WorkItem) => Number(w.fields[REMAINING] ?? 0) || 0
export const parentOf = (w: WorkItem) => Number(w.fields['System.Parent']) || 0
export const personOf = (w: WorkItem) => asIdentity(w.fields['System.AssignedTo'])?.displayName ?? ''
export const tagsOf = (w: WorkItem) =>
  String(w.fields['System.Tags'] ?? '')
    .split(';')
    .map((t) => t.trim())
    .filter(Boolean)
export const errMsg = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** Soma por chave. */
export function sumBy<T>(list: T[], key: (x: T) => string, val: (x: T) => number) {
  const m = new Map<string, number>()
  for (const x of list) m.set(key(x), (m.get(key(x)) ?? 0) + val(x))
  return m
}

export function useStable<T>(v: T, deps: unknown[]) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => v, deps)
}
