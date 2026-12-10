// Dados e mutações da feature Artifacts (Azure Artifacts: feeds, pacotes, lixeira e configurações do feed).
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { ado, adoList, seg } from '@/lib/api'

export const FEED_API = '7.1-preview.1'

export type ProtocolGroup = 'nuget' | 'npm' | 'maven' | 'pypi' | 'upack' | 'cargo' | 'other'

export const PROTOCOL_LABEL: Record<ProtocolGroup, string> = {
  nuget: 'NuGet',
  npm: 'npm',
  maven: 'Maven',
  pypi: 'Python',
  upack: 'Universal',
  cargo: 'Cargo',
  other: 'Outro'
}

export const KNOWN_PROTOCOLS: ProtocolGroup[] = ['nuget', 'npm', 'maven', 'pypi', 'upack', 'cargo']

/** Normaliza o protocolType do ADO (NuGet, Npm, Maven, PyPi, Upack, Cargo...) para um grupo conhecido. */
export function protocolGroup(p?: string | null): ProtocolGroup {
  const s = (p ?? '').toLowerCase()
  if (s === 'nuget') return 'nuget'
  if (s === 'npm') return 'npm'
  if (s === 'maven') return 'maven'
  if (s === 'pypi') return 'pypi'
  if (s === 'upack') return 'upack'
  if (s === 'cargo') return 'cargo'
  return 'other'
}

export interface FeedUpstream {
  id?: string
  name: string
  protocol: string
  location?: string
  displayLocation?: string
  upstreamSourceType?: string
  status?: string
  internalUpstreamCollectionId?: string
  internalUpstreamProjectId?: string
  internalUpstreamFeedId?: string
  internalUpstreamViewId?: string
}

export interface FeedRaw {
  id: string
  name: string
  description?: string
  url: string
  defaultViewId?: string
  upstreamEnabled?: boolean
  hideDeletedPackageVersions?: boolean
  badgesEnabled?: boolean
  upstreamSources?: FeedUpstream[]
  project?: { id: string; name?: string }
  capabilities?: Record<string, unknown>
}

/** Feed com escopo calculado: 'org' (organização) ou 'project' (projeto). */
export interface Feed extends FeedRaw {
  scope: { kind: 'org' } | { kind: 'project'; project: string }
}

export interface FeedView {
  id: string
  name: string
  type: string
  visibility?: string
}

export interface VersionView {
  id: string
  name: string
  type?: string
}

export interface PackageDependency {
  packageName: string
  group?: string
  versionRange?: string
}

export interface PackageVersion {
  id: string
  version: string
  normalizedVersion: string
  isLatest: boolean
  isListed: boolean
  isDeleted?: boolean
  publishDate: string
  deletedDate?: string
  scheduledPermanentDeleteDate?: string
  packageDescription?: string
  description?: string
  summary?: string
  author?: string
  tags?: string[]
  views: VersionView[]
  dependencies?: PackageDependency[]
  sourceChain?: { name?: string; feedName?: string; location?: string; id?: string }[]
  directUpstreamSourceId?: string
  protocolMetadata?: { schemaVersion?: string; data?: Record<string, unknown> | null }
  url?: string
}

export interface FeedPackage {
  id: string
  name: string
  normalizedName: string
  protocolType: string
  url: string
  versions: PackageVersion[]
}

export interface FeedPermission {
  role: string
  identityDescriptor: string
  identityId?: string
  displayName: string | null
  isInheritedRole: boolean
}

export interface RetentionPolicy {
  countLimit?: number | null
  daysToKeepRecentlyDownloadedPackages?: number | null
}

export interface PackageMetric {
  packageId: string
  downloadCount?: number
  downloadUniqueUsers?: number
  lastDownloaded?: string
}

export interface ProvenanceInfo {
  provenance?: { provenanceSource?: string; publisherIdentity?: unknown; data?: Record<string, string> | null } | null
}

const PAGE = 100

/** Prefixo de projeto nas rotas de feed/pacote (feed de projeto exige {project}/). */
export function scopePrefix(feed: Feed | undefined): string {
  return feed && feed.scope.kind === 'project' ? seg(feed.scope.project) + '/' : ''
}

/** Nome de projeto usado nas URLs de registro (vazio para feed de organização). */
export function scopeProject(feed: Feed | undefined): string | undefined {
  return feed && feed.scope.kind === 'project' ? feed.scope.project : undefined
}

