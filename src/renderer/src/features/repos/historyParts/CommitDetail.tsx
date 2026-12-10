import { Circle, FolderSearch } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
// Detalhe do commit: mensagem, autor e committer, pais, pull request, estado do build, árvore dos arquivos alterados e diff.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { Avatar, Button, Code, ErrorBox, ExternalButton, Loading, Section, formatDate, cx } from '@/components/ui'
import { DiffViewer } from '@/components/CodeEditor'
import { ado, adoList, seg, webUrl } from '@/lib/api'
import { useReposBase } from '../repoParts'
import { changePath, commitVersion, repoKey, repoPath, shortHash, type GitChange, type GitCommit, type GitRepo, type GitStatus } from '../repoApi'
import { ChangesTree } from './ChangesTree'
import { CommitMenu } from './CommitMenu'
import { fileText, useFilesLink } from './common'
import { usePrsByCommit } from './commitData'

function StatusIcon({ state }: { state: string }) {
  if (state === 'succeeded') return <AdoIcon name="StatusCircleCheckmark" className="size-3.5 text-done-ink" />
  if (state === 'failure' || state === 'error') return <AdoIcon name="StatusCircleErrorX" className="size-3.5 text-fail-ink" />
  return <Circle className="size-3.5 text-progress-ink" />
}

const PR_STATUS: Record<string, string> = { active: 'Ativa', completed: 'Concluída', abandoned: 'Abandonada' }

