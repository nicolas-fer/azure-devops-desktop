import { AdoIcon } from '@/components/AdoIcon'
// Imagens (antes e depois) e arquivos binários na aba Arquivos, no lugar do diff de texto.
import { useQuery } from '@tanstack/react-query'
import { Button, ErrorBox, Loading } from '@/components/ui'
import { ado, openExternal, seg, webUrl } from '@/lib/api'
import { changePath, repoKey, repoPath, type GitChange, type GitPullRequest, type PrIteration } from '../repoApi'

const IMAGE: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp', ico: 'image/x-icon', svg: 'image/svg+xml' }
const BINARY = new Set(['zip', 'gz', 'tgz', '7z', 'rar', 'tar', 'exe', 'dll', 'so', 'dylib', 'bin', 'pdf', 'jar', 'war', 'class', 'woff', 'woff2', 'ttf', 'otf', 'eot', 'mp3', 'mp4', 'mov', 'avi', 'wav', 'pdb', 'nupkg', 'psd', 'docx', 'xlsx', 'pptx'])

export type FileKind = 'text' | 'image' | 'binary'

export function fileKind(path: string): FileKind {
  const ext = path.split('.').pop()?.toLowerCase() ?? ''
  if (ext in IMAGE) return 'image'
  return BINARY.has(ext) ? 'binary' : 'text'
}

function useBlob(org: string, project: string, repo: string, path: string, commit: string | undefined, enabled: boolean) {
  const mime = IMAGE[path.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream'
  return useQuery({
    queryKey: repoKey(org, project, 'pr-blob', repo, commit ?? '', path),
    enabled: enabled && !!commit,
    queryFn: async () => {
      const b64 = await ado<string>({
        org,
        path: `${repoPath(project, repo)}/items`,
        query: { path, download: true, 'versionDescriptor.version': commit, 'versionDescriptor.versionType': 'commit' },
        responseType: 'base64'
      })
      return typeof b64 === 'string' && b64 ? `data:${mime};base64,${b64}` : null
    }
  })
}

export function BinaryPreview({ org, project, repo, pr, iter, cmp, change }: { org: string; project: string; repo: string; pr: GitPullRequest; iter?: PrIteration; cmp?: PrIteration; change: GitChange }) {
  const path = changePath(change)
  const origPath = change.originalPath ?? path
  const kind = fileKind(path)
  const modCommit = iter?.sourceRefCommit?.commitId
  const origCommit = cmp ? cmp.sourceRefCommit?.commitId : (iter?.targetRefCommit ?? iter?.commonRefCommit)?.commitId
  const isImage = kind === 'image'
  const orig = useBlob(org, project, repo, origPath, origCommit, isImage && change.changeType !== 'add')
  const mod = useBlob(org, project, repo, path, modCommit, isImage && change.changeType !== 'delete')
  const portal = webUrl(org, `${seg(project)}/_git/${seg(repo)}/pullrequest/${pr.pullRequestId}?_a=files&path=${encodeURIComponent(path)}`)

  if (!isImage) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-muted">
        <div className="font-mono text-[12px] text-fg">{path}</div>
        <div>Arquivo binário: não há diff de texto para mostrar.</div>
        <Button size="sm" icon={<AdoIcon name="NavigateExternalInline" className="size-3.5" />} onClick={() => openExternal(portal)}>
          Abrir no portal
        </Button>
      </div>
    )
  }
  if (orig.isLoading || mod.isLoading) return <Loading label="Carregando imagem…" />
  if (orig.isError) return <ErrorBox error={orig.error} />
  if (mod.isError) return <ErrorBox error={mod.error} />
  return (
    <div className="scroll flex min-h-0 flex-1 gap-4 overflow-auto p-4">
      {change.changeType !== 'add' && (
        <figure className="flex min-w-0 flex-1 flex-col gap-2">
          <figcaption className="text-sm font-semibold">Antes</figcaption>
          {orig.data ? <img src={orig.data} alt={`Antes: ${origPath}`} className="max-w-full rounded-sm border border-border bg-surface-2" /> : <span className="text-muted">Não foi possível carregar a imagem.</span>}
        </figure>
      )}
      {change.changeType !== 'delete' && (
        <figure className="flex min-w-0 flex-1 flex-col gap-2">
          <figcaption className="text-sm font-semibold">Depois</figcaption>
          {mod.data ? <img src={mod.data} alt={`Depois: ${path}`} className="max-w-full rounded-sm border border-border bg-surface-2" /> : <span className="text-muted">Não foi possível carregar a imagem.</span>}
        </figure>
      )}
    </div>
  )
}