export const errMsg = (e: unknown): string => (e instanceof Error ? e.message : String(e))

/** Invalida tudo que a feature Artifacts guarda em cache. */
export function invalidateArtifacts(qc: QueryClient) {
  return qc.invalidateQueries({ predicate: (q) => q.queryKey.includes('artifacts') })
}

// ---------------------------------------------------------------- Feeds

/** Lista feeds da organização e do projeto atual (rótulo de escopo calculado). */
export function useFeeds(org: string, project: string) {
  return useQuery({
    queryKey: [org, project, 'artifacts', 'feeds'],
    enabled: !!org,
    queryFn: async (): Promise<Feed[]> => {
      const [orgFeeds, projFeeds] = await Promise.all([
        adoList<FeedRaw>({ host: 'feeds', org, path: '_apis/packaging/feeds', apiVersion: FEED_API }),
        project
          ? adoList<FeedRaw>({ host: 'feeds', org, path: seg(project) + '/_apis/packaging/feeds', apiVersion: FEED_API })
          : Promise.resolve([] as FeedRaw[])
      ])
      const projIds = new Set(projFeeds.map((f) => f.id))
      const merged = new Map<string, Feed>()
      for (const f of orgFeeds) {
        merged.set(f.id, { ...f, scope: projIds.has(f.id) ? { kind: 'project', project } : { kind: 'org' } })
      }
      for (const f of projFeeds) {
        if (!merged.has(f.id)) merged.set(f.id, { ...f, scope: { kind: 'project', project } })
      }
      return [...merged.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
    }
  })
}

/** Upstreams públicos oferecidos ao criar um feed ("incluir pacotes de fontes públicas"). */
export const PUBLIC_UPSTREAMS: FeedUpstream[] = [
  { name: 'npmjs', protocol: 'npm', location: 'https://registry.npmjs.org/', upstreamSourceType: 'public' },
  { name: 'NuGet Gallery', protocol: 'nuget', location: 'https://api.nuget.org/v3/index.json', upstreamSourceType: 'public' },
  { name: 'PyPI', protocol: 'PyPI', location: 'https://pypi.org/', upstreamSourceType: 'public' },
  { name: 'Maven Central', protocol: 'maven', location: 'https://repo.maven.apache.org/maven2/', upstreamSourceType: 'public' },
  { name: 'Google Maven Repository', protocol: 'maven', location: 'https://maven.google.com/', upstreamSourceType: 'public' },
  { name: 'Gradle Plugins', protocol: 'maven', location: 'https://plugins.gradle.org/m2/', upstreamSourceType: 'public' },
  { name: 'JitPack', protocol: 'maven', location: 'https://jitpack.io/', upstreamSourceType: 'public' },
  { name: 'crates.io', protocol: 'Cargo', location: 'https://index.crates.io/', upstreamSourceType: 'public' }
]

export type FeedVisibility = 'organization' | 'private'

export interface CreateFeedInput {
  name: string
  description?: string
  visibility: FeedVisibility
  includePublic: boolean
  /** Projeto do feed; vazio = feed da organização. */
  project: string
}

/** Cria um feed (POST) e aplica a visibilidade na visão padrão (@Local). */
export function useCreateFeed(org: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (input: CreateFeedInput) => {
      const prefix = input.project ? seg(input.project) + '/' : ''
      const created = await ado<FeedRaw>({
        host: 'feeds',
        org,
        path: prefix + '_apis/packaging/feeds',
        method: 'POST',
        apiVersion: FEED_API,
        body: {
          name: input.name.trim(),
          description: input.description?.trim() || undefined,
          hideDeletedPackageVersions: true,
          upstreamEnabled: input.includePublic,
          upstreamSources: input.includePublic ? PUBLIC_UPSTREAMS : []
        }
      })
      let visibilityError: string | null = null
      try {
        const views = await adoList<FeedView>({ host: 'feeds', org, path: prefix + '_apis/packaging/feeds/' + created.id + '/views', apiVersion: FEED_API })
        const local = views.find((v) => v.id === created.defaultViewId) ?? views.find((v) => v.name === 'Local') ?? views[0]
        if (local) {
          await ado({
            host: 'feeds',
            org,
            path: prefix + '_apis/packaging/feeds/' + created.id + '/views/' + local.id,
            method: 'PATCH',
            apiVersion: FEED_API,
            body: { visibility: input.visibility }
          })
        }
      } catch (e) {
        visibilityError = errMsg(e)
      }
      return { feed: created, project: input.project, visibilityError }
    },
    onSettled: () => {
      invalidateArtifacts(qc)
    }
  })
}

