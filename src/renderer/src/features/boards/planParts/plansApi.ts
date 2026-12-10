import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ado, adoList, seg, type IdentityRef } from '@/lib/api'
import { asIdentity } from '../lib'

export interface TeamBacklogMapping {
  teamId: string
  categoryReferenceName: string
}

export interface PlanFilterClause {
  fieldName: string
  operator: string
  value: string
  logicalOperator?: 'AND' | 'OR'
}

export interface PlanMarker {
  date: string
  label: string
  color: string
}

export interface CardAdditionalField {
  referenceName: string
  displayName?: string
  showEmptyFields?: boolean
}

export interface PlanCardFields {
  showId?: boolean
  showAssignedTo?: boolean
  showState?: boolean
  showTags?: boolean
  assignedToDisplayFormat?: 'avatarOnly' | 'fullName' | 'avatarAndFullName'
  additionalFields?: CardAdditionalField[]
}

export interface CardStyleRule {
  name: string
  isEnabled: boolean
  settings?: {
    'background-color'?: string
    'title-color'?: string
  }
  clauses?: PlanFilterClause[]
}

export interface TagStyleRule {
  name: string
  isEnabled: boolean
  settings?: {
    'background-color'?: string
  }
}

export interface DeliveryViewProperties {
  teamBacklogMappings: TeamBacklogMapping[]
  criteria?: PlanFilterClause[]
  markers?: PlanMarker[]
  cardSettings?: {
    fields?: PlanCardFields
  }
  cardStyleSettings?: CardStyleRule[]
  tagStyleSettings?: TagStyleRule[]
}

export interface DeliveryPlan {
  id: string
  revision?: number
  name: string
  description?: string
  type: 'deliveryTimelineView'
  createdByIdentity?: IdentityRef
  createdDate?: string
  modifiedByIdentity?: IdentityRef
  modifiedDate?: string
  lastAccessed?: string
  properties?: DeliveryViewProperties
}

export interface TimelineIterationData {
  id: string
  name: string
  path: string
  startDate?: string
  finishDate?: string
  workItems?: unknown[][]
  partiallyPagedWorkItems?: unknown[][]
  status?: { type: string; message?: string }
}

export interface TimelineTeamData {
  id: string
  name: string
  projectId?: string
  orderByField?: string
  fieldReferenceNames?: string[]
  iterations: TimelineIterationData[]
  isExpanded?: boolean
  backlog?: {
    categoryReferenceName?: string
    pluralName?: string
    workItemTypes?: string[]
    workItemStates?: string[]
  }
  status?: { type: string; message?: string }
}

export interface DeliveryTimelineData {
  id: string
  revision: number
  startDate: string
  endDate: string
  maxExpandedTeams?: number
  teams: TimelineTeamData[]
  criteriaStatus?: { type: string; message?: string }
}

export interface ParsedTimelineItem {
  id: number
  title: string
  workItemType: string
  state: string
  assignedTo: IdentityRef | null
  tags: string[]
  fields: Record<string, unknown>
}

export const DEFAULT_CARD_FIELDS: PlanCardFields = {
  showId: true,
  showAssignedTo: true,
  showState: true,
  showTags: true,
  assignedToDisplayFormat: 'avatarAndFullName',
  additionalFields: []
}

export const BACKLOG_LEVEL_FALLBACKS = [
  { id: 'Microsoft.EpicCategory', name: 'Epics' },
  { id: 'Microsoft.FeatureCategory', name: 'Features' },
  { id: 'Microsoft.RequirementCategory', name: 'Stories' }
]

export const PLAN_FIELD_OPTIONS = [
  { referenceName: 'System.WorkItemType', label: 'Tipo de Work Item' },
  { referenceName: 'System.State', label: 'Estado' },
  { referenceName: 'System.AssignedTo', label: 'Atribuído a' },
  { referenceName: 'System.Tags', label: 'Tags' },
  { referenceName: 'System.AreaPath', label: 'Área' },
  { referenceName: 'System.Title', label: 'Título' },
  { referenceName: 'Microsoft.VSTS.Common.Priority', label: 'Prioridade' },
  { referenceName: 'Microsoft.VSTS.Scheduling.StoryPoints', label: 'Story Points' },
  { referenceName: 'Microsoft.VSTS.Scheduling.Effort', label: 'Esforço' }
]

export const PLAN_OPERATOR_OPTIONS = ['=', '<>', '>', '<', '>=', '<=', 'Contains', 'Does Not Contain']

export const plansKey = (org: string, project: string) => [org, project, 'delivery-plans'] as const

export function useDeliveryPlans(org: string, project: string) {
  return useQuery({
    queryKey: plansKey(org, project),
    enabled: !!org && !!project,
    queryFn: () => adoList<DeliveryPlan>({ org, path: `${seg(project)}/_apis/work/plans` })
  })
}

