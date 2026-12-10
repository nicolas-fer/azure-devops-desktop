// Modelo do Backlogs: colunas, opções de exibição, filtros, montagem da árvore e chamadas REST 7.1.
import { useCallback, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ado, adoList, seg } from '@/lib/api'
import type { Zone } from '@/components/ui'
import {
  fetchWorkItems,
  patchWorkItem,
  runWiql,
  shortDate,
  teamPath,
  WI_FIELDS,
  wiKey,
  type BacklogLevel,
  type TeamIteration,
  type WorkItem
} from '../lib'

// ---------------------------------------------------------------- Persistência local (por time e nível)

const PREFIX = 'devops-desktop:backlog:'

export function usePersisted<T>(key: string, initial: T): [T, (v: T | ((p: T) => T)) => void] {
  const read = (): T => {
    try {
      const raw = localStorage.getItem(PREFIX + key)
      if (!raw) return initial
      const parsed = JSON.parse(raw)
      return Array.isArray(initial) || typeof initial !== 'object' || initial === null ? (parsed as T) : ({ ...initial, ...parsed } as T)
    } catch {
      return initial
    }
  }
  const [val, setVal] = useState<T>(read)
  const [k, setK] = useState(key)
  if (k !== key) {
    setK(key)
    setVal(read())
  }
  const set = useCallback(
    (v: T | ((p: T) => T)) =>
      setVal((prev) => {
        const next = typeof v === 'function' ? (v as (p: T) => T)(prev) : v
        try {
          localStorage.setItem(PREFIX + key, JSON.stringify(next))
        } catch {
          /* sem armazenamento: vale só nesta sessão */
        }
        return next
      }),
    [key]
  )
  return [val, set]
}

// ---------------------------------------------------------------- Colunas

export interface ColumnDef {
  key: string
  label: string
  width: string
  align?: 'right'
  required?: boolean
}

export const COLUMNS: ColumnDef[] = [
  { key: 'order', label: 'Ordem', width: '60px', align: 'right' },
  { key: 'id', label: 'ID', width: '72px', align: 'right' },
  { key: 'type', label: 'Tipo', width: '130px' },
  { key: 'title', label: 'Título', width: 'minmax(260px,1fr)', required: true },
  { key: 'state', label: 'Estado', width: '130px' },
  { key: 'points', label: 'Esforço / Story Points', width: '84px', align: 'right' },
  { key: 'valueArea', label: 'Área de valor', width: '110px' },
  { key: 'iteration', label: 'Iteração', width: '170px' },
  { key: 'tags', label: 'Tags', width: '160px' },
  { key: 'assigned', label: 'Atribuído a', width: '170px' },
  { key: 'area', label: 'Área', width: '150px' },
  { key: 'priority', label: 'Prioridade', width: '84px', align: 'right' },
  { key: 'changed', label: 'Alterado em', width: '110px' },
  { key: 'created', label: 'Criado em', width: '110px' }
]
/** Colunas padrão do portal: Ordem, Tipo, Título, Estado, Esforço/Story Points, Área de valor, Iteração e Tags. */
export const DEFAULT_COLUMNS = ['order', 'type', 'title', 'state', 'points', 'valueArea', 'iteration', 'tags']

export const colDef = (key: string) => COLUMNS.find((c) => c.key === key)

/** Garante o título e descarta chaves desconhecidas. */
export function sanitizeColumns(keys: string[]): string[] {
  const ok = keys.filter((k, i) => !!colDef(k) && keys.indexOf(k) === i)
  return ok.includes('title') ? ok : ['title', ...ok]
}

// ---------------------------------------------------------------- Opções de exibição e filtros

export interface DisplayOptions {
  parents: boolean
  forecast: boolean
  inProgress: boolean
  completedChildren: boolean
  planning: boolean
  mapping: boolean
  velocity: number
}
export const DEFAULT_OPTIONS: DisplayOptions = {
  parents: false,
  forecast: false,
  inProgress: true,
  completedChildren: false,
  planning: false,
  mapping: false,
  velocity: 20
}

export interface Filters {
  text: string
  types: string[]
  assigned: string[]
  states: string[]
  tags: string[]
  areas: string[]
  iterations: string[]
}
export const NO_FILTERS: Filters = { text: '', types: [], assigned: [], states: [], tags: [], areas: [], iterations: [] }
export const UNASSIGNED = '__none__'

export const filtersActive = (f: Filters) =>
  !!f.text.trim() || f.types.length > 0 || f.assigned.length > 0 || f.states.length > 0 || f.tags.length > 0 || f.areas.length > 0 || f.iterations.length > 0

