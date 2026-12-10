import { ado, adoRaw, seg, type Project } from '@/lib/api'

export interface UserEntitlement {
  id: string
  user?: { displayName: string; mailAddress?: string; principalName?: string; subjectKind?: string; originId?: string }
  accessLevel?: { accountLicenseType?: string; status?: string; licensingSource?: string }
  lastAccessedDate?: string
  dateCreated?: string
  projectEntitlements?: ProjectEntitlement[]
}

export interface ProjectEntitlement {
  projectRef?: { id?: string; name?: string }
  group?: { groupType?: string; displayName?: string }
  assignmentSource?: string
}

export interface LicenseSummaryItem {
  licenseName?: string
  accountLicenseType?: string
  assigned?: number
  available?: number
  total?: number
}

export interface GroupEntitlement {
  id: string
  group?: { displayName?: string; originId?: string; principalName?: string; subjectKind?: string }
  licenseRule?: { accountLicenseType?: string; licensingSource?: string }
  projectEntitlements?: ProjectEntitlement[]
  members?: { displayName?: string }[]
}

export const neverAccessed = (date?: string) => !date || new Date(date).getFullYear() < 2000

export async function fetchAllUsers(org: string): Promise<UserEntitlement[]> {
  const out: UserEntitlement[] = []
  let token: string | undefined
  for (let i = 0; i < 20; i++) {
    const { data } = await adoRaw<{ items?: UserEntitlement[]; value?: UserEntitlement[]; continuationToken?: string }>({
      org,
      host: 'vsaex',
      path: '_apis/userentitlements',
      query: { $top: 200, continuationToken: token }
    })
    out.push(...(data.items ?? data.value ?? []))
    const next = data.continuationToken
    if (!next) break
    token = next
  }
  return out
}

export async function fetchLicenseSummary(org: string): Promise<LicenseSummaryItem[]> {
  const data = await ado<{ licenses?: LicenseSummaryItem[]; value?: LicenseSummaryItem[] }>({
    org,
    host: 'vsaex',
    path: '_apis/userentitlementsummary',
    apiVersion: '7.1-preview.3'
  })
  return data.licenses ?? data.value ?? []
}

const asList = <T,>(data: { value?: T[]; items?: T[]; groupEntitlements?: T[] } | T[] | null | undefined): T[] => {
  if (!data) return []
  if (Array.isArray(data)) return data
  return data.value ?? data.items ?? data.groupEntitlements ?? []
}

export async function fetchGroupRules(org: string): Promise<GroupEntitlement[]> {
  const data = await ado<{ value?: GroupEntitlement[]; items?: GroupEntitlement[]; groupEntitlements?: GroupEntitlement[] }>({
    org,
    host: 'vsaex',
    path: '_apis/groupentitlements',
    apiVersion: '7.1-preview.1'
  })
  return asList(data)
}

export interface IdentityHit {
  id: string
  providerDisplayName?: string
  properties?: Record<string, { $value?: string } | string>
}

export async function searchGroups(org: string, filter: string): Promise<IdentityHit[]> {
  const data = await ado<{ value?: IdentityHit[] }>({
    org,
    host: 'vssps',
    path: '_apis/identities',
    query: { searchFilter: 'General', filterValue: filter, queryMembership: 'None' }
  })
  return (data.value ?? []).filter((identity) => identity.providerDisplayName)
}

export function userPatch(org: string, id: string, body: unknown, query?: Record<string, string | boolean>) {
  return ado({
    org,
    host: 'vsaex',
    method: 'PATCH',
    path: `_apis/userentitlements/${seg(id)}`,
    apiVersion: '7.1-preview.3',
    contentType: 'application/json-patch+json',
    query,
    body
  })
}

export function projectEntitlement(project: Project, groupType: string): ProjectEntitlement {
  return {
    projectRef: { id: project.id, name: project.name },
    group: { groupType, displayName: project.name },
    assignmentSource: 'unknown'
  }
}