export function useDeliveryPlan(org: string, project: string, planId?: string) {
  return useQuery({
    queryKey: [...plansKey(org, project), planId],
    enabled: !!org && !!project && !!planId,
    queryFn: () => ado<DeliveryPlan>({ org, path: `${seg(project)}/_apis/work/plans/${planId}` })
  })
}

export function useDeliveryTimeline(org: string, project: string, planId?: string, startDate?: string, endDate?: string) {
  return useQuery({
    queryKey: [...plansKey(org, project), planId, 'timeline', startDate, endDate],
    enabled: !!org && !!project && !!planId && !!startDate && !!endDate,
    queryFn: () =>
      ado<DeliveryTimelineData>({
        org,
        path: `${seg(project)}/_apis/work/plans/${planId}/deliverytimeline`,
        query: { startDate, endDate }
      })
  })
}

export function useCreatePlan(org: string, project: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (payload: { name: string; description?: string; properties: DeliveryViewProperties }) =>
      ado<DeliveryPlan>({
        org,
        path: `${seg(project)}/_apis/work/plans`,
        method: 'POST',
        body: {
          name: payload.name,
          description: payload.description ?? '',
          type: 'deliveryTimelineView',
          properties: payload.properties
        }
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: plansKey(org, project) })
  })
}

export function useUpdatePlan(org: string, project: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (payload: { id: string; revision: number; name: string; description?: string; properties: DeliveryViewProperties }) =>
      ado<DeliveryPlan>({
        org,
        path: `${seg(project)}/_apis/work/plans/${payload.id}`,
        method: 'PUT',
        body: {
          revision: payload.revision,
          name: payload.name,
          description: payload.description ?? '',
          type: 'deliveryTimelineView',
          properties: payload.properties
        }
      }),
    onSuccess: (updated) => {
      qc.invalidateQueries({ queryKey: plansKey(org, project) })
      qc.invalidateQueries({ queryKey: [...plansKey(org, project), updated.id] })
    }
  })
}

export function useDeletePlan(org: string, project: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (planId: string) =>
      ado<void>({
        org,
        path: `${seg(project)}/_apis/work/plans/${planId}`,
        method: 'DELETE'
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: plansKey(org, project) })
  })
}

export function usePlanFavorites(org: string, project: string) {
  const storageKey = `devops-desktop:boards:plan-favs:${org}/${project}`
  const [favs, setFavs] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    } catch {
      return []
    }
  })

  const favSet = useMemo(() => new Set(favs), [favs])

  const toggle = (id: string) => {
    setFavs((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      try {
        localStorage.setItem(storageKey, JSON.stringify(next))
      } catch {
        return next
      }
      return next
    })
  }

  return { favSet, toggle }
}

export function parseTimelineItem(row: unknown, fieldReferenceNames: string[] = []): ParsedTimelineItem | null {
  if (!row) return null
  const fields: Record<string, unknown> = {}

  if (Array.isArray(row)) {
    fieldReferenceNames.forEach((ref, i) => {
      fields[ref] = row[i]
    })
  } else if (typeof row === 'object') {
    const obj = row as Record<string, unknown>
    if (obj.fields && typeof obj.fields === 'object') {
      Object.assign(fields, obj.fields)
    } else {
      Object.assign(fields, obj)
    }
  }

  const id = Number(fields['System.Id'] ?? fields['id'] ?? 0)
  if (!id) return null

  const rawTags = String(fields['System.Tags'] ?? '')
  const tags = rawTags
    .split(';')
    .map((t) => t.trim())
    .filter(Boolean)

  return {
    id,
    title: String(fields['System.Title'] ?? ''),
    workItemType: String(fields['System.WorkItemType'] ?? ''),
    state: String(fields['System.State'] ?? ''),
    assignedTo: asIdentity(fields['System.AssignedTo']),
    tags,
    fields
  }
}

export function matchesClauses(fields: Record<string, unknown>, clauses?: PlanFilterClause[]): boolean {
  if (!clauses?.length) return true
  return clauses.every((c) => {
    if (!c.fieldName) return true
    const raw = fields[c.fieldName]
    const actual =
      raw && typeof raw === 'object' && 'displayName' in raw
        ? String((raw as { displayName?: string }).displayName ?? '')
        : String(raw ?? '')
    const expected = c.value ?? ''
    const a = actual.toLowerCase()
    const b = expected.toLowerCase()
    switch (c.operator) {
      case '=':
        return a === b
      case '<>':
        return a !== b
      case 'Contains':
        return a.includes(b)
      case 'Does Not Contain':
        return !a.includes(b)
      case '>':
        return Number(actual) > Number(expected)
      case '<':
        return Number(actual) < Number(expected)
      case '>=':
        return Number(actual) >= Number(expected)
      case '<=':
        return Number(actual) <= Number(expected)
      default:
        return true
    }
  })
}