export interface FeedPatch {
  name?: string
  description?: string
  hideDeletedPackageVersions?: boolean
  upstreamEnabled?: boolean
  upstreamSources?: FeedUpstream[]
  defaultViewId?: string
}

/** Atualiza o feed (PATCH): nome, descrição, versões excluídas, upstreams e visão padrão. */
export function useUpdateFeed(org: string, feed: Feed | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (patch: FeedPatch) => {
      if (!feed) throw new Error('Feed não selecionado')
      return ado<FeedRaw>({
        host: 'feeds',
        org,
        path: scopePrefix(feed) + '_apis/packaging/feeds/' + feed.id,
        method: 'PATCH',
        apiVersion: FEED_API,
        body: patch
      })
    },
    onSettled: () => {
      invalidateArtifacts(qc)
    }
  })
}

/** Exclui o feed (vai para a lixeira de feeds da organização). */
export function useDeleteFeed(org: string, feed: Feed | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      if (!feed) throw new Error('Feed não selecionado')
      return ado({ host: 'feeds', org, path: scopePrefix(feed) + '_apis/packaging/feeds/' + feed.id, method: 'DELETE', apiVersion: FEED_API })
    },
    onSettled: () => {
      invalidateArtifacts(qc)
    }
  })
}

export function useFeedRetention(org: string, feed: Feed | undefined) {
  return useQuery({
    queryKey: [org, feed?.id, 'artifacts', 'retention'],
    enabled: !!org && !!feed,
    retry: false,
    queryFn: () => ado<RetentionPolicy | null>({ host: 'feeds', org, path: scopePrefix(feed) + '_apis/packaging/Feeds/' + feed!.id + '/retentionpolicies', apiVersion: FEED_API })
  })
}

export function useSaveRetention(org: string, feed: Feed | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (policy: { countLimit: number; daysToKeepRecentlyDownloadedPackages: number }) => {
      if (!feed) throw new Error('Feed não selecionado')
      return ado<RetentionPolicy>({
        host: 'feeds',
        org,
        path: scopePrefix(feed) + '_apis/packaging/Feeds/' + feed.id + '/retentionpolicies',
        method: 'PUT',
        apiVersion: FEED_API,
        body: policy
      })
    },
    onSettled: () => {
      invalidateArtifacts(qc)
    }
  })
}

// ---------------------------------------------------------------- Views

/** Views de um feed (@Local, @Prerelease, @Release). */
export function useFeedViews(org: string, feed: Feed | undefined) {
  return useQuery({
    queryKey: [org, feed?.id, 'artifacts', 'views'],
    enabled: !!org && !!feed,
    queryFn: () => adoList<FeedView>({ host: 'feeds', org, path: scopePrefix(feed) + '_apis/packaging/feeds/' + feed!.id + '/views', apiVersion: FEED_API })
  })
}

export type ViewAction =
  | { kind: 'create'; name: string; visibility: string }
  | { kind: 'visibility'; id: string; visibility: string }
  | { kind: 'delete'; id: string }

export function useViewAction(org: string, feed: Feed | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (a: ViewAction) => {
      if (!feed) throw new Error('Feed não selecionado')
      const base = scopePrefix(feed) + '_apis/packaging/feeds/' + feed.id + '/views'
      if (a.kind === 'create') {
        return ado({ host: 'feeds', org, path: base, method: 'POST', apiVersion: FEED_API, body: { name: a.name.trim(), type: 'release', visibility: a.visibility } })
      }
      if (a.kind === 'visibility') {
        return ado({ host: 'feeds', org, path: base + '/' + seg(a.id), method: 'PATCH', apiVersion: FEED_API, body: { visibility: a.visibility } })
      }
      return ado({ host: 'feeds', org, path: base + '/' + seg(a.id), method: 'DELETE', apiVersion: FEED_API })
    },
    onSettled: () => {
      invalidateArtifacts(qc)
    }
  })
}

// ---------------------------------------------------------------- Permissões

export const ROLE_LABEL: Record<string, string> = {
  reader: 'Leitor',
  collaborator: 'Colaborador',
  contributor: 'Contribuidor',
  administrator: 'Proprietário'
}
export const ASSIGNABLE_ROLES = ['reader', 'collaborator', 'contributor', 'administrator'] as const

