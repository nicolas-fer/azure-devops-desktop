export type Kind = 'code' | 'workitem' | 'package'

export interface Facet {
  name: string
  id: string
  resultCount: number
}

export type Facets = Record<string, Facet[]>

export interface SearchResponse {
  count: number
  results: Record<string, unknown>[]
  facets?: Facets
}

export interface CodeMatch {
  charOffset: number
  length: number
  line?: number
  column?: number
  type?: string
}

export interface CodeResult {
  fileName: string
  path: string
  matches?: {
    content?: CodeMatch[]
    fileName?: CodeMatch[]
  }
  project: { name: string }
  repository: { name: string; id: string }
  versions?: { branchName?: string; changeId?: string }[]
}

export interface WorkItemResult {
  project: { name: string }
  fields: Record<string, string>
  hits?: { highlights: string[] }[]
}

export interface PackageResult {
  id: string
  name: string
  normalizedName?: string
  protocolType: string
  description?: string
  url?: string
  feeds: { id: string; name: string; viewId?: string; viewName?: string }[]
  versions?: {
    id: string
    version: string
    isLatest?: boolean
    isListed?: boolean
    storageId?: string
    views?: { id: string; name: string }[]
  }[]
  hits?: { fieldReferenceName?: string; highlights: string[] }[]
}
