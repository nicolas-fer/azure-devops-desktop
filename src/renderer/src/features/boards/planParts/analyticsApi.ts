import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ado, adoList, seg, type IdentityRef } from '@/lib/api'

export type AnalyticsViewVisibility = 'Private' | 'Shared'
export type AnalyticsHistoryType = 'rolling' | 'range' | 'all' | 'none'
export type AnalyticsGranularity = 'daily' | 'weekly' | 'monthly'

export interface AnalyticsFieldFilter {
  fieldName: string
  operator: string
  value: string
}

export interface AnalyticsViewDefinition {
  workItems?: {
    teams?: string[]
    backlog?: string
    workItemTypes?: string[]
    fieldFilters?: AnalyticsFieldFilter[]
  }
  fields?: {
    mode?: 'default' | 'custom'
    selected?: string[]
  }
  history?: {
    type?: AnalyticsHistoryType
    rollingDays?: number
    startDate?: string
    endDate?: string
    granularity?: AnalyticsGranularity
  }
}

export interface AnalyticsView {
  id: string
  name: string
  description?: string
  viewType?: 'workItems' | string
  visibility?: AnalyticsViewVisibility
  isDefault?: boolean
  isFavorite?: boolean
  createdBy?: IdentityRef
  lastModifiedBy?: IdentityRef
  lastModifiedDate?: string
  definition?: AnalyticsViewDefinition
}

export interface AnalyticsViewPayload {
  name: string
  description?: string
  viewType: 'workItems'
  visibility: AnalyticsViewVisibility
  definition: AnalyticsViewDefinition
}

export const ANALYTICS_DEFAULT_FIELDS = [
  'System.Id',
  'System.Title',
  'System.WorkItemType',
  'System.State',
  'System.AssignedTo',
  'System.AreaPath',
  'System.IterationPath',
  'System.ChangedDate'
]

export const ANALYTICS_AVAILABLE_FIELDS = [
  { referenceName: 'System.Id', label: 'ID' },
  { referenceName: 'System.Title', label: 'Título' },
  { referenceName: 'System.WorkItemType', label: 'Tipo de Work Item' },
  { referenceName: 'System.State', label: 'Estado' },
  { referenceName: 'System.AssignedTo', label: 'Atribuído a' },
  { referenceName: 'System.AreaPath', label: 'Área' },
  { referenceName: 'System.IterationPath', label: 'Iteração' },
  { referenceName: 'System.Tags', label: 'Tags' },
  { referenceName: 'System.CreatedDate', label: 'Data de criação' },
  { referenceName: 'System.ChangedDate', label: 'Data de alteração' },
  { referenceName: 'Microsoft.VSTS.Common.Priority', label: 'Prioridade' },
  { referenceName: 'Microsoft.VSTS.Scheduling.StoryPoints', label: 'Story Points' },
  { referenceName: 'Microsoft.VSTS.Scheduling.Effort', label: 'Esforço' },
  { referenceName: 'Microsoft.VSTS.Scheduling.CompletedWork', label: 'Trabalho concluído' },
  { referenceName: 'Microsoft.VSTS.Scheduling.RemainingWork', label: 'Trabalho restante' }
]

export const analyticsKey = (org: string, project: string) => [org, project, 'analytics-views'] as const

export function useAnalyticsViews(org: string, project: string) {
  return useQuery({
    queryKey: analyticsKey(org, project),
    enabled: !!org && !!project,
    retry: false,
    queryFn: () =>
      adoList<AnalyticsView>({
        org,
        host: 'analytics',
        path: `${seg(project)}/_apis/Analytics/Views`,
        apiVersion: '7.1-preview.1'
      })
  })
}

export function useCreateAnalyticsView(org: string, project: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (payload: AnalyticsViewPayload) =>
      ado<AnalyticsView>({
        org,
        host: 'analytics',
        path: `${seg(project)}/_apis/Analytics/Views`,
        method: 'POST',
        apiVersion: '7.1-preview.1',
        body: payload
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: analyticsKey(org, project) })
  })
}

export function useUpdateAnalyticsView(org: string, project: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: AnalyticsViewPayload }) =>
      ado<AnalyticsView>({
        org,
        host: 'analytics',
        path: `${seg(project)}/_apis/Analytics/Views/${id}`,
        method: 'PUT',
        apiVersion: '7.1-preview.1',
        body: payload
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: analyticsKey(org, project) })
  })
}

export function useDeleteAnalyticsView(org: string, project: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (viewId: string) =>
      ado<void>({
        org,
        host: 'analytics',
        path: `${seg(project)}/_apis/Analytics/Views/${viewId}`,
        method: 'DELETE',
        apiVersion: '7.1-preview.1'
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: analyticsKey(org, project) })
  })
}

export function useAnalyticsFavorites(org: string, project: string) {
  const storageKey = `devops-desktop:boards:analytics-favs:${org}/${project}`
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
