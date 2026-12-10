import { sq } from '../lib'

export type QueryType = 'flat' | 'oneHop' | 'tree'
export type Logic = 'AND' | 'OR'

export interface Clause {
  id: string
  logic: Logic
  field: string
  op: string
  value: string
  indent: number
}
export interface SortSpec {
  field: string
  dir: 'asc' | 'desc'
}
export interface QueryDef {
  type: QueryType
  allProjects: boolean
  clauses: Clause[]
  linkClauses: Clause[]
  linkTypes: string[]
  mode: string
  columns: string[]
  sort: SortSpec[]
}
export interface FieldInfo {
  referenceName: string
  name: string
  type: string
  usage?: string
  isQueryable?: boolean
  isIdentity?: boolean
  supportedOperations?: { referenceName: string; name: string }[]
}

let counter = 0
export const cid = () => 'c' + ++counter

export const DEFAULT_COLUMNS = ['System.Id', 'System.WorkItemType', 'System.Title', 'System.AssignedTo', 'System.State', 'System.Tags']
export const DEFAULT_LINK = 'System.LinkTypes.Hierarchy-Forward'

export const QUERY_TYPES: { key: QueryType; label: string }[] = [
  { key: 'flat', label: 'Lista simples' },
  { key: 'oneHop', label: 'Work items e links diretos' },
  { key: 'tree', label: 'Árvore de work items' }
]
export const MODES: Record<QueryType, { key: string; label: string }[]> = {
  flat: [],
  oneHop: [
    { key: 'MustContain', label: 'Somente work items com links correspondentes' },
    { key: 'MayContain', label: 'Todos os work items, com ou sem links correspondentes' },
    { key: 'DoesNotContain', label: 'Somente work items sem links correspondentes' }
  ],
  tree: [
    { key: 'Recursive', label: 'Itens pai e filhos que correspondem aos filtros' },
    { key: 'ReturnMatchingChildren', label: 'Retornar só os filhos que correspondem' }
  ]
}
export const MACROS = ['@Me', '@Today', '@Today - 7', '@Today - 30', '@CurrentIteration', '@Project']
export const BASE_OPS = ['=', '<>', '>', '<', '>=', '<=', 'Contains', 'Does Not Contain', 'In', 'Not In', 'Under', 'Not Under', 'Was Ever']

export const newClause = (over: Partial<Clause> = {}): Clause => ({ id: cid(), logic: 'AND', field: 'System.WorkItemType', op: '=', value: '', indent: 0, ...over })

export const newDef = (type: QueryType = 'flat'): QueryDef => ({
  type,
  allProjects: false,
  clauses: [newClause({ field: 'System.State', op: '<>', value: 'Removed' })],
  linkClauses: [],
  linkTypes: type === 'tree' ? [DEFAULT_LINK] : [],
  mode: MODES[type][0]?.key ?? '',
  columns: [...DEFAULT_COLUMNS],
  sort: [{ field: 'System.ChangedDate', dir: 'desc' }]
})

const NUMERIC = new Set(['integer', 'double', 'picklistInteger', 'picklistDouble'])

export function wiqlValue(raw: string, f?: FieldInfo): string {
  const v = raw.trim()
  if (v.startsWith('@')) return v
  if (f && NUMERIC.has(f.type) && /^-?\d+(\.\d+)?$/.test(v)) return v
  if (f?.type === 'boolean' && /^(true|false)$/i.test(v)) return v.toLowerCase()
  return "'" + sq(raw) + "'"
}

export function clauseWiql(c: Clause, fields: Map<string, FieldInfo>, prefix = ''): string | null {
  if (!c.field || !c.op) return null
  const f = fields.get(c.field)
  const fld = prefix + '[' + c.field + ']'
  let op = c.op.trim()
  if (/\[field\]/i.test(op)) {
    op = op.replace(/\s*\[field\]/i, '').trim()
    return c.value.trim() ? fld + ' ' + op + ' [' + c.value.trim() + ']' : null
  }
  if (/^(not )?in$/i.test(op)) {
    const vals = c.value.split(';').map((s) => s.trim()).filter(Boolean)
    return fld + ' ' + op + ' (' + (vals.length ? vals.map((v) => wiqlValue(v, f)).join(', ') : "''") + ')'
  }
  return fld + ' ' + op + ' ' + wiqlValue(c.value, f)
}

