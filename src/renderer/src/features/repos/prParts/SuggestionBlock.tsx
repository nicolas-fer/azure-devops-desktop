// Conteúdo de comentário com blocos ```suggestion: mostra a sugestão e o botão "Aplicar alteração",
// que gera um commit na branch de origem da pull request.
import { useState } from 'react'
import { AdoIcon } from '@/components/AdoIcon'
import { Button, Markdown } from '@/components/ui'
import { ado, adoList } from '@/lib/api'
import { repoPath, shortRef, useRepoMutation, type GitPullRequest, type PrThread } from '../repoApi'
import { prPath } from '../prData'
import { errMsg } from './prApi'

type Segment = { kind: 'text'; text: string } | { kind: 'suggestion'; text: string; index: number }

const FENCE = /```suggestion[^\S\r\n]*\r?\n([\s\S]*?)\r?\n?```/g

export function splitSuggestions(content: string): Segment[] {
  const out: Segment[] = []
  let last = 0
  let index = 0
  for (const m of content.matchAll(FENCE)) {
    if (m.index > last) out.push({ kind: 'text', text: content.slice(last, m.index) })
    out.push({ kind: 'suggestion', text: m[1] ?? '', index: index++ })
    last = m.index + m[0].length
  }
  if (last < content.length) out.push({ kind: 'text', text: content.slice(last) })
  return out
}

export const hasSuggestion = (content?: string) => !!content && /```suggestion/.test(content)

/** Aplica o texto sugerido no intervalo de linhas da thread e envia o commit para a branch de origem. */
function useApplySuggestion(org: string, project: string, pr: GitPullRequest, thread: PrThread) {
  return useRepoMutation(org, project, async (suggestion: string) => {
    const ctx = thread.threadContext
    const start = ctx?.rightFileStart?.line
    if (!ctx || !start) throw new Error('A sugestão precisa de um comentário em linha do lado novo do arquivo.')
    const end = Math.max(start, ctx.rightFileEnd?.line ?? start)
    const branch = shortRef(pr.sourceRefName)
    const refs = await adoList<{ name: string; objectId: string }>({ org, path: `${repoPath(project, pr.repository.name)}/refs`, query: { filter: `heads/${branch}` } })
    const head = refs.find((r) => r.name === pr.sourceRefName)
    if (!head) throw new Error('Branch de origem não encontrada.')
    const file = await ado<{ content?: string }>({
      org,
      path: `${repoPath(project, pr.repository.name)}/items`,
      query: { path: ctx.filePath, includeContent: true, 'versionDescriptor.version': branch, 'versionDescriptor.versionType': 'branch' }
    })
    const original = file.content ?? ''
    const eol = original.includes('\r\n') ? '\r\n' : '\n'
    const lines = original.split(/\r?\n/)
    if (end > lines.length) throw new Error('O arquivo mudou e o trecho não existe mais: atualize a pull request.')
    const body = suggestion.replace(/\r?\n$/, '')
    const next = [...lines.slice(0, start - 1), ...(body === '' ? [] : body.split(/\r?\n/)), ...lines.slice(end)].join(eol)
    await ado({
      org,
      method: 'POST',
      path: `${repoPath(project, pr.repository.name)}/pushes`,
      body: {
        refUpdates: [{ name: pr.sourceRefName, oldObjectId: head.objectId }],
        commits: [
          {
            comment: `Aplica sugestão de código da PR !${pr.pullRequestId}`,
            changes: [{ changeType: 'edit', item: { path: ctx.filePath }, newContent: { content: next, contentType: 'rawtext' } }]
          }
        ]
      }
    })
    // Marca a thread como resolvida (melhor esforço: o commit já foi criado)
    await ado({ org, method: 'PATCH', path: `${prPath(project, pr.repository.name, pr.pullRequestId)}/threads/${thread.id}`, body: { status: 2 } }).catch(() => undefined)
  })
}

export function CommentContent({ org, project, pr, thread, content }: { org: string; project: string; pr: GitPullRequest; thread: PrThread; content: string }) {
  const apply = useApplySuggestion(org, project, pr, thread)
  const [applied, setApplied] = useState<number | null>(null)
  const [err, setErr] = useState<string | null>(null)
  if (!hasSuggestion(content)) return <Markdown>{content}</Markdown>
  const canApply = pr.status === 'active' && !!thread.threadContext?.rightFileStart?.line
  return (
    <div className="flex flex-col gap-2">
      {splitSuggestions(content).map((seg, i) =>
        seg.kind === 'text' ? (
          seg.text.trim() ? <Markdown key={i}>{seg.text}</Markdown> : null
        ) : (
          <div key={i} className="overflow-hidden rounded-sm border border-border">
            <div className="flex items-center gap-2 border-b border-border bg-surface-2 px-2.5 py-1 text-[12px] text-muted">
              <AdoIcon name="DiffInline" size={16} /> Alteração sugerida
              <div className="flex-1" />
              {applied === seg.index ? (
                <span className="inline-flex items-center gap-1 text-done-ink">
                  <AdoIcon name="CheckMark" size={16} /> Aplicada em um commit
                </span>
              ) : (
                <Button
                  size="sm"
                  variant="primary"
                  disabled={!canApply}
                  title={canApply ? 'Cria um commit na branch de origem com esta alteração' : 'Disponível em comentários de linha de uma pull request ativa'}
                  loading={apply.isPending && applied === null && apply.variables === seg.text}
                  onClick={() => {
                    setErr(null)
                    apply.mutate(seg.text, { onSuccess: () => setApplied(seg.index), onError: (e) => setErr(errMsg(e)) })
                  }}
                >
                  Aplicar alteração
                </Button>
              )}
            </div>
            <pre className="m-0 overflow-auto bg-done-bg/30 px-3 py-2 font-mono text-[12px] whitespace-pre">{seg.text || '(remover as linhas selecionadas)'}</pre>
          </div>
        )
      )}
      {err && <div className="text-[12px] text-fail-ink">{err}</div>}
    </div>
  )
}