export const tagsOf = (w: WorkItem): string[] =>
  String(w.fields['System.Tags'] ?? '')
    .split(';')
    .map((t) => t.trim())
    .filter(Boolean)

export const assignedKey = (w: WorkItem): string => {
  const a = w.fields['System.AssignedTo']
  if (!a) return UNASSIGNED
  if (typeof a === 'string') return a.toLowerCase()
  return String(a.uniqueName || a.displayName || UNASSIGNED).toLowerCase()
}
export const assignedLabel = (w: WorkItem): string => {
  const a = w.fields['System.AssignedTo']
  return !a ? 'Não atribuído' : typeof a === 'string' ? a : String(a.displayName ?? a.uniqueName ?? '')
}

export const pointsOf = (w: WorkItem): number => Number(w.fields['Microsoft.VSTS.Scheduling.StoryPoints'] ?? w.fields['Microsoft.VSTS.Scheduling.Effort'] ?? 0) || 0

export function matchesFilters(w: WorkItem, f: Filters): boolean {
  const fl = w.fields
  const t = f.text.trim().toLowerCase()
  if (t) {
    const hay = [String(w.id), fl['System.Title'], fl['System.Tags'], assignedLabel(w), fl['System.State'], fl['System.WorkItemType']].join(' ').toLowerCase()
    if (!hay.includes(t.replace(/^#/, ''))) return false
  }
  if (f.types.length && !f.types.includes(fl['System.WorkItemType'])) return false
  if (f.assigned.length && !f.assigned.includes(assignedKey(w))) return false
  if (f.states.length && !f.states.includes(fl['System.State'])) return false
  if (f.tags.length && !tagsOf(w).some((x) => f.tags.includes(x))) return false
  if (f.areas.length && !f.areas.includes(fl['System.AreaPath'])) return false
  if (f.iterations.length && !f.iterations.includes(fl['System.IterationPath'])) return false
  return true
}

// ---------------------------------------------------------------- Árvore

export type Role = 'parent' | 'item' | 'child'
export interface BNode {
  item: WorkItem
  depth: number
  parent: number | null
  role: Role
  kids: number
  open: boolean
  order?: number
}
export type Row =
  | { kind: 'node'; node: BNode }
  | { kind: 'group'; key: string; label: string; count: number; open: boolean }
  | { kind: 'forecast'; key: string; label: string; dates: string; pts: number }

export interface Tree {
  rows: Row[]
  nodes: BNode[]
  byId: Map<number, BNode>
  toggles: { id: number; depth: number; open: boolean }[]
}

export interface TreeInput {
  items: WorkItem[]
  ancestors: WorkItem[]
  children: WorkItem[]
  opts: DisplayOptions
  filters: Filters
  mineOnly: boolean
  isMine: (w: WorkItem) => boolean
  zone: (w: WorkItem) => Zone
  open: Map<number, boolean>
  iterations: TeamIteration[]
}

const parentOf = (w: WorkItem): number | null => Number(w.fields['System.Parent']) || null
const stackRank = (w: WorkItem) => Number(w.fields['Microsoft.VSTS.Common.StackRank'] ?? w.fields['Microsoft.VSTS.Common.BacklogPriority'] ?? 0) || 0

export function buildTree(inp: TreeInput): Tree {
  const { opts, filters } = inp
  const filtering = filtersActive(filters) || inp.mineOnly
  const inProg = (w: WorkItem) => {
    const z = inp.zone(w)
    return z === 'progress' || z === 'review' || z === 'fail'
  }
  const orderOf = new Map(inp.items.map((w, i) => [w.id, i + 1]))
  const items = inp.items.filter((w) => opts.inProgress || !inProg(w))
  const all = new Map<number, { w: WorkItem; role: Role }>()
  if (opts.parents) for (const a of inp.ancestors) all.set(a.id, { w: a, role: 'parent' })
  for (const w of items) all.set(w.id, { w, role: 'item' })
  const kids = inp.children
    .filter((c) => !all.has(c.id) && (opts.completedChildren || inp.zone(c) !== 'done'))
    .sort((a, b) => stackRank(a) - stackRank(b))
  for (const c of kids) {
    const p = parentOf(c)
    if (p && all.get(p)?.role === 'item') all.set(c.id, { w: c, role: 'child' })
  }

  // Visibilidade com filtros: itens que casam, filhos de itens que casam e os ancestrais deles.
  const hit = new Set<number>()
  if (!filtering) all.forEach((_, id) => hit.add(id))
  else {
    const pred = (w: WorkItem) => (!inp.mineOnly || inp.isMine(w)) && matchesFilters(w, filters)
    for (const [id, e] of all) if (e.role === 'item' && pred(e.w)) hit.add(id)
    for (const [id, e] of all) if (e.role === 'child' && (pred(e.w) || hit.has(parentOf(e.w) ?? -1))) hit.add(id)
    for (const id of [...hit]) {
      let p = parentOf(all.get(id)!.w)
      while (p && all.has(p) && !hit.has(p)) {
        hit.add(p)
        p = parentOf(all.get(p)!.w)
      }
    }
  }

  const childrenOf = new Map<number, number[]>()
  const roots: number[] = []
  const link = (id: number) => {
    const p = parentOf(all.get(id)!.w)
    if (p && all.has(p) && hit.has(p)) {
      const list = childrenOf.get(p) ?? []
      if (list.includes(id)) return
      list.push(id)
      childrenOf.set(p, list)
      link(p)
    } else if (!roots.includes(id)) roots.push(id)
  }
  for (const w of items) if (hit.has(w.id)) link(w.id)
  for (const c of kids) if (all.has(c.id) && hit.has(c.id)) link(c.id)

  const rows: Row[] = []
  const nodes: BNode[] = []
  const toggles: Tree['toggles'] = []
  const velocity = opts.forecast && opts.velocity > 0 ? opts.velocity : 0
  const sprints = inp.iterations
    .filter((i) => i.attributes?.timeFrame !== 'past')
    .sort((a, b) => String(a.attributes?.startDate ?? '').localeCompare(String(b.attributes?.startDate ?? '')))
  const fc: { cur: Extract<Row, { kind: 'forecast' }> | null; acc: number; n: number } = { cur: null, acc: 0, n: 0 }
  const startBlock = () => {
    const s = sprints[fc.n]
    const dates = s?.attributes?.startDate ? `${shortDate(s.attributes.startDate)} – ${shortDate(s.attributes.finishDate)}` : ''
    const r: Extract<Row, { kind: 'forecast' }> = { kind: 'forecast', key: `fc-${fc.n}`, label: s?.name ?? `Sprint +${fc.n + 1}`, dates, pts: 0 }
    rows.push(r)
    fc.cur = r
    fc.n++
    fc.acc = 0
  }
  const walk = (id: number, depth: number, parent: number | null) => {
    const e = all.get(id)!
    const kidIds = childrenOf.get(id) ?? []
    const open = inp.open.get(id) ?? e.role === 'parent'
    const node: BNode = { item: e.w, depth, parent, role: e.role, kids: kidIds.length, open, order: e.role === 'item' ? orderOf.get(id) : undefined }
    if (velocity && e.role === 'item') {
      const pts = pointsOf(e.w)
      if (!fc.cur || (fc.acc > 0 && fc.acc + pts > velocity)) startBlock()
      fc.acc += pts
      fc.cur!.pts += pts
    }
    rows.push({ kind: 'node', node })
    nodes.push(node)
    if (kidIds.length) toggles.push({ id, depth, open })
    if (open) for (const k of kidIds) walk(k, depth + 1, id)
  }
  const orphans: number[] = []
  for (const r of roots) {
    if (opts.parents && all.get(r)!.role === 'item') orphans.push(r)
    else walk(r, 0, null)
  }
  if (opts.parents && orphans.length) {
    const open = inp.open.get(-1) ?? true
    rows.push({ kind: 'group', key: 'orphans', label: 'Itens sem pai', count: orphans.length, open })
    if (open) for (const r of orphans) walk(r, 1, null)
  }
  return { rows, nodes, byId: new Map(nodes.map((n) => [n.item.id, n])), toggles }
}

// ---------------------------------------------------------------- Leitura

const EXTRA_FIELDS = ['Microsoft.VSTS.Common.ValueArea']

/** Pede também os campos opcionais (Área de valor); se o processo não os tiver, cai para o conjunto base. */
export async function fetchRich(org: string, project: string, ids: number[]): Promise<WorkItem[]> {
  if (!ids.length) return []
  try {
    return await fetchWorkItems(org, project, ids, [...WI_FIELDS, ...EXTRA_FIELDS])
  } catch {
    return fetchWorkItems(org, project, ids, WI_FIELDS)
  }
}

export async function fetchBacklogIds(org: string, project: string, team: string, levelId: string): Promise<number[]> {
  const r = await ado<{ workItems?: { target: { id: number } }[] }>({ org, path: `${teamPath(project, team)}/_apis/work/backlogs/${levelId}/workItems` })
  return (r.workItems ?? []).map((w) => w.target.id)
}

async function fetchAncestors(org: string, project: string, items: WorkItem[]): Promise<WorkItem[]> {
  const have = new Map(items.map((w) => [w.id, w]))
  const out: WorkItem[] = []
  let frontier = items
  for (let i = 0; i < 6; i++) {
    const need = [...new Set(frontier.map(parentOf).filter((p): p is number => !!p && !have.has(p)))]
    if (!need.length) break
    const got = await fetchRich(org, project, need)
    for (const g of got) {
      have.set(g.id, g)
      out.push(g)
    }
    frontier = got
  }
  return out
}

async function fetchChildren(org: string, project: string, ids: number[], types: string[]): Promise<WorkItem[]> {
  const targets = new Set<number>()
  for (let i = 0; i < ids.length; i += 400) {
    const list = ids.slice(i, i + 400).join(',')
    const q = `SELECT [System.Id] FROM WorkItemLinks WHERE [Source].[System.Id] IN (${list}) AND [System.Links.LinkType] = 'System.LinkTypes.Hierarchy-Forward' MODE (MustContain)`
    const r = await runWiql(org, project, q, 20000)
    for (const l of r.workItemRelations ?? []) if (l.source && l.target) targets.add(l.target.id)
  }
  const got = await fetchRich(org, project, [...targets])
  return got.filter((w) => types.includes(w.fields['System.WorkItemType']))
}

export function useBacklogData(
  org: string,
  project: string,
  team: string,
  level: BacklogLevel | undefined,
  childTypes: string[],
  wantParents: boolean
) {
  const on = !!level && !!team
  const ids = useQuery({
    queryKey: [...wiKey(org, project), 'backlog-ids', team, level?.id],
    enabled: on,
    queryFn: () => fetchBacklogIds(org, project, team, level!.id)
  })
  const idsKey = ids.data?.join(',')
  const items = useQuery({
    queryKey: [...wiKey(org, project), 'backlog-items', team, level?.id, idsKey],
    enabled: !!ids.data,
    queryFn: () => fetchRich(org, project, ids.data ?? [])
  })
  const ancestors = useQuery({
    queryKey: [...wiKey(org, project), 'backlog-ancestors', team, level?.id, idsKey],
    enabled: wantParents && !!items.data,
    queryFn: () => fetchAncestors(org, project, items.data ?? [])
  })
  const children = useQuery({
    queryKey: [...wiKey(org, project), 'backlog-children', team, level?.id, idsKey, childTypes.join(',')],
    enabled: childTypes.length > 0 && !!items.data && (items.data?.length ?? 0) > 0,
    queryFn: () => fetchChildren(org, project, ids.data ?? [], childTypes)
  })
  return { ids, items, ancestors, children }
}

/** Itens do nível acima (candidatos a pai): Mapeamento e "Mudar pai". */
export function useParentCandidates(org: string, project: string, team: string, above: BacklogLevel | undefined, enabled: boolean) {
  return useQuery({
    queryKey: [...wiKey(org, project), 'backlog-parent-candidates', team, above?.id],
    enabled: enabled && !!above && !!team,
    queryFn: async () => fetchRich(org, project, await fetchBacklogIds(org, project, team, above!.id))
  })
}

export interface TeamSettings {
  backlogIteration?: { path?: string }
  defaultIteration?: { path?: string } | null
}
export function useTeamSettings(org: string, project: string, team: string) {
  return useQuery({
    queryKey: [org, project, 'wi-team-settings', team],
    enabled: !!org && !!project && !!team,
    queryFn: () => ado<TeamSettings>({ org, path: `${teamPath(project, team)}/_apis/work/teamsettings` })
  })
}

export interface Repo {
  id: string
  name: string
  defaultBranch?: string
  project: { id: string; name: string }
}
export function useRepos(org: string, project: string, enabled: boolean) {
  return useQuery({
    queryKey: [org, project, 'wi-repos'],
    enabled: enabled && !!org && !!project,
    staleTime: 60_000,
    queryFn: () => adoList<Repo>({ org, path: `${seg(project)}/_apis/git/repositories` })
  })
}

// ---------------------------------------------------------------- Escrita

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))

export interface ReorderBody {
  ids: number[]
  parentId?: number
  previousId?: number
  nextId?: number
}
export const reorderItems = (org: string, project: string, team: string, body: ReorderBody) =>
  ado({ org, path: `${teamPath(project, team)}/_apis/work/workitemsorder`, method: 'PATCH', body })

/** Troca (ou remove, com null) o pai de um item pelo link Hierarchy-Reverse. */
export async function setParent(org: string, project: string, id: number, parentId: number | null) {
  const wi = await ado<WorkItem>({ org, path: `${seg(project)}/_apis/wit/workitems/${id}`, query: { $expand: 'relations' } })
  const idx = (wi.relations ?? []).findIndex((r) => r.rel === 'System.LinkTypes.Hierarchy-Reverse')
  const ops: any[] = []
  if (idx >= 0) ops.push({ op: 'remove', path: `/relations/${idx}` })
  if (parentId) ops.push({ op: 'add', path: '/relations/-', value: { rel: 'System.LinkTypes.Hierarchy-Reverse', url: `https://dev.azure.com/${org}/_apis/wit/workItems/${parentId}` } })
  if (!ops.length) return
  await patchWorkItem(org, project, id, ops)
}

export async function createWorkItem(
  org: string,
  project: string,
  o: { type: string; title: string; area?: string; iteration?: string; parentId?: number }
): Promise<number> {
  const ops: any[] = [{ op: 'add', path: '/fields/System.Title', value: o.title }]
  if (o.area) ops.push({ op: 'add', path: '/fields/System.AreaPath', value: o.area })
  if (o.iteration) ops.push({ op: 'add', path: '/fields/System.IterationPath', value: o.iteration })
  if (o.parentId) ops.push({ op: 'add', path: '/relations/-', value: { rel: 'System.LinkTypes.Hierarchy-Reverse', url: `https://dev.azure.com/${org}/_apis/wit/workItems/${o.parentId}` } })
  const wi = await ado<{ id: number }>({
    org,
    path: `${seg(project)}/_apis/wit/workitems/$${seg(o.type)}`,
    method: 'POST',
    contentType: 'application/json-patch+json',
    body: ops
  })
  return wi.id
}

export const deleteWorkItem = (org: string, project: string, id: number) => ado({ org, path: `${seg(project)}/_apis/wit/workitems/${id}`, method: 'DELETE' })

/** Cria a branch a partir da base e a vincula ao work item (link ArtifactLink "Branch"). */
export async function createBranch(org: string, project: string, repo: Repo, base: string, name: string, workItemId: number) {
  const refs = await adoList<{ name: string; objectId: string }>({
    org,
    path: `${seg(project)}/_apis/git/repositories/${repo.id}/refs`,
    query: { filter: `heads/${base}` }
  })
  const from = refs.find((r) => r.name === `refs/heads/${base}`)
  if (!from) throw new Error(`Branch base "${base}" não encontrada em ${repo.name}.`)
  await ado({
    org,
    path: `${seg(project)}/_apis/git/repositories/${repo.id}/refs`,
    method: 'POST',
    body: [{ name: `refs/heads/${name}`, oldObjectId: '0000000000000000000000000000000000000000', newObjectId: from.objectId }]
  })
  await patchWorkItem(org, project, workItemId, [
    {
      op: 'add',
      path: '/relations/-',
      value: { rel: 'ArtifactLink', url: `vstfs:///Git/Ref/${repo.project.id}%2F${repo.id}%2FGB${encodeURIComponent(encodeURIComponent(name))}`, attributes: { name: 'Branch' } }
    }
  ])
}

export async function searchPeople(org: string, query: string): Promise<{ id: string; displayName: string; uniqueName: string }[]> {
  const res = await ado<{
    results?: { identities?: { localId?: string | null; originId?: string; displayName?: string; signInAddress?: string; mail?: string; entityId?: string }[] }[]
  }>({
    org,
    path: '_apis/IdentityPicker/Identities',
    method: 'POST',
    apiVersion: '7.1-preview.1',
    body: { query, identityTypes: ['user'], operationScopes: ['ims', 'source'], options: { MinResults: 5, MaxResults: 20 }, properties: ['DisplayName', 'Mail', 'SignInAddress'] }
  })
  const seen = new Set<string>()
  const out: { id: string; displayName: string; uniqueName: string }[] = []
  for (const i of res.results?.[0]?.identities ?? []) {
    const uniqueName = i.signInAddress || i.mail || ''
    if (!i.displayName || !uniqueName || seen.has(uniqueName.toLowerCase())) continue
    seen.add(uniqueName.toLowerCase())
    out.push({ id: i.localId ?? i.originId ?? i.entityId ?? uniqueName, displayName: i.displayName, uniqueName })
  }
  return out
}

/** Executa a ação em cada item; junta os erros em uma mensagem só. */
export async function eachItem<T>(list: T[], fn: (x: T) => Promise<unknown>): Promise<void> {
  const errors: string[] = []
  for (const x of list) {
    try {
      await fn(x)
    } catch (e) {
      errors.push(msg(e))
    }
  }
  if (errors.length) throw new Error(errors.join(' | '))
}
export { msg as errMsg }