export function buildClauses(list: Clause[], fields: Map<string, FieldInfo>, prefix = ''): string {
  const items = list.map((c) => ({ c, text: clauseWiql(c, fields, prefix) })).filter((x) => x.text !== null) as { c: Clause; text: string }[]
  let i = 0
  const parse = (level: number): string => {
    const parts: { logic: Logic; text: string }[] = []
    while (i < items.length) {
      const it = items[i]
      if (it.c.indent < level) break
      if (it.c.indent > level) {
        const logic = it.c.logic
        parts.push({ logic, text: '(' + parse(level + 1) + ')' })
      } else {
        parts.push({ logic: it.c.logic, text: it.text })
        i++
      }
    }
    return parts.map((p, k) => (k ? ' ' + p.logic + ' ' : '') + p.text).join('')
  }
  let out = ''
  while (i < items.length) {
    const before = i
    const piece = parse(0)
    out += (out ? ' AND ' : '') + piece
    if (i === before) i++
  }
  return out
}

const hasTopOr = (list: Clause[]) => list.some((c, k) => k > 0 && c.indent === 0 && c.logic === 'OR')

export function buildWiql(def: QueryDef, fields: Map<string, FieldInfo>): string {
  const cols = def.columns.length ? def.columns : DEFAULT_COLUMNS
  const select = 'SELECT ' + cols.map((c) => '[' + c + ']').join(', ')
  const order = def.sort.length ? '\nORDER BY ' + def.sort.map((s) => '[' + s.field + ']' + (s.dir === 'desc' ? ' DESC' : ' ASC')).join(', ') : ''
  const dummy = '[System.WorkItemType] <> \'\''
  const block = (list: Clause[], prefix: string) => {
    const parts: string[] = []
    if (!def.allProjects) parts.push(prefix + '[System.TeamProject] = @project')
    const body = buildClauses(list, fields, prefix)
    if (body) parts.push(hasTopOr(list) && parts.length ? '(' + body + ')' : body)
    if (!parts.length) parts.push(prefix + dummy)
    return parts.join(' AND ')
  }
  if (def.type === 'flat') {
    return select + '\nFROM WorkItems\nWHERE ' + block(def.clauses, '') + order
  }
  const linkTypes = def.type === 'tree' ? [def.linkTypes[0] ?? DEFAULT_LINK] : def.linkTypes
  const linkBlock = linkTypes.length ? '\n  AND (' + linkTypes.map((l) => "[System.Links.LinkType] = '" + sq(l) + "'").join(' OR ') + ')' : ''
  const mode = def.mode || MODES[def.type][0]?.key
  return select + '\nFROM WorkItemLinks\nWHERE (' + block(def.clauses, 'Source.') + ')' + linkBlock + '\n  AND (' + block(def.linkClauses, 'Target.') + ')' + order + (mode ? '\nMODE (' + mode + ')' : '')
}

/* ---------- parser WIQL -> QueryDef ---------- */

type Cond = { kind: 'cond'; prefix: '' | 'Source' | 'Target'; field: string; op: string; value: string }
type Group = { kind: 'group'; items: Item[] }
interface Item {
  logic: Logic
  node: Cond | Group
}

const OPS = [
  'NOT\\s+IN\\s+GROUP', 'IN\\s+GROUP', 'NOT\\s+IN', 'IN', 'NOT\\s+UNDER', 'UNDER', 'DOES\\s+NOT\\s+CONTAIN\\s+WORDS', 'NOT\\s+CONTAINS\\s+WORDS', 'CONTAINS\\s+WORDS',
  'DOES\\s+NOT\\s+CONTAIN', 'NOT\\s+CONTAINS', 'CONTAINS', 'NOT\\s+EVER', 'WAS\\s+EVER', 'EVER', '>=', '<=', '<>', '=', '>', '<'
]
const OP_RE = new RegExp('^(' + OPS.join('|') + ')(?![A-Za-z])', 'i')

const canonOp = (s: string) => {
  const t = s.trim().replace(/\s+/g, ' ')
  if (/^[<>=]/.test(t)) return t
  const w = t.toLowerCase().split(' ').map((x) => x[0].toUpperCase() + x.slice(1)).join(' ')
  return w === 'Not Contains' ? 'Does Not Contain' : w === 'Not Contains Words' ? 'Does Not Contain Words' : w
}

