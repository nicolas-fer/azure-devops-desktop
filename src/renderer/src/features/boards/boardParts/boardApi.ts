// API do quadro (REST 7.1): colunas, raias, configurações de cartão e do time; tipos e utilitários do kanban.
import { useQuery } from '@tanstack/react-query'
import { ado, adoList, seg } from '@/lib/api'
import { teamPath, type Fields, type WorkItem } from '../lib'

export const ZERO_GUID = '00000000-0000-0000-0000-000000000000'

export interface BoardCol {
  id: string
  name: string
  itemLimit?: number
  columnType?: string
  isSplit?: boolean
  description?: string
  stateMappings?: Record<string, string>
}
export interface BoardRow {
  id: string
  name: string | null
}
export interface BoardDetail {
  id: string
  name: string
  columns: BoardCol[]
  rows: BoardRow[]
  /** Estados permitidos por tipo de coluna (Incoming, InProgress, Outgoing) e tipo de item. */
  allowedMappings?: Record<string, Record<string, string[]>>
  canEdit?: boolean
  fields?: { columnField?: { referenceName: string }; rowField?: { referenceName: string }; doneField?: { referenceName: string } }
}

export const boardPath = (project: string, team: string, boardId: string) => `${teamPath(project, team)}/_apis/work/boards/${seg(boardId)}`

export function useBoardDetail(org: string, project: string, team: string, boardId?: string) {
  return useQuery({
    queryKey: [org, project, 'wi-board', team, boardId],
    enabled: !!boardId && !!team,
    queryFn: () => ado<BoardDetail>({ org, path: boardPath(project, team, boardId!) })
  })
}

// ---------------------------------------------------------------- Configurações de cartão

export interface CardField {
  fieldIdentifier: string
  displayType?: string
  [k: string]: unknown
}
export interface CardSettings {
  cards: Record<string, CardField[]>
}
export function useCardSettings(org: string, project: string, team: string, boardId?: string) {
  return useQuery({
    queryKey: [org, project, 'wi-board-cardsettings', team, boardId],
    enabled: !!boardId && !!team,
    queryFn: () => ado<CardSettings>({ org, path: `${boardPath(project, team, boardId!)}/cardsettings` })
  })
}

export interface RuleClause {
  logicalOperator?: string
  fieldName: string
  operator: string
  value: string
  index?: number
  isParen?: boolean
}
export interface FillRule {
  id?: string
  name: string
  isEnabled: boolean | string
  filter?: string
  clauses?: RuleClause[]
  settings?: Record<string, string>
  [k: string]: unknown
}
export interface TagStyle {
  name: string
  isEnabled: boolean | string
  settings?: Record<string, string>
  [k: string]: unknown
}
export interface CardRuleSettings {
  rules?: { fill?: FillRule[]; tagStyle?: TagStyle[] }
  [k: string]: unknown
}
export function useCardRules(org: string, project: string, team: string, boardId?: string) {
  return useQuery({
    queryKey: [org, project, 'wi-board-cardrules', team, boardId],
    enabled: !!boardId && !!team,
    queryFn: () => ado<CardRuleSettings>({ org, path: `${boardPath(project, team, boardId!)}/cardrulesettings` })
  })
}

export const isOn = (v: unknown) => v === true || String(v).toLowerCase() === 'true'

// ---------------------------------------------------------------- Configurações do time

export interface TeamSettings {
  bugsBehavior?: 'off' | 'asRequirements' | 'asTasks'
  workingDays?: string[]
  backlogVisibilities?: Record<string, boolean>
  defaultIteration?: { id: string; name: string; path: string }
}
export function useTeamSettings(org: string, project: string, team: string) {
  return useQuery({
    queryKey: [org, project, 'wi-team-settings', team],
    enabled: !!team,
    queryFn: () => ado<TeamSettings>({ org, path: `${teamPath(project, team)}/_apis/work/teamsettings` })
  })
}

export interface FieldDef {
  name: string
  referenceName: string
  type?: string
}
export function useFieldDefs(org: string, project: string) {
  return useQuery({
    queryKey: [org, project, 'wi-field-defs'],
    enabled: !!org && !!project,
    staleTime: Infinity,
    queryFn: () => adoList<FieldDef>({ org, path: `${seg(project)}/_apis/wit/fields` })
  })
}

// ---------------------------------------------------------------- Utilitários de cartão

export const DEFAULT_CARD_FIELDS = ['System.Id', 'System.Title', 'System.AssignedTo', 'System.Tags', 'Microsoft.VSTS.Scheduling.Effort', 'Microsoft.VSTS.Scheduling.StoryPoints']

export const splitTags = (v: unknown) =>
  String(v ?? '')
    .split(';')
    .map((t) => t.trim())
    .filter(Boolean)

const REF_RE = /^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)+$/

/** Campos extras que o quadro precisa pedir: os dos cartões e os das regras de estilo. */
export function extraFields(cards?: CardSettings, rules?: CardRuleSettings): string[] {
  const out = new Set<string>()
  for (const list of Object.values(cards?.cards ?? {})) for (const f of list ?? []) if (REF_RE.test(f.fieldIdentifier)) out.add(f.fieldIdentifier)
  for (const r of rules?.rules?.fill ?? []) for (const c of r.clauses ?? []) if (REF_RE.test(c.fieldName)) out.add(c.fieldName)
  return [...out]
}

function clauseHit(c: RuleClause, f: Fields): boolean {
  const raw = f[c.fieldName]
  const v = raw && typeof raw === 'object' ? ((raw as { displayName?: string }).displayName ?? '') : String(raw ?? '')
  const want = String(c.value ?? '')
  const a = v.toLowerCase()
  const b = want.toLowerCase()
  switch (c.operator) {
    case '=':
      return a === b
    case '<>':
      return a !== b
    case 'Contains':
      return a.includes(b)
    case 'Does Not Contain':
      return !a.includes(b)
    case 'In':
      return b.split(/[;,]/).map((s) => s.trim()).includes(a)
    case 'Not In':
      return !b.split(/[;,]/).map((s) => s.trim()).includes(a)
    case '>':
      return Number(v) > Number(want)
    case '<':
      return Number(v) < Number(want)
    case '>=':
      return Number(v) >= Number(want)
    case '<=':
      return Number(v) <= Number(want)
    default:
      return false
  }
}

/** Primeira regra de estilo habilitada que casa com o item (cor de fundo do cartão). */
export function fillFor(w: WorkItem, rules?: CardRuleSettings): Record<string, string> | undefined {
  for (const r of rules?.rules?.fill ?? []) {
    if (!isOn(r.isEnabled) || !r.clauses?.length) continue
    let res = clauseHit(r.clauses[0]!, w.fields)
    for (const c of r.clauses.slice(1)) {
      const h = clauseHit(c, w.fields)
      res = String(c.logicalOperator ?? 'And').toLowerCase() === 'or' ? res || h : res && h
    }
    if (res) return r.settings
  }
  return undefined
}

/** Cor da tag nas regras "tagStyle" (primeira habilitada com o mesmo nome). */
export function tagColor(tag: string, rules?: CardRuleSettings): string | undefined {
  const s = rules?.rules?.tagStyle?.find((t) => isOn(t.isEnabled) && t.name.toLowerCase() === tag.toLowerCase())
  return s?.settings?.['background-color']
}
