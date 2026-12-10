// Abaixo do formulário de criação: Arquivos (diff navegável) e Commits da origem em relação ao destino.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Empty, Loading, Section, Tabs, TimeAgo } from '@/components/ui'
import { DiffViewer } from '@/components/CodeEditor'
import { fileText } from '../CommitsScreen'
import { ChangeTag, PrFilesPane, type PrFileItem } from '../PrFilesTree'
import { changePath, firstLine, repoKey, shortHash, type GitChange, type GitCommit } from '../repoApi'

function FileDiff({ org, project, repo, path, source, target }: { org: string; project: string; repo: string; path: string; source: string; target: string }) {
  const q = useQuery({
    queryKey: repoKey(org, project, 'pr-create-diff', repo, source, target, path),
    queryFn: async () => {
      const [original, modified] = await Promise.all([
        fileText(org, project, repo, path, { type: 'branch', name: target }),
        fileText(org, project, repo, path, { type: 'branch', name: source })
      ])
      return { original, modified }
    }
  })
  if (q.isLoading) return <Loading label="Carregando diff…" />
  return (
    <div className="h-[28rem]">
      <DiffViewer original={q.data?.original ?? ''} modified={q.data?.modified ?? ''} path={path} sideBySide={false} />
    </div>
  )
}

export function CreateTabs({
  org,
  project,
  repo,
  source,
  target,
  changes,
  commits,
  loading
}: {
  org: string
  project: string
  repo: string
  source: string
  target: string
  changes: GitChange[]
  commits: GitCommit[]
  loading: boolean
}) {
  const [tab, setTab] = useState<'arquivos' | 'commits'>('arquivos')
  const [selected, setSelected] = useState<string>()
  const files: PrFileItem[] = changes.filter((c) => !c.item?.isFolder).map((c) => ({ path: changePath(c), changeType: c.changeType }))
  const current = selected && files.some((f) => f.path === selected) ? selected : files[0]?.path
  return (
    <div className="rounded-sm border border-border bg-surface">
      <div className="border-b border-border px-3">
        <Tabs
          tabs={[
            { key: 'arquivos', label: 'Arquivos', count: files.length },
            { key: 'commits', label: 'Commits', count: commits.length }
          ]}
          value={tab}
          onChange={setTab}
        />
      </div>
      {loading ? (
        <Loading label="Calculando diferenças…" />
      ) : tab === 'arquivos' ? (
        files.length === 0 ? (
          <Empty title="Sem alterações">Escolha origem e destino diferentes para ver os arquivos.</Empty>
        ) : (
          <div className="h-[32rem]">
            <PrFilesPane items={files} selectedPath={current} onSelect={setSelected}>
              {current && (
                <div className="flex h-full min-w-0 flex-col">
                  <div className="flex items-center gap-2 border-b border-border px-3 py-1.5 font-mono text-[12px]">
                    <ChangeTag type={files.find((f) => f.path === current)?.changeType ?? 'edit'} />
                    <span className="truncate">{current}</span>
                  </div>
                  <div className="min-h-0 flex-1 overflow-auto">
                    <FileDiff org={org} project={project} repo={repo} path={current} source={source} target={target} />
                  </div>
                </div>
              )}
            </PrFilesPane>
          </div>
        )
      ) : commits.length === 0 ? (
        <Empty title="Nenhum commit">A origem não tem commits novos em relação ao destino.</Empty>
      ) : (
        <Section title="Commits" className="border-0">
          <ul>
            {commits.map((c) => (
              <li key={c.commitId} className="flex items-center gap-3 border-b border-border px-3 py-1.5 text-sm last:border-b-0">
                <span className="narrow w-20 shrink-0 font-mono text-[12px] text-muted">{shortHash(c.commitId)}</span>
                <span className="min-w-0 flex-1 truncate">{firstLine(c.comment)}</span>
                <span className="shrink-0 text-[12px] text-muted">{c.author?.name}</span>
                <span className="w-28 shrink-0 text-right text-[12px] text-muted">
                  <TimeAgo date={c.author?.date} />
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  )
}