export function CommitDetail({
  org,
  project,
  repo,
  sha,
  defaultTarget,
  onClose,
  onSelect
}: {
  org: string
  project: string
  repo: GitRepo
  sha: string
  defaultTarget: string
  onClose: () => void
  onSelect: (sha: string) => void
}) {
  const navigate = useNavigate()
  const base = useReposBase()
  const filesLink = useFilesLink(repo.name)
  const [file, setFile] = useState<GitChange | null>(null)
  const [sideBySide, setSideBySide] = useState(false)
  const commit = useQuery({
    queryKey: repoKey(org, project, 'commit', repo.name, sha),
    queryFn: () => ado<GitCommit>({ org, path: `${repoPath(project, repo.name)}/commits/${sha}` })
  })
  const changes = useQuery({
    queryKey: repoKey(org, project, 'commit-changes', repo.name, sha),
    queryFn: () => ado<{ changes: GitChange[]; changeCounts: Record<string, number> }>({ org, path: `${repoPath(project, repo.name)}/commits/${sha}/changes` })
  })
  const statuses = useQuery({
    queryKey: repoKey(org, project, 'commit-statuses', repo.name, sha),
    queryFn: () => adoList<GitStatus>({ org, path: `${repoPath(project, repo.name)}/commits/${sha}/statuses` })
  })
  const prs = usePrsByCommit(org, project, repo.name, [sha])
  const prList = prs.data?.[sha] ?? []
  const parent = commit.data?.parents?.[0]
  const c = commit.data

  return (
    <aside
      className={cx('flex shrink-0 flex-col overflow-hidden border-l border-border bg-surface', sideBySide ? 'w-[960px] max-w-[75%]' : 'w-[560px] max-w-[60%]')}
    >
      <div className="flex items-center gap-2 border-b border-border px-4 py-2">
        <span className="text-base font-semibold flex-1">Commit</span>
        <Button size="sm" variant="ghost" icon={<FolderSearch className="size-3.5" />} onClick={() => navigate(filesLink(commitVersion(sha)))}>
          Procurar arquivos
        </Button>
        <CommitMenu org={org} project={project} repo={repo} commitId={sha} defaultTarget={defaultTarget} />
        <ExternalButton url={webUrl(org, `${seg(project)}/_git/${seg(repo.name)}/commit/${sha}`)} label="Abrir" />
        <Button size="sm" variant="ghost" onClick={onClose}>
          Fechar
        </Button>
      </div>
      {commit.isLoading ? (
        <Loading />
      ) : commit.isError ? (
        <ErrorBox error={commit.error} onRetry={() => commit.refetch()} />
      ) : c ? (
        <div className="scroll flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-4">
          <div>
            <div className="text-base font-semibold whitespace-pre-wrap">{c.comment}</div>
            <div className="mt-2 flex flex-col gap-1 text-[12px] text-muted">
              <span className="inline-flex flex-wrap items-center gap-1.5">
                <Avatar name={c.author.name} size={18} /> <span className="text-fg">{c.author.name}</span> (autor) · {formatDate(c.author.date)}
              </span>
              {(c.committer.name !== c.author.name || c.committer.date !== c.author.date) && (
                <span className="inline-flex flex-wrap items-center gap-1.5">
                  <Avatar name={c.committer.name} size={18} /> <span className="text-fg">{c.committer.name}</span> (committer) · {formatDate(c.committer.date)}
                </span>
              )}
              <span className="inline-flex flex-wrap items-center gap-2">
                <Code>{c.commitId}</Code>
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-muted">
              <span>Pais:</span>
              {c.parents?.length ? (
                c.parents.map((p) => (
                  <button key={p} type="button" className="hover:underline" title="Abrir o commit pai" onClick={() => onSelect(p)}>
                    <Code>{shortHash(p)}</Code>
                  </button>
                ))
              ) : (
                <span>nenhum (commit inicial)</span>
              )}
            </div>
          </div>

          <Section title="Pull request">
            {prs.isLoading ? (
              <div className="px-3 py-2 text-muted">Procurando pull request…</div>
            ) : prList.length === 0 ? (
              <div className="px-3 py-2 text-[12px] text-muted">Nenhuma pull request vinculada a este commit.</div>
            ) : (
              <ul>
                {prList.map((p) => (
                  <li key={p.pullRequestId} className="flex items-center gap-2 border-b border-border px-3 py-1.5 last:border-b-0">
                    <button
                      type="button"
                      className="narrow inline-flex items-center gap-1 text-link hover:text-link-hover hover:underline"
                      onClick={() => navigate(`${base}/pullrequest/${seg(repo.name)}/${p.pullRequestId}`)}
                    >
                      <AdoIcon name="BranchPullRequest" className="size-3.5" />!{p.pullRequestId}
                    </button>
                    <span className="flex-1 truncate">{p.title}</span>
                    <span className="text-[12px] text-muted">{PR_STATUS[p.status] ?? p.status}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section title="Status de build">
            {statuses.isLoading ? (
              <div className="px-3 py-2 text-muted">Carregando status…</div>
            ) : statuses.isError ? (
              <div className="px-3 py-2 text-[12px] text-muted">Status indisponível para este commit.</div>
            ) : statuses.data && statuses.data.length > 0 ? (
              <ul>
                {statuses.data.map((s) => (
                  <li key={s.id} className="flex items-center gap-2 border-b border-border px-3 py-1.5 last:border-b-0">
                    <StatusIcon state={s.state} />
                    <span className="flex-1 truncate">{s.context?.name ?? s.description ?? 'Status'}</span>
                    <span className="text-[12px] text-muted">{s.description}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="px-3 py-2 text-[12px] text-muted">Nenhum status vinculado.</div>
            )}
          </Section>

          <Section title={`Arquivos alterados${changes.data ? ` · ${changes.data.changes.length}` : ''}`}>
            {changes.isLoading ? (
              <div className="px-3 py-2 text-muted">Carregando alterações…</div>
            ) : changes.isError ? (
              <ErrorBox error={changes.error} onRetry={() => changes.refetch()} />
            ) : (
              <ChangesTree changes={changes.data?.changes ?? []} selected={file ? changePath(file) : null} onSelect={setFile} />
            )}
          </Section>

          {file && (
            <FileDiff
              org={org}
              project={project}
              repo={repo.name}
              commitId={sha}
              parentId={parent}
              change={file}
              sideBySide={sideBySide}
              onToggleMode={() => setSideBySide((v) => !v)}
            />
          )}
        </div>
      ) : null}
    </aside>
  )
}

function FileDiff({
  org,
  project,
  repo,
  commitId,
  parentId,
  change,
  sideBySide,
  onToggleMode
}: {
  org: string
  project: string
  repo: string
  commitId: string
  parentId?: string
  change: GitChange
  sideBySide: boolean
  onToggleMode: () => void
}) {
  const path = changePath(change)
  // Renomeado ou excluído: o lado original está no caminho antigo
  const origPath = change.originalPath ?? path
  const original = useQuery({
    queryKey: repoKey(org, project, 'diff-orig', repo, parentId ?? 'none', origPath),
    enabled: change.changeType !== 'add' && !!parentId,
    queryFn: () => fileText(org, project, repo, origPath, { type: 'commit', name: parentId! })
  })
  const modified = useQuery({
    queryKey: repoKey(org, project, 'diff-mod', repo, commitId, path),
    enabled: change.changeType !== 'delete',
    queryFn: () => fileText(org, project, repo, path, { type: 'commit', name: commitId })
  })
  if (original.isLoading || modified.isLoading) return <Loading label="Carregando diff…" />
  if (original.isError) return <ErrorBox error={original.error} />
  if (modified.isError) return <ErrorBox error={modified.error} />
  return (
    <Section
      title={<span className="font-mono normal-case">{path}</span>}
      actions={
        <Button size="sm" variant="ghost" onClick={onToggleMode}>
          {sideBySide ? 'Diff inline' : 'Lado a lado'}
        </Button>
      }
    >
      <div className="h-96">
        <DiffViewer original={original.data ?? ''} modified={modified.data ?? ''} path={path} sideBySide={sideBySide} />
      </div>
    </Section>
  )
}