export function useFeedPermissions(org: string, feed: Feed | undefined) {
  return useQuery({
    queryKey: [org, feed?.id, 'artifacts', 'permissions'],
    enabled: !!org && !!feed,
    queryFn: () => adoList<FeedPermission>({ host: 'feeds', org, path: scopePrefix(feed) + '_apis/packaging/feeds/' + feed!.id + '/permissions', apiVersion: FEED_API })
  })
}

export interface IdentityHit {
  id: string
  descriptor: string
  providerDisplayName?: string
  customDisplayName?: string
  isContainer?: boolean
}

/** Procura usuários e grupos para dar permissão (API de identidades da organização). */
export function useIdentitySearch(org: string, text: string) {
  return useQuery({
    queryKey: [org, 'artifacts', 'identities', text],
    enabled: !!org && text.trim().length >= 2,
    queryFn: () =>
      adoList<IdentityHit>({
        host: 'vssps',
        org,
        path: '_apis/identities',
        apiVersion: '7.1',
        query: { searchFilter: 'General', filterValue: text.trim(), queryMembership: 'None' }
      })
  })
}

/** Define (ou remove, com role "none") a permissão de uma identidade no feed. */
export function useSetPermission(org: string, feed: Feed | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (p: { identityDescriptor: string; identityId?: string; displayName?: string | null; role: string }) => {
      if (!feed) throw new Error('Feed não selecionado')
      return ado({
        host: 'feeds',
        org,
        path: scopePrefix(feed) + '_apis/packaging/feeds/' + feed.id + '/permissions',
        method: 'PATCH',
        apiVersion: FEED_API,
        body: [{ identityDescriptor: p.identityDescriptor, identityId: p.identityId, displayName: p.displayName ?? undefined, role: p.role }]
      })
    },
    onSettled: () => {
      invalidateArtifacts(qc)
    }
  })
}

// ---------------------------------------------------------------- Pacotes

export interface PackageFilters {
  q?: string
  proto?: ProtocolGroup | 'todos'
}

/** Pacotes do feed, paginados por $skip. A palavra-chave e o tipo vão para o servidor. */
export function usePackages(org: string, feed: Feed | undefined, filters: PackageFilters = {}) {
  const q = filters.q?.trim() || undefined
  const proto = filters.proto && filters.proto !== 'todos' ? filters.proto : undefined
  return useInfiniteQuery({
    queryKey: [org, feed?.id, 'artifacts', 'packages', q ?? '', proto ?? ''],
    enabled: !!org && !!feed,
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      adoList<FeedPackage>({
        host: 'feeds',
        org,
        path: scopePrefix(feed) + '_apis/packaging/Feeds/' + feed!.id + '/packages',
        apiVersion: FEED_API,
        query: { includeDescription: true, $top: PAGE, $skip: pageParam, packageNameQuery: q, protocolType: proto ? PROTO_QUERY[proto] : undefined }
      }),
    getNextPageParam: (last, all) => (last.length === PAGE ? all.length * PAGE : undefined)
  })
}

const PROTO_QUERY: Record<ProtocolGroup, string> = {
  nuget: 'NuGet',
  npm: 'Npm',
  maven: 'Maven',
  pypi: 'PyPi',
  upack: 'UPack',
  cargo: 'Cargo',
  other: ''
}

/** Downloads e usuários por pacote (lote). Falha sem derrubar a lista. */
export function usePackageMetrics(org: string, feed: Feed | undefined, ids: string[]) {
  const key = ids.join(',')
  return useQuery({
    queryKey: [org, feed?.id, 'artifacts', 'metrics', key],
    enabled: !!org && !!feed && ids.length > 0,
    retry: false,
    staleTime: 60_000,
    queryFn: async () => {
      const out = new Map<string, PackageMetric>()
      for (let i = 0; i < ids.length; i += 100) {
        const res = await ado<{ value?: PackageMetric[] }>({
          host: 'feeds',
          org,
          path: scopePrefix(feed) + '_apis/packaging/Feeds/' + feed!.id + '/packagemetricsbatch',
          method: 'POST',
          apiVersion: FEED_API,
          body: { packageIds: ids.slice(i, i + 100) }
        })
        for (const m of res?.value ?? []) out.set(m.packageId, m)
      }
      return out
    }
  })
}

