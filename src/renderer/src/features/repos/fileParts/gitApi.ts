// Chamadas REST 7.1 da tela Arquivos que o repoApi compartilhado não cobre: push com rename/nova branch/PR,
// criar/importar/fork de repositório, zip, conteúdo por versão e busca de work items.
import { ado, adoList } from '@/lib/api'
import {
  ZERO,
  branchHead,
  firstLine,
  refName,
  repoPath,
  shortRef,
  updateRefs,
  versionQuery,
  type GitCommit,
  type GitRef,
  type GitRepo,
  type Version
} from '../repoApi'
import { textToBase64 } from './util'

export type ChangeKind = 'add' | 'edit' | 'delete' | 'rename'
export interface FileChange {
  changeType: ChangeKind
  path: string
  /** Caminho de origem (só rename). */
  from?: string
  /** Texto, ou base64 quando base64 = true. */
  content?: string
  base64?: boolean
}

export interface CommitOptions {
  version: Version
  message: string
  changes: FileChange[]
  /** Quando informado, cria esta branch a partir da versão atual e commita nela. */
  newBranch?: string
  createPr?: boolean
  workItems?: number[]
  defaultBranch?: string
}

function toApiChange(c: FileChange) {
  if (c.changeType === 'delete') return { changeType: 'delete', item: { path: c.path } }
  if (c.changeType === 'rename') return { changeType: 'rename', sourceServerItem: c.from, item: { path: c.path } }
  return {
    changeType: c.changeType,
    item: { path: c.path },
    newContent: { content: c.content ?? '', contentType: c.base64 ? 'base64encoded' : 'rawtext' }
  }
}

/** Commit (objectId) que a versão aponta hoje. */
export async function resolveCommit(org: string, project: string, repo: string, version: Version): Promise<string | null> {
  if (version.type === 'commit') return version.name
  if (version.type === 'branch') return branchHead(org, project, repo, version.name)
  const refs = await adoList<GitRef>({
    org,
    path: `${repoPath(project, repo)}/refs`,
    query: { filter: `tags/${version.name}`, peelTags: true }
  })
  const r = refs.find((x) => x.name === refName(version.name, 'tag'))
  return r ? (r.peeledObjectId ?? r.objectId) : null
}

/** Commit pela API de pushes (Pushes - Create). Nova branch: cria a ref antes e commita nela. */
export async function pushChanges(
  org: string,
  project: string,
  repo: string,
  o: CommitOptions
): Promise<{ branch: string; prId?: number }> {
  const wi = o.workItems ?? []
  const base = o.message.trim()
  const message = wi.length ? `${base}\n\n${wi.map((i) => '#' + i).join(' ')}` : base
  let branch = o.version.name
  let oldId: string | null
  if (o.newBranch) {
    const from = await resolveCommit(org, project, repo, o.version)
    if (!from) throw new Error('Não foi possível resolver o commit da versão atual.')
    await updateRefs(org, project, repo, [{ name: refName(o.newBranch), oldObjectId: ZERO, newObjectId: from }])
    branch = o.newBranch
    oldId = from
  } else {
    if (o.version.type !== 'branch') throw new Error('Só é possível commitar direto em uma branch. Crie uma nova branch.')
    oldId = await branchHead(org, project, repo, branch)
    if (!oldId) throw new Error('A branch não existe mais. Atualize a página.')
  }
  await ado({
    org,
    method: 'POST',
    path: `${repoPath(project, repo)}/pushes`,
    body: {
      refUpdates: [{ name: refName(branch), oldObjectId: oldId }],
      commits: [{ comment: message, changes: o.changes.map(toApiChange) }]
    }
  })
  let prId: number | undefined
  if (o.newBranch && o.createPr) {
    const target = o.version.type === 'branch' ? o.version.name : shortRef(o.defaultBranch ?? 'refs/heads/main')
    const pr = await ado<{ pullRequestId: number }>({
      org,
      method: 'POST',
      path: `${repoPath(project, repo)}/pullrequests`,
      body: {
        sourceRefName: refName(branch),
        targetRefName: refName(target),
        title: firstLine(o.message) || branch,
        description: '',
        workItemRefs: wi.map((id) => ({ id: String(id) }))
      }
    })
    prId = pr.pullRequestId
  }
  return { branch, prId }
}

