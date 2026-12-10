// Caixa de comentário com barra de formatação, @menção, #work item, !PR e imagem colada.
import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AtSign, Bold, Code, Hash, Italic, Link2, List, Quote, Replace } from 'lucide-react'
import { Textarea, cx } from '@/components/ui'
import { ado, adoList, seg } from '@/lib/api'
import { repoKey, repoPath, type GitPullRequest } from '../repoApi'
import { prPath } from '../prData'
import { errMsg } from './prApi'

interface Suggestion {
  key: string
  label: string
  insert: string
}

type Trigger = '@' | '#' | '!'
const TOKEN = /(^|\s)([@#!])([^\s@#!]*)$/

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

function useSuggestions(org: string, project: string, pr: GitPullRequest, trigger: Trigger | null, term: string) {
  const q = useDebounced(term, 250)
  return useQuery({
    queryKey: repoKey(org, project, 'comment-suggest', pr.pullRequestId, trigger, q),
    enabled: trigger === '!' || (trigger === '@' && q.length >= 2) || (trigger === '#' && q.length >= 1),
    staleTime: 30_000,
    queryFn: async (): Promise<Suggestion[]> => {
      if (trigger === '@') {
        const hits = await adoList<{ id: string; providerDisplayName: string }>({
          org,
          host: 'vssps',
          path: '_apis/identities',
          query: { searchFilter: 'General', filterValue: q, queryMembership: 'None' }
        })
        return hits.slice(0, 8).map((h) => ({ key: h.id, label: h.providerDisplayName, insert: `@<${h.id}> ` }))
      }
      if (trigger === '#') {
        const ids: number[] = /^\d+$/.test(q)
          ? [Number(q)]
          : (
              await ado<{ workItems?: { id: number }[] }>({
                org,
                method: 'POST',
                path: `${seg(project)}/_apis/wit/wiql`,
                query: { $top: 8 },
                body: { query: `SELECT [System.Id] FROM WorkItems WHERE [System.TeamProject] = @project AND [System.Title] CONTAINS '${q.replace(/'/g, "''")}' ORDER BY [System.ChangedDate] DESC` }
              })
            ).workItems?.map((w) => w.id) ?? []
        if (!ids.length) return []
        const items = await adoList<{ id: number; fields: Record<string, unknown> }>({
          org,
          path: '_apis/wit/workitems',
          query: { ids: ids.slice(0, 8).join(','), fields: 'System.Id,System.Title' }
        })
        return items.map((w) => ({ key: String(w.id), label: `#${w.id} ${String(w.fields['System.Title'] ?? '')}`, insert: `#${w.id} ` }))
      }
      const prs = await adoList<{ pullRequestId: number; title: string }>({
        org,
        path: `${repoPath(project, pr.repository.name)}/pullrequests`,
        query: { 'searchCriteria.status': 'all', $top: 50 }
      })
      const t = q.toLowerCase()
      return prs
        .filter((p) => !t || String(p.pullRequestId).startsWith(t) || p.title.toLowerCase().includes(t))
        .slice(0, 8)
        .map((p) => ({ key: String(p.pullRequestId), label: `!${p.pullRequestId} ${p.title}`, insert: `!${p.pullRequestId} ` }))
    }
  })
}

const TOOLS: { key: string; title: string; icon: typeof Bold; before: string; after: string; placeholder: string }[] = [
  { key: 'bold', title: 'Negrito', icon: Bold, before: '**', after: '**', placeholder: 'texto' },
  { key: 'italic', title: 'Itálico', icon: Italic, before: '_', after: '_', placeholder: 'texto' },
  { key: 'code', title: 'Código', icon: Code, before: '`', after: '`', placeholder: 'código' },
  { key: 'link', title: 'Link', icon: Link2, before: '[', after: '](https://)', placeholder: 'texto' },
  { key: 'list', title: 'Lista', icon: List, before: '- ', after: '', placeholder: 'item' },
  { key: 'quote', title: 'Citação', icon: Quote, before: '> ', after: '', placeholder: 'citação' }
]

export function CommentBox({
  org,
  project,
  pr,
  value,
  onChange,
  placeholder = 'Escreva um comentário…',
  compact,
  allowSuggestion
}: {
  org: string
  project: string
  pr: GitPullRequest
  value: string
  onChange: (v: string) => void
  placeholder?: string
  compact?: boolean
  /** Mostra o botão que insere um bloco de sugestão de código (comentário em linha). */
  allowSuggestion?: boolean
}) {
  const wrap = useRef<HTMLDivElement>(null)
  const [caret, setCaret] = useState(0)
  const [dismissed, setDismissed] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const area = () => wrap.current?.querySelector('textarea') ?? null

  const m = dismissed ? null : TOKEN.exec(value.slice(0, caret))
  const trigger = (m?.[2] as Trigger | undefined) ?? null
  const term = m?.[3] ?? ''
  const sugg = useSuggestions(org, project, pr, trigger, term)

  const apply = (next: string, selStart: number, selEnd = selStart) => {
    onChange(next)
    setDismissed(false)
    requestAnimationFrame(() => {
      const el = area()
      if (!el) return
      el.focus()
      el.setSelectionRange(selStart, selEnd)
      setCaret(selEnd)
    })
  }

  const wrapSelection = (before: string, after: string, ph: string) => {
    const el = area()
    const s = el?.selectionStart ?? value.length
    const e = el?.selectionEnd ?? value.length
    const sel = value.slice(s, e) || ph
    apply(value.slice(0, s) + before + sel + after + value.slice(e), s + before.length, s + before.length + sel.length)
  }

  const insertAtCaret = (text: string) => {
    const el = area()
    const s = el?.selectionStart ?? value.length
    const e = el?.selectionEnd ?? value.length
    apply(value.slice(0, s) + text + value.slice(e), s + text.length)
  }

  const pick = (sg: Suggestion) => {
    if (!m) return
    const start = caret - (m[2] + m[3]).length
    const next = value.slice(0, start) + sg.insert + value.slice(caret)
    apply(next, start + sg.insert.length)
  }

  const onPaste = async (e: React.ClipboardEvent) => {
    const file = Array.from(e.clipboardData.files).find((f) => f.type.startsWith('image/'))
    if (!file) return
    e.preventDefault()
    setErr(null)
    setUploading(true)
    try {
      const b64: string = await new Promise((resolve, reject) => {
        const r = new FileReader()
        r.onload = () => resolve(String(r.result).split(',')[1] ?? '')
        r.onerror = () => reject(r.error)
        r.readAsDataURL(file)
      })
      const name = `imagem-${Date.now()}.${file.type.split('/')[1] || 'png'}`
      const res = await ado<{ url?: string }>({
        org,
        method: 'POST',
        path: `${prPath(project, pr.repository.name, pr.pullRequestId)}/attachments/${seg(name)}`,
        contentType: 'application/octet-stream',
        bodyEncoding: 'base64',
        body: b64
      })
      if (res.url) insertAtCaret(`![${name}](${res.url})`)
    } catch (ex) {
      setErr(errMsg(ex))
    } finally {
      setUploading(false)
    }
  }

  const btn = 'inline-flex size-6 items-center justify-center rounded-sm text-muted hover:bg-surface-2 hover:text-fg'
  return (
    <div ref={wrap} className="relative flex min-w-0 flex-col gap-1">
      <div className="flex flex-wrap items-center gap-0.5" role="toolbar" aria-label="Formatação">
        {TOOLS.map((t) => (
          <button key={t.key} type="button" title={t.title} aria-label={t.title} className={btn} onClick={() => wrapSelection(t.before, t.after, t.placeholder)}>
            <t.icon className="size-3.5" />
          </button>
        ))}
        {allowSuggestion && (
          <button type="button" title="Sugerir alteração de código" aria-label="Sugerir alteração de código" className={btn} onClick={() => insertAtCaret('\n```suggestion\n\n```\n')}>
            <Replace className="size-3.5" />
          </button>
        )}
        <span className="mx-1 h-4 border-l border-border" />
        <button type="button" title="Mencionar pessoa (@)" aria-label="Mencionar pessoa" className={btn} onClick={() => insertAtCaret('@')}>
          <AtSign className="size-3.5" />
        </button>
        <button type="button" title="Vincular work item (#)" aria-label="Vincular work item" className={btn} onClick={() => insertAtCaret('#')}>
          <Hash className="size-3.5" />
        </button>
        <button type="button" title="Vincular pull request (!)" aria-label="Vincular pull request" className={cx(btn, 'text-[13px] font-semibold')} onClick={() => insertAtCaret('!')}>
          !
        </button>
        {uploading && <span className="ml-2 text-[12px] text-muted">Enviando imagem…</span>}
      </div>
      <Textarea
        className={compact ? 'min-h-9' : 'min-h-20'}
        placeholder={placeholder}
        value={value}
        onChange={(e) => {
          onChange(e.target.value)
          setCaret(e.target.selectionStart)
          setDismissed(false)
        }}
        onSelect={(e) => setCaret((e.target as HTMLTextAreaElement).selectionStart)}
        onKeyDown={(e) => e.key === 'Escape' && setDismissed(true)}
        onPaste={onPaste}
      />
      {trigger && sugg.data && sugg.data.length > 0 && (
        <ul role="listbox" className="absolute top-full left-0 z-20 mt-1 max-h-56 w-96 max-w-full overflow-auto rounded-sm border border-border bg-surface py-1 shadow-[0_8px_24px_rgba(0,0,0,0.18)]">
          {sugg.data.map((s) => (
            <li key={s.key}>
              <button type="button" role="option" aria-selected={false} className="block w-full truncate px-3 py-1.5 text-left text-sm hover:bg-surface-2" onMouseDown={(e) => { e.preventDefault(); pick(s) }}>
                {s.label}
              </button>
            </li>
          ))}
        </ul>
      )}
      {err && <div className="text-[12px] text-fail-ink">{err}</div>}
    </div>
  )
}