/** Versões de um pacote (com views, dependências e origem). */
export function usePackageVersions(org: string, feed: Feed | undefined, pkgId: string | null) {
  return useQuery({
    queryKey: [org, feed?.id, 'artifacts', 'versions', pkgId],
    enabled: !!org && !!feed && !!pkgId,
    queryFn: () =>
      adoList<PackageVersion>({
        host: 'feeds',
        org,
        path: scopePrefix(feed) + '_apis/packaging/Feeds/' + feed!.id + '/Packages/' + pkgId + '/versions',
        apiVersion: FEED_API,
        query: { $top: 100 }
      })
  })
}

/** Um pacote pelo id (para abrir o detalhe direto pela URL). */
export function usePackage(org: string, feed: Feed | undefined, pkgId: string | null) {
  return useQuery({
    queryKey: [org, feed?.id, 'artifacts', 'package', pkgId],
    enabled: !!org && !!feed && !!pkgId,
    queryFn: () =>
      ado<FeedPackage>({
        host: 'feeds',
        org,
        path: scopePrefix(feed) + '_apis/packaging/Feeds/' + feed!.id + '/packages/' + pkgId,
        apiVersion: FEED_API,
        query: { includeDescription: true }
      })
  })
}

/** Detalhe completo de uma versão (descrição, autores, tags, metadados do protocolo). */
export function useVersionDetail(org: string, feed: Feed | undefined, pkgId: string | null, versionId: string | null) {
  return useQuery({
    queryKey: [org, feed?.id, 'artifacts', 'version-detail', pkgId, versionId],
    enabled: !!org && !!feed && !!pkgId && !!versionId,
    retry: false,
    queryFn: () =>
      ado<PackageVersion>({
        host: 'feeds',
        org,
        path: scopePrefix(feed) + '_apis/packaging/Feeds/' + feed!.id + '/Packages/' + pkgId + '/versions/' + versionId,
        apiVersion: FEED_API
      })
  })
}

/** Proveniência (repositório, commit e build) de uma versão. */
export function useProvenance(org: string, feed: Feed | undefined, pkgId: string | null, versionId: string | null) {
  return useQuery({
    queryKey: [org, feed?.id, 'artifacts', 'provenance', pkgId, versionId],
    enabled: !!org && !!feed && !!pkgId && !!versionId,
    retry: false,
    queryFn: () =>
      ado<ProvenanceInfo>({
        host: 'feeds',
        org,
        path: scopePrefix(feed) + '_apis/packaging/Feeds/' + feed!.id + '/Packages/' + pkgId + '/Versions/' + versionId + '/provenance',
        apiVersion: FEED_API
      })
  })
}

/** Downloads e usuários de uma versão. */
export function useVersionMetrics(org: string, feed: Feed | undefined, pkgId: string | null, versionId: string | null) {
  return useQuery({
    queryKey: [org, feed?.id, 'artifacts', 'version-metrics', pkgId, versionId],
    enabled: !!org && !!feed && !!pkgId && !!versionId,
    retry: false,
    queryFn: async () => {
      const res = await ado<{ value?: { packageVersionId?: string; downloadCount?: number; downloadUniqueUsers?: number; lastDownloaded?: string }[] }>({
        host: 'feeds',
        org,
        path: scopePrefix(feed) + '_apis/packaging/Feeds/' + feed!.id + '/Packages/' + pkgId + '/versionmetricsbatch',
        method: 'POST',
        apiVersion: FEED_API,
        body: { packageVersionIds: [versionId] }
      })
      return res?.value?.[0] ?? null
    }
  })
}

// ---------------------------------------------------------------- Ações de versão (host pkgs)

/** O que cada protocolo aceita por versão na API REST de pacotes. */
export interface ProtocolCaps {
  promote: boolean
  /** "listar": Deslistar/Listar; "yank": Yank/Desfazer (PyPI); null: não suporta. */
  list: 'listar' | 'yank' | null
  deprecate: boolean
  /** Yank de Cargo (API do registro). */
  cargoYank: boolean
  delete: boolean
  /** "api": baixa pela API; "portal": abre o portal. */
  download: 'api' | 'portal' | null
}