/** Cria uma branch a partir de uma versão. */
export async function createBranch(org: string, project: string, repo: string, name: string, from: Version) {
  const id = await resolveCommit(org, project, repo, from)
  if (!id) throw new Error('Não foi possível resolver a versão de origem.')
  await updateRefs(org, project, repo, [{ name: refName(name), oldObjectId: ZERO, newObjectId: id }])
}

// ---------------------------------------------------------------- Conteúdo

/** Texto do arquivo em uma versão; null se o arquivo não existe lá. */
export async function fetchText(org: string, project: string, repo: string, version: Version, path: string): Promise<string | null> {
  try {
    const d = await ado<{ content?: string }>({
      org,
      path: `${repoPath(project, repo)}/items`,
      query: { path, includeContent: true, ...versionQuery(version) }
    })
    return typeof d.content === 'string' ? d.content : ''
  } catch {
    return null
  }
}

export function fetchBase64(org: string, project: string, repo: string, version: Version, path: string) {
  return ado<string>({
    org,
    path: `${repoPath(project, repo)}/items`,
    query: { path, download: true, ...versionQuery(version) },
    responseType: 'base64'
  })
}

/** Pasta (ou raiz) como zip, em base64. */
export function fetchZip(org: string, project: string, repo: string, version: Version, path: string) {
  return ado<string>({
    org,
    path: `${repoPath(project, repo)}/items`,
    query: { scopePath: path, recursionLevel: 'Full', download: true, $format: 'zip', ...versionQuery(version) },
    responseType: 'base64'
  })
}

/** Último commit que mexeu em um caminho. */
export async function lastCommitOf(org: string, project: string, repo: string, version: Version, path: string): Promise<GitCommit | null> {
  const list = await adoList<GitCommit>({
    org,
    path: `${repoPath(project, repo)}/commits`,
    query: {
      'searchCriteria.itemPath': path,
      'searchCriteria.itemVersion.version': version.name,
      'searchCriteria.itemVersion.versionType': version.type,
      $top: 1
    }
  })
  return list[0] ?? null
}

// ---------------------------------------------------------------- Repositórios

export interface ProjectRef {
  id: string
  name: string
}

export function listProjects(org: string) {
  return adoList<ProjectRef>({ org, path: '_apis/projects', query: { $top: 500 } })
}

export function createRepo(org: string, project: string, projectId: string, name: string) {
  return ado<GitRepo>({
    org,
    method: 'POST',
    path: `${encodeURIComponent(project)}/_apis/git/repositories`,
    body: { name, project: { id: projectId } }
  })
}

/** Fork: cria um repositório com parentRepository (Repositories - Create). */
export function forkRepo(org: string, parent: GitRepo, name: string, targetProjectId: string, branches: string[]) {
  return ado<GitRepo>({
    org,
    method: 'POST',
    path: `${encodeURIComponent(parent.project.name)}/_apis/git/repositories`,
    query: branches.length ? { sourceRef: branches.map((b) => refName(b)).join(',') } : undefined,
    body: { name, project: { id: targetProjectId }, parentRepository: { id: parent.id, project: { id: parent.project.id } } }
  })
}

export const GITIGNORES: Record<string, string> = {
  Node: 'node_modules/\ndist/\nbuild/\n.env\n*.log\nnpm-debug.log*\n.DS_Store\n',
  Python: '__pycache__/\n*.py[cod]\n.venv/\nvenv/\n.env\ndist/\n*.egg-info/\n.pytest_cache/\n',
  Java: '*.class\n*.jar\n*.war\ntarget/\n.gradle/\nbuild/\n.idea/\n*.iml\n',
  Go: '*.exe\n*.test\n*.out\nvendor/\nbin/\n',
  VisualStudio: '.vs/\nbin/\nobj/\n*.user\n*.suo\n*.userprefs\npackages/\nTestResults/\n*.log\n',
  Terraform: '.terraform/\n*.tfstate\n*.tfstate.*\ncrash.log\n*.tfvars\n'
}