function parseWhere(src: string): Item[] {
  let p = 0
  const ws = () => {
    while (p < src.length && /\s/.test(src[p])) p++
  }
  const readString = (): string => {
    const q = src[p++]
    let out = ''
    while (p < src.length) {
      if (src[p] === q) {
        if (src[p + 1] === q) {
          out += q
          p += 2
          continue
        }
        p++
        return out
      }
      out += src[p++]
    }
    throw new Error('string')
  }
  const readValue = (): string => {
    ws()
    const ch = src[p]
    if (ch === "'" || ch === '"') return readString()
    const m = /^(@\w+(\s*\([^)]*\))?(\s*[+-]\s*\d+)?|-?\d+(\.\d+)?|true|false)/i.exec(src.slice(p))
    if (!m) throw new Error('value')
    p += m[0].length
    return m[0].replace(/\s+/g, ' ')
  }
  const parseList = (): Item[] => {
    const items: Item[] = []
    let first = true
    for (;;) {
      ws()
      if (p >= src.length || src[p] === ')') break
      let logic: Logic = 'AND'
      if (!first) {
        const m = /^(AND|OR)\b/i.exec(src.slice(p))
        if (!m) throw new Error('logic')
        logic = m[1].toUpperCase() as Logic
        p += m[0].length
        ws()
      }
      first = false
      if (src[p] === '(') {
        p++
        const inner = parseList()
        ws()
        if (src[p] !== ')') throw new Error('paren')
        p++
        items.push({ logic, node: { kind: 'group', items: inner } })
        continue
      }
      let prefix: '' | 'Source' | 'Target' = ''
      const pm = /^(Source|Target)\./i.exec(src.slice(p))
      if (pm) {
        prefix = pm[1][0].toUpperCase() === 'S' ? 'Source' : 'Target'
        p += pm[0].length
      }
      let field = ''
      if (src[p] === '[') {
        const e = src.indexOf(']', p)
        if (e < 0) throw new Error('field')
        field = src.slice(p + 1, e)
        p = e + 1
      } else {
        const m = /^[\w.]+/.exec(src.slice(p))
        if (!m) throw new Error('field')
        field = m[0]
        p += m[0].length
      }
      ws()
      const om = OP_RE.exec(src.slice(p))
      if (!om) throw new Error('op')
      let op = canonOp(om[1])
      p += om[0].length
      ws()
      let value = ''
      if (src[p] === '(') {
        p++
        const vals: string[] = []
        for (;;) {
          ws()
          vals.push(readValue())
          ws()
          if (src[p] === ',') {
            p++
            continue
          }
          if (src[p] === ')') {
            p++
            break
          }
          throw new Error('list')
        }
        value = vals.join(';')
      } else if (src[p] === '[') {
        const e = src.indexOf(']', p)
        if (e < 0) throw new Error('field')
        value = src.slice(p + 1, e)
        p = e + 1
        op = op + ' [Field]'
      } else value = readValue()
      items.push({ logic, node: { kind: 'cond', prefix, field, op, value } })
    }
    return items
  }
  const items = parseList()
  ws()
  if (p < src.length) throw new Error('trailing')
  return items
}

function flatten(items: Item[], indent: number, out: Clause[], lead?: Logic) {
  items.forEach((it, k) => {
    const logic = k === 0 && lead ? lead : it.logic
    if (it.node.kind === 'cond') out.push({ id: cid(), logic, indent, field: it.node.field, op: it.node.op, value: it.node.value })
    else flatten(it.node.items, indent + 1, out, logic)
  })
}

const isProj = (it: Item) => it.node.kind === 'cond' && it.node.field.toLowerCase() === 'system.teamproject' && it.node.op === '=' && /^@project$/i.test(it.node.value)

function stripProject(items: Item[]): { items: Item[]; all: boolean } {
  let all = true
  let rest = items
  if (rest.length && isProj(rest[0])) {
    all = false
    rest = rest.slice(1)
  }
  if (rest.length === 1 && rest[0].node.kind === 'group') rest = rest[0].node.items
  return { items: rest, all }
}

const isDummy = (c: Clause) => c.field === 'System.WorkItemType' && c.op === '<>' && c.value === ''