export const PROTOCOL_CAPS: Record<ProtocolGroup, ProtocolCaps> = {
  nuget: { promote: true, list: 'listar', deprecate: false, cargoYank: false, delete: true, download: 'api' },
  npm: { promote: true, list: null, deprecate: true, cargoYank: false, delete: true, download: 'portal' },
  maven: { promote: true, list: null, deprecate: false, cargoYank: false, delete: true, download: 'portal' },
  pypi: { promote: true, list: 'yank', deprecate: false, cargoYank: false, delete: true, download: 'portal' },
  upack: { promote: true, list: 'listar', deprecate: false, cargoYank: false, delete: true, download: 'portal' },
  cargo: { promote: true, list: null, deprecate: false, cargoYank: true, delete: true, download: 'portal' },
  other: { promote: false, list: null, deprecate: false, cargoYank: false, delete: false, download: null }
}

/** Caminho (relativo ao feed) de uma versão no registro do protocolo; recycle usa as rotas da lixeira. */
export function versionPath(feed: Feed, pkg: { name: string; protocolType: string }, version: string, recycle = false): string {
  const g = protocolGroup(pkg.protocolType)
  const base = scopePrefix(feed) + '_apis/packaging/feeds/' + feed.id + '/'
  const bin = recycle ? 'RecycleBin/' : ''
  const v = seg(version)
  switch (g) {
    case 'nuget':
      return base + 'nuget/' + bin + 'packages/' + seg(pkg.name) + '/versions/' + v
    case 'npm': {
      const m = /^@([^/]+)\/(.+)$/.exec(pkg.name)
      return m
        ? base + 'npm/' + bin + seg(m[1]!) + '/' + seg(m[2]!) + '/versions/' + v
        : base + 'npm/' + bin + 'packages/' + seg(pkg.name) + '/versions/' + v
    }
    case 'pypi':
      return base + 'pypi/' + bin + 'packages/' + seg(pkg.name) + '/versions/' + v
    case 'upack':
      return base + 'upack/' + bin + 'packages/' + seg(pkg.name) + '/versions/' + v
    case 'cargo':
      return base + 'cargo/' + bin + 'packages/' + seg(pkg.name) + '/versions/' + v
    case 'maven': {
      const [group, artifact] = pkg.name.includes(':') ? pkg.name.split(':') : [pkg.name, pkg.name]
      return base + 'maven/' + bin + 'groups/' + seg(group!) + '/artifacts/' + seg(artifact!) + '/versions/' + v
    }
    default:
      throw new Error('Protocolo não suportado: ' + pkg.protocolType)
  }
}

export type VersionAction =
  | { kind: 'promote'; view: string }
  | { kind: 'list'; listed: boolean }
  | { kind: 'deprecate'; message: string }
  | { kind: 'yank'; yanked: boolean }
  | { kind: 'delete' }

/** Executa uma ação de versão na API do protocolo (promover, listar, deprecar, yank ou excluir). */
export async function applyVersionAction(
  org: string,
  feed: Feed,
  pkg: { name: string; protocolType: string },
  version: string,
  action: VersionAction
): Promise<unknown> {
  const g = protocolGroup(pkg.protocolType)
  const caps = PROTOCOL_CAPS[g]
  const path = versionPath(feed, pkg, version)
  const label = PROTOCOL_LABEL[g]
  switch (action.kind) {
    case 'delete':
      if (!caps.delete) throw new Error('Excluir não é suportado para ' + label)
      return ado({ host: 'pkgs', org, path, method: 'DELETE', apiVersion: FEED_API })
    case 'promote':
      if (!caps.promote) throw new Error('Promover não é suportado para ' + label)
      return ado({ host: 'pkgs', org, path, method: 'PATCH', apiVersion: FEED_API, body: { views: { op: 'add', path: '/views/-', value: action.view } } })
    case 'list':
      if (!caps.list) throw new Error('Listar/deslistar não é suportado para ' + label)
      return ado({ host: 'pkgs', org, path, method: 'PATCH', apiVersion: FEED_API, body: { listed: action.listed } })
    case 'deprecate':
      if (!caps.deprecate) throw new Error('Deprecar não é suportado para ' + label)
      return ado({ host: 'pkgs', org, path, method: 'PATCH', apiVersion: FEED_API, body: { deprecateMessage: action.message } })
    case 'yank': {
      if (!caps.cargoYank) throw new Error('Yank não é suportado para ' + label)
      const base = scopePrefix(feed) + '_apis/packaging/feeds/' + feed.id + '/cargo/api/v1/crates/' + seg(pkg.name) + '/' + seg(version)
      return ado({ host: 'pkgs', org, path: base + (action.yanked ? '/yank' : '/unyank'), method: action.yanked ? 'DELETE' : 'PUT', apiVersion: FEED_API })
    }
  }
}

