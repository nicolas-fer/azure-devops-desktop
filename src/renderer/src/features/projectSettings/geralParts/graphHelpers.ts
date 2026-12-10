import { useQuery } from '@tanstack/react-query'
import { ado, seg } from '@/lib/api'

export const GRAPH = { host: 'vssps' as const, apiVersion: '7.1-preview.1' }

export interface GraphGroup {
  displayName: string
  principalName?: string
  description?: string
  descriptor: string
  origin?: string
  originId?: string
}

export interface GraphMembership {
  memberDescriptor: string
  containerDescriptor: string
}

export interface GraphSubject {
  displayName: string
  principalName?: string
  subjectKind?: string
  mailAddress?: string | null
  descriptor?: string
  origin?: string
  originId?: string
}

export function useProjectScopeDescriptor(org: string, projectId?: string) {
  return useQuery({
    queryKey: ['ps', org, 'graph-descriptor', projectId],
    enabled: !!org && !!projectId,
    queryFn: async () => {
      const d = await ado<{ value: string }>({ ...GRAPH, org, path: `_apis/graph/descriptors/${seg(projectId!)}` })
      return d.value
    }
  })
}

export function useGraphDescriptor(org: string, storageKey?: string) {
  return useQuery({
    queryKey: ['ps', org, 'graph-descriptor', storageKey],
    enabled: !!org && !!storageKey,
    queryFn: async () => {
      const d = await ado<{ value: string }>({ ...GRAPH, org, path: `_apis/graph/descriptors/${seg(storageKey!)}` })
      return d.value
    }
  })
}

export function useProjectGroups(org: string, scope?: string) {
  return useQuery({
    queryKey: ['ps', org, 'graph-groups', scope],
    enabled: !!org && !!scope,
    queryFn: async () => {
      const d = await ado<{ value: GraphGroup[] }>({ ...GRAPH, org, path: '_apis/graph/groups', query: { scopeDescriptor: scope } })
      return d.value ?? []
    }
  })
}

export async function lookupSubjects(org: string, descriptors: string[]): Promise<GraphSubject[]> {
  if (descriptors.length === 0) return []
  const unique = Array.from(new Set(descriptors))
  const lookup = await ado<{ value: Record<string, GraphSubject | null> }>({
    ...GRAPH,
    org,
    method: 'POST',
    path: '_apis/graph/subjectlookup',
    body: { lookupKeys: unique.map((descriptor) => ({ descriptor })) }
  })
  return unique
    .map((d): GraphSubject | null => {
      const s = lookup.value?.[d]
      return s ? { ...s, descriptor: s.descriptor ?? d } : null
    })
    .filter((s): s is GraphSubject => !!s)
}

export async function fetchMemberships(org: string, descriptor: string, direction: 'down' | 'up'): Promise<GraphSubject[]> {
  const m = await ado<{ value: GraphMembership[] }>({
    ...GRAPH,
    org,
    path: `_apis/graph/memberships/${seg(descriptor)}`,
    query: { direction }
  })
  const list = m.value ?? []
  const targetDescriptors = list.map((x) => (direction === 'down' ? x.memberDescriptor : x.containerDescriptor))
  return lookupSubjects(org, targetDescriptors)
}

export async function searchGraphSubjects(org: string, query: string, subjectKind: ('User' | 'Group')[] = ['User', 'Group']): Promise<GraphSubject[]> {
  const res = await ado<{ value: GraphSubject[] }>({
    ...GRAPH,
    org,
    method: 'POST',
    path: '_apis/graph/subjectquery',
    body: { query: query.trim(), subjectKind }
  })
  return res.value ?? []
}

export async function addMembership(org: string, subjectDescriptor: string, containerDescriptor: string) {
  return ado({
    ...GRAPH,
    org,
    method: 'PUT',
    path: `_apis/graph/memberships/${seg(subjectDescriptor)}/${seg(containerDescriptor)}`
  })
}

export async function removeMembership(org: string, subjectDescriptor: string, containerDescriptor: string) {
  return ado({
    ...GRAPH,
    org,
    method: 'DELETE',
    path: `_apis/graph/memberships/${seg(subjectDescriptor)}/${seg(containerDescriptor)}`
  })
}
