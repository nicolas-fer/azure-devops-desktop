import { useQuery } from '@tanstack/react-query'
import { adoList, ado, seg } from '@/lib/api'
import { wiKey, type WiState } from '../lib'
import type { FieldInfo } from './model'

export interface QNode {
  id: string
  name: string
  path: string
  isFolder?: boolean
  hasChildren?: boolean
  wiql?: string
  lastModifiedDate?: string
  children?: QNode[]
}

export function useFieldsInfo(org: string, project: string) {
  const q = useQuery({
    queryKey: [...wiKey(org, project), 'q-fields'],
    staleTime: 10 * 60_000,
    queryFn: async () => (await adoList<FieldInfo>({ org, path: seg(project) + '/_apis/wit/fields' })).filter((f) => f.isQueryable !== false && f.usage !== 'workItemLink')
  })
  const list = [...(q.data ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  const map = new Map((q.data ?? []).map((f) => [f.referenceName, f] as const))
  return { list, map, query: q }
}

export interface RelType {
  referenceName: string
  name: string
  attributes?: { usage?: string; topology?: string }
}
export function useRelationTypes(org: string) {
  return useQuery({
    queryKey: ['wi-relation-types', org],
    staleTime: 30 * 60_000,
    queryFn: async () => (await adoList<RelType>({ org, path: '_apis/wit/workitemrelationtypes' })).filter((r) => r.attributes?.usage === 'workItemLink')
  })
}

interface TypeInfo {
  name: string
  states?: { name: string }[]
}
export function useTypeInfo(org: string, project: string) {
  const q = useQuery({
    queryKey: [...wiKey(org, project), 'q-types'],
    staleTime: 10 * 60_000,
    queryFn: () => adoList<TypeInfo>({ org, path: seg(project) + '/_apis/wit/workitemtypes' })
  })
  const types = (q.data ?? []).map((t) => t.name)
  const states = [...new Set((q.data ?? []).flatMap((t) => (t.states ?? []).map((s) => s.name)))]
  const statesOf = (type: string): WiState[] => (q.data?.find((t) => t.name === type)?.states ?? []).map((s) => ({ name: s.name, category: '' }))
  return { types, states, statesOf }
}

interface ClassNode {
  name: string
  children?: ClassNode[]
}
export function useClassPaths(org: string, project: string, kind: 'Areas' | 'Iterations') {
  return useQuery({
    queryKey: [...wiKey(org, project), 'q-class', kind],
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const root = await ado<ClassNode>({ org, path: seg(project) + '/_apis/wit/classificationnodes/' + kind, query: { $depth: 10 } })
      const out: string[] = []
      const walk = (n: ClassNode, base: string) => {
        const p = base ? base + '\\' + n.name : n.name
        out.push(p)
        n.children?.forEach((c) => walk(c, p))
      }
      walk({ ...root, name: project }, '')
      return out
    }
  })
}

export function usePeople(org: string, project: string) {
  return useQuery({
    queryKey: [...wiKey(org, project), 'q-people'],
    staleTime: 10 * 60_000,
    queryFn: async () => {
      type Member = { identity?: { displayName?: string } }
      const teams = await adoList<{ id: string }>({ org, path: '_apis/projects/' + seg(project) + '/teams', query: { $top: 50 } })
      const lists = await Promise.all(teams.slice(0, 20).map((t) => adoList<Member>({ org, path: '_apis/projects/' + seg(project) + '/teams/' + t.id + '/members' }).catch(() => [] as Member[])))
      return [...new Set(lists.flat().map((m) => m.identity?.displayName ?? '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'))
    }
  })
}

/** Carrega todas as queries (Meus / Compartilhados) em profundidade. */
export async function loadQueryTree(org: string, project: string): Promise<QNode[]> {
  const roots = await adoList<QNode>({ org, path: seg(project) + '/_apis/wit/queries', query: { $depth: 2, $expand: 'all' } })
  const fill = async (n: QNode, level: number): Promise<QNode> => {
    let node = n
    if (node.isFolder && node.hasChildren && !node.children && level < 6) {
      try {
        node = await ado<QNode>({ org, path: seg(project) + '/_apis/wit/queries/' + node.id, query: { $depth: 2, $expand: 'all' } })
      } catch {
        return n
      }
    }
    if (node.children?.length) node = { ...node, children: await Promise.all(node.children.map((c) => fill(c, level + 1))) }
    return node
  }
  return Promise.all(roots.map((r) => fill(r, 0)))
}

export const queryTreeKey = (org: string, project: string) => [...wiKey(org, project), 'query-tree-all']
export function useQueryTree(org: string, project: string) {
  return useQuery({ queryKey: queryTreeKey(org, project), queryFn: () => loadQueryTree(org, project) })
}

export interface FlatQuery extends QNode {
  folder: string
}
export function flattenTree(nodes: QNode[], folders = false): FlatQuery[] {
  const out: FlatQuery[] = []
  const walk = (n: QNode, parent: string) => {
    if (n.isFolder) {
      if (folders) out.push({ ...n, folder: parent })
      n.children?.forEach((c) => walk(c, n.path || n.name))
    } else out.push({ ...n, folder: parent })
  }
  nodes.forEach((n) => walk(n, ''))
  return out
}