/** Mutação de uma versão; recarrega tudo de Artifacts ao terminar. */
export function useVersionAction(org: string, feed: Feed | undefined, pkg: { name: string; protocolType: string } | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ version, action }: { version: string; action: VersionAction }) => {
      if (!feed || !pkg) throw new Error('Feed ou pacote não selecionado')
      return applyVersionAction(org, feed, pkg, version, action)
    },
    onSettled: () => {
      invalidateArtifacts(qc)
    }
  })
}

/** Aplica uma ação a todas as versões de vários pacotes (seleção múltipla da lista). */
export function useBulkPackageAction(org: string, feed: Feed | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ packages, action }: { packages: FeedPackage[]; action: VersionAction }) => {
      if (!feed) throw new Error('Feed não selecionado')
      const errors: string[] = []
      let done = 0
      for (const p of packages) {
        const versions = await adoList<PackageVersion>({
          host: 'feeds',
          org,
          path: scopePrefix(feed) + '_apis/packaging/Feeds/' + feed.id + '/Packages/' + p.id + '/versions',
          apiVersion: FEED_API,
          query: { $top: 500 }
        })
        for (const v of versions) {
          try {
            await applyVersionAction(org, feed, p, v.version, action)
            done++
          } catch (e) {
            errors.push(p.name + '@' + v.version + ': ' + errMsg(e))
          }
        }
      }
      return { done, errors }
    },
    onSettled: () => {
      invalidateArtifacts(qc)
    }
  })
}

/** Baixa o conteúdo de uma versão NuGet (.nupkg) em base64. */
export async function downloadPackageVersion(org: string, feed: Feed, pkg: FeedPackage, version: string): Promise<string> {
  if (protocolGroup(pkg.protocolType) !== 'nuget') throw new Error('Download pela API disponível apenas para pacotes NuGet; use o portal para os demais')
  return ado<string>({
    host: 'pkgs',
    org,
    path: versionPath(feed, pkg, version) + '/content',
    apiVersion: FEED_API,
    responseType: 'base64'
  })
}

// ---------------------------------------------------------------- Lixeira

export interface RecycledRow {
  pkg: FeedPackage
  version: PackageVersion
}

/** Pacotes excluídos do feed (lixeira), uma linha por versão. */
export function useRecycleBin(org: string, feed: Feed | undefined) {
  return useQuery({
    queryKey: [org, feed?.id, 'artifacts', 'recycle'],
    enabled: !!org && !!feed,
    queryFn: async (): Promise<RecycledRow[]> => {
      const base = scopePrefix(feed) + '_apis/packaging/feeds/' + feed!.id + '/RecycleBin/Packages'
      const pkgs = await adoList<FeedPackage>({ host: 'feeds', org, path: base, apiVersion: FEED_API, query: { $top: 200 } })
      const rows: RecycledRow[] = []
      await Promise.all(
        pkgs.map(async (p) => {
          const versions = await adoList<PackageVersion>({ host: 'feeds', org, path: base + '/' + p.id + '/Versions', apiVersion: FEED_API })
          for (const v of versions) rows.push({ pkg: p, version: v })
        })
      )
      return rows.sort((a, b) => new Date(b.version.deletedDate ?? 0).getTime() - new Date(a.version.deletedDate ?? 0).getTime())
    }
  })
}

/** Restaura (PATCH deleted=false) ou exclui em definitivo (DELETE) versões da lixeira. */
export function useRecycleAction(org: string, feed: Feed | undefined) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ rows, action }: { rows: RecycledRow[]; action: 'restore' | 'purge' }) => {
      if (!feed) throw new Error('Feed não selecionado')
      const errors: string[] = []
      let done = 0
      for (const r of rows) {
        try {
          const path = versionPath(feed, r.pkg, r.version.version, true)
          if (action === 'restore') await ado({ host: 'pkgs', org, path, method: 'PATCH', apiVersion: FEED_API, body: { deleted: false } })
          else await ado({ host: 'pkgs', org, path, method: 'DELETE', apiVersion: FEED_API })
          done++
        } catch (e) {
          errors.push(r.pkg.name + '@' + r.version.version + ': ' + errMsg(e))
        }
      }
      return { done, errors }
    },
    onSettled: () => {
      invalidateArtifacts(qc)
    }
  })
}