/** Primeiro commit de um repositório vazio (README e/ou .gitignore) em refs/heads/<branch>. */
export function initializeRepo(org: string, project: string, repo: string, branch: string, readme: boolean, gitignore: string) {
  const changes: FileChange[] = []
  if (readme) changes.push({ changeType: 'add', path: '/README.md', content: `# ${repo}\n` })
  if (gitignore && GITIGNORES[gitignore]) changes.push({ changeType: 'add', path: '/.gitignore', content: GITIGNORES[gitignore] })
  if (changes.length === 0) return Promise.resolve(null)
  return ado({
    org,
    method: 'POST',
    path: `${repoPath(project, repo)}/pushes`,
    body: {
      refUpdates: [{ name: refName(branch), oldObjectId: ZERO }],
      commits: [{ comment: 'Commit inicial', changes: changes.map(toApiChange) }]
    }
  })
}

export interface ImportRequest {
  importRequestId: number
  status: string
  detailedStatus?: { errorMessage?: string }
}

/** Importa um repositório Git externo. Com credenciais, cria um service endpoint temporário. */
export async function importRepo(
  org: string,
  project: string,
  projectId: string,
  repo: string,
  src: { url: string; username?: string; password?: string }
): Promise<ImportRequest> {
  let endpointId: string | undefined
  if (src.username || src.password) {
    const ep = await ado<{ id: string }>({
      org,
      method: 'POST',
      path: `${encodeURIComponent(project)}/_apis/serviceendpoint/endpoints`,
      body: {
        name: `import-${repo}-${Date.now()}`,
        type: 'git',
        url: src.url,
        authorization: { scheme: 'UsernamePassword', parameters: { username: src.username ?? '', password: src.password ?? '' } },
        isShared: false,
        owner: 'library',
        serviceEndpointProjectReferences: [{ projectReference: { id: projectId, name: project }, name: `import-${repo}` }]
      }
    })
    endpointId = ep.id
  }
  return ado<ImportRequest>({
    org,
    method: 'POST',
    path: `${repoPath(project, repo)}/importRequests`,
    body: {
      parameters: {
        gitSource: { url: src.url },
        serviceEndpointId: endpointId,
        deleteServiceEndpointAfterImportIsDone: !!endpointId
      }
    }
  })
}

export function importStatus(org: string, project: string, repo: string, id: number) {
  return ado<ImportRequest>({ org, path: `${repoPath(project, repo)}/importRequests/${id}` })
}

// ---------------------------------------------------------------- Work items

export interface WorkItemHit {
  id: number
  title: string
  type: string
}

/** Busca work items do projeto por número ou parte do título (WIQL + lote). */
export async function searchWorkItems(org: string, project: string, term: string): Promise<WorkItemHit[]> {
  const t = term.trim()
  const clause = /^#?\d+$/.test(t) ? `[System.Id] = ${t.replace('#', '')}` : `[System.Title] CONTAINS '${t.replace(/'/g, "''")}'`
  const q = await ado<{ workItems?: { id: number }[] }>({
    org,
    method: 'POST',
    path: `${encodeURIComponent(project)}/_apis/wit/wiql`,
    query: { $top: 15 },
    body: { query: `SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND ${clause} ORDER BY [System.ChangedDate] DESC` }
  })
  const ids = (q.workItems ?? []).map((w) => w.id).slice(0, 15)
  if (ids.length === 0) return []
  const r = await ado<{ value: { id: number; fields: Record<string, unknown> }[] }>({
    org,
    path: `${encodeURIComponent(project)}/_apis/wit/workitems`,
    query: { ids: ids.join(','), fields: 'System.Id,System.Title,System.WorkItemType' }
  })
  return r.value.map((w) => ({
    id: w.id,
    title: String(w.fields['System.Title'] ?? ''),
    type: String(w.fields['System.WorkItemType'] ?? '')
  }))
}

/** Base64 de um texto para o download. */
export const textB64 = textToBase64
