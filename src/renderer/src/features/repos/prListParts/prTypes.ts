// Tipos e utilitários da lista de pull requests (aba, filtros, seções da aba "Meus").
import type { GitPullRequest } from '../repoApi'
import { shortRef } from '../repoApi'

export type PrTab = 'meus' | 'ativos' | 'concluidos' | 'abandonados'
export type PrStatus = 'active' | 'completed' | 'abandoned'
export type DraftFilter = 'todos' | 'rascunho' | 'normal'

export interface PrFilters {
  keyword: string
  createdBy: string
  assignedTo: string
  target: string
  source: string
  tags: string[]
  draft: DraftFilter
}

export const EMPTY_FILTERS: PrFilters = { keyword: '', createdBy: '', assignedTo: '', target: '', source: '', tags: [], draft: 'todos' }

export const hasFilters = (f: PrFilters) =>
  !!(f.keyword || f.createdBy || f.assignedTo || f.target || f.source || f.tags.length || f.draft !== 'todos')

export const TAB_STATUS: Record<Exclude<PrTab, 'meus'>, PrStatus> = {
  ativos: 'active',
  concluidos: 'completed',
  abandonados: 'abandoned'
}

/** Seção da aba Meus: as três do portal (fixas) ou personalizadas (salvas localmente). */
export interface SectionSpec {
  id: string
  title: string
  /** creator: criadas por mim; reviewer: atribuídas a mim; teams: atribuídas aos meus times; any: qualquer autor. */
  kind: 'creator' | 'reviewer' | 'teams' | 'any'
  status: PrStatus
  builtin?: boolean
  target?: string
  tags?: string[]
  draft?: DraftFilter
}

export const BUILTIN_SECTIONS: SectionSpec[] = [
  { id: 'criadas', title: 'Criadas por mim', kind: 'creator', status: 'active', builtin: true },
  { id: 'atribuidas', title: 'Atribuídas a mim', kind: 'reviewer', status: 'active', builtin: true },
  { id: 'times', title: 'Atribuídas aos meus times', kind: 'teams', status: 'active', builtin: true }
]

export const KIND_LABEL: Record<SectionSpec['kind'], string> = {
  creator: 'Criadas por mim',
  reviewer: 'Atribuídas a mim',
  teams: 'Atribuídas aos meus times',
  any: 'De qualquer pessoa'
}

export const STATUS_LABEL: Record<PrStatus, string> = { active: 'Ativas', completed: 'Concluídas', abandoned: 'Abandonadas' }

const norm = (s: string) => s.toLowerCase()

export function matchesFilters(pr: GitPullRequest, f: PrFilters): boolean {
  if (f.createdBy && pr.createdBy?.id !== f.createdBy) return false
  if (f.assignedTo && !pr.reviewers?.some((r) => r.id === f.assignedTo)) return false
  if (f.target && shortRef(pr.targetRefName) !== f.target) return false
  if (f.source && !norm(shortRef(pr.sourceRefName)).includes(norm(f.source.trim()))) return false
  if (f.draft === 'rascunho' && !pr.isDraft) return false
  if (f.draft === 'normal' && pr.isDraft) return false
  if (f.tags.length) {
    const have = new Set((pr.labels ?? []).map((l) => norm(l.name)))
    if (!f.tags.some((t) => have.has(norm(t)))) return false
  }
  const k = norm(f.keyword.trim())
  if (k) {
    const hay = norm(
      [
        pr.pullRequestId,
        pr.title,
        pr.createdBy?.displayName,
        pr.repository?.name,
        shortRef(pr.sourceRefName),
        shortRef(pr.targetRefName),
        ...(pr.labels ?? []).map((l) => l.name)
      ].join(' ')
    )
    if (!k.split(/\s+/).every((w) => hay.includes(w.replace(/^!/, '')))) return false
  }
  return true
}

/** Aplica os filtros próprios de uma seção (destino, tags, rascunho). */
export function matchesSection(pr: GitPullRequest, s: SectionSpec): boolean {
  return matchesFilters(pr, { ...EMPTY_FILTERS, target: s.target ?? '', tags: s.tags ?? [], draft: s.draft ?? 'todos' })
}

export const applySectionFilter = (rows: GitPullRequest[] | undefined, s: SectionSpec) => (rows ?? []).filter((p) => matchesSection(p, s))

export const sortRecent = (a: GitPullRequest, b: GitPullRequest) =>
  new Date(b.closedDate ?? b.creationDate).getTime() - new Date(a.closedDate ?? a.creationDate).getTime()

export function uniqueBy<T>(list: T[], key: (t: T) => string): T[] {
  const m = new Map<string, T>()
  for (const t of list) if (!m.has(key(t))) m.set(key(t), t)
  return [...m.values()]
}

// ---------------------------------------------------------------- Seções personalizadas (localStorage)

const sectionsKey = (org: string, project: string) => `devops-desktop:prlist:sections:${org}:${project}`
const collapsedKey = (org: string, project: string) => `devops-desktop:prlist:collapsed:${org}:${project}`

export function loadSections(org: string, project: string): SectionSpec[] {
  try {
    const raw = JSON.parse(localStorage.getItem(sectionsKey(org, project)) ?? '[]') as SectionSpec[]
    return Array.isArray(raw) ? raw.filter((s) => s && typeof s.id === 'string' && typeof s.title === 'string') : []
  } catch {
    return []
  }
}

export function saveSections(org: string, project: string, list: SectionSpec[]) {
  try {
    localStorage.setItem(sectionsKey(org, project), JSON.stringify(list))
  } catch {
    /* armazenamento indisponível: a seção vale só nesta sessão */
  }
}

export function loadCollapsed(org: string, project: string): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(collapsedKey(org, project)) ?? '[]') as string[]
    return Array.isArray(raw) ? raw : []
  } catch {
    return []
  }
}

export function saveCollapsed(org: string, project: string, ids: string[]) {
  try {
    localStorage.setItem(collapsedKey(org, project), JSON.stringify(ids))
  } catch {
    /* ignora */
  }
}