/** Converte um WIQL em definição do editor visual; devolve null quando o texto usa algo que o editor não representa. */
export function parseWiql(text: string): QueryDef | null {
  try {
    const m = /^\s*SELECT\s+([\s\S]*?)\s+FROM\s+(WorkItems|WorkItemLinks)\b\s*(?:WHERE\s+([\s\S]*?))?\s*(?:ORDER\s+BY\s+([\s\S]*?))?\s*(?:MODE\s*\(\s*(\w+)\s*\))?\s*;?\s*$/i.exec(text)
    if (!m) return null
    const columns = m[1].split(',').map((s) => s.trim().replace(/^\[|\]$/g, '')).filter(Boolean)
    const sort: SortSpec[] = (m[4] ?? '').split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
      const mm = /^\[?([^\]\s]+)\]?(?:\s+(ASC|DESC))?$/i.exec(s)
      if (!mm) throw new Error('order')
      return { field: mm[1], dir: (mm[2] ?? 'asc').toLowerCase() as 'asc' | 'desc' }
    })
    const items = m[3] ? parseWhere(m[3]) : []
    const def: QueryDef = { type: 'flat', allProjects: true, clauses: [], linkClauses: [], linkTypes: [], mode: '', columns: columns.length ? columns : [...DEFAULT_COLUMNS], sort }
    if (m[2].toLowerCase() === 'workitems') {
      const s = stripProject(items)
      def.allProjects = s.all
      flatten(s.items, 0, def.clauses)
      def.clauses = def.clauses.filter((c) => !isDummy(c))
      return def
    }
    const mode = m[5] ?? ''
    def.type = mode === 'Recursive' || mode === 'ReturnMatchingChildren' ? 'tree' : 'oneHop'
    def.mode = mode || MODES[def.type][0].key
    let allProj = true
    for (const it of items) {
      const inner = it.node.kind === 'group' ? it.node.items : [it]
      const leaves = (list: Item[]): Cond[] => list.flatMap((x) => (x.node.kind === 'cond' ? [x.node] : leaves(x.node.items)))
      const first = leaves(inner)[0]
      if (!first) continue
      if (first.prefix === 'Source' || first.prefix === 'Target') {
        const s = stripProject(inner.map((x) => ({ ...x, node: x.node })))
        const prefixed = (list: Item[]): Item[] => list.map((x) => (x.node.kind === 'cond' ? { ...x, node: { ...x.node, prefix: '' as const } } : { ...x, node: { kind: 'group' as const, items: prefixed(x.node.items) } }))
        if (s.all === false) allProj = false
        const out: Clause[] = []
        flatten(prefixed(s.items), 0, out)
        if (first.prefix === 'Source') def.clauses = out.filter((c) => !isDummy(c))
        else def.linkClauses = out.filter((c) => !isDummy(c))
      } else if (first.field.toLowerCase() === 'system.links.linktype') {
        const out: Clause[] = []
        flatten(inner, 0, out)
        def.linkTypes = out.map((c) => c.value).filter(Boolean)
      } else return null
    }
    def.allProjects = allProj
    return def
  } catch {
    return null
  }
}

/* ---------- utilitários ---------- */

export const flattenClauseOps = (f?: FieldInfo): string[] => {
  const ops = f?.supportedOperations?.map((o) => o.name).filter(Boolean)
  return ops && ops.length ? ops : BASE_OPS
}

export const csvEscape = (v: unknown) => {
  const s = v === null || v === undefined ? '' : String(v)
  return /[",\n\r;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}

export function downloadText(name: string, text: string, mime = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob(['﻿' + text], { type: mime }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/* ---------- gráficos salvos localmente ---------- */

export type ChartType = 'pie' | 'bar' | 'column' | 'stacked' | 'pivot'
export interface ChartDef {
  id: string
  title: string
  type: ChartType
  groupBy: string
  stackBy?: string
  agg: 'count' | 'sum'
  sumField?: string
}
export const chartKey = (org: string, project: string, queryId: string | null) => 'devops-desktop:boards:graficos:' + org + '/' + project + ':' + (queryId ?? 'novo')
export function readCharts(k: string): ChartDef[] {
  try {
    const v = JSON.parse(localStorage.getItem(k) ?? '[]')
    return Array.isArray(v) ? v : []
  } catch {
    return []
  }
}
export function writeCharts(k: string, v: ChartDef[]) {
  try {
    localStorage.setItem(k, JSON.stringify(v))
  } catch {
    /* sem armazenamento */
  }
}

export const DEFAULT_WIQL = buildWiql(newDef(), new Map())
