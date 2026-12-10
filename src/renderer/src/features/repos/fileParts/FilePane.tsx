import { History } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
// Arquivo aberto: abas Conteúdo, Histórico, Comparar e Blame; edição com diff, pré-visualização e commit.
import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button, Code, Empty, ErrorBox, Loading, Markdown, Tabs, Toolbar, cx } from '@/components/ui'
import { CodeEditor, DiffViewer } from '@/components/CodeEditor'
import { ado, saveBase64, seg, webUrl } from '@/lib/api'
import { repoKey, repoPath, shortHash, versionQuery, versionToStr, type GitItem, type GitRepo, type Version } from '../repoApi'
import { CommitDialog } from './CommitDialog'
import { DotsMenu, type MenuEntry } from './menu'
import { BlameTab, CompareTab, HistoryTab } from './tabs'
import { IMAGE_RE, MD_RE, baseName, copyText, formatBytes, textToBase64 } from './util'

export type FileTab = 'conteudo' | 'historico' | 'comparar' | 'blame'

interface FileData {
  isBinary: boolean
  contentType?: string
  data: string
}

function Segment<K extends string>({ value, onChange, options }: { value: K; onChange: (k: K) => void; options: { key: K; label: string }[] }) {
  return (
    <div className="inline-flex overflow-hidden rounded-sm border border-border">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          className={cx('h-7 px-2 text-[12px]', o.key === value ? 'bg-tint font-semibold' : 'bg-surface hover:bg-fill')}
          onClick={() => onChange(o.key)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Visualizador com numeração e âncoras de linha (#L10). */
function LinesView({ text, line, onLine }: { text: string; line: { from: number; to: number } | null; onLine: (n: number, shift: boolean) => void }) {
  const lines = text.split('\n')
  const shown = lines.length > 20000 ? lines.slice(0, 20000) : lines
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (line) ref.current?.querySelector('#L' + line.from)?.scrollIntoView({ block: 'center' })
  }, [line?.from]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div ref={ref} className="scroll h-full overflow-auto bg-surface font-mono text-[12.5px] leading-5">
      {shown.map((t, i) => {
        const n = i + 1
        const hl = !!line && n >= line.from && n <= line.to
        return (
          <div key={i} id={'L' + n} className={cx('flex', hl && 'bg-zone-progress/20')}>
            <button type="button" title={'Linha ' + n} className="w-14 shrink-0 select-none px-2 text-right text-muted hover:text-fg" onClick={(e) => onLine(n, e.shiftKey)}>
              {n}
            </button>
            <pre className="min-w-0 flex-1 whitespace-pre px-2">{t}</pre>
          </div>
        )
      })}
      {shown.length < lines.length && <div className="p-2 text-[12px] text-muted">Arquivo truncado em 20.000 linhas.</div>}
    </div>
  )
}

const versionCode = (v: Version) => (v.type === 'branch' ? 'GB' : v.type === 'tag' ? 'GT' : 'GC') + encodeURIComponent(v.name)

export function FilePane({
  org,
  project,
  repo,
  version,
  item,
  tab,
  onTab,
  line,
  onLine,
  menuFor,
  compareBase,
  onCompare,
  afterCommit
}: {
  org: string
  project: string
  repo: GitRepo
  version: Version
  item: GitItem
  tab: FileTab
  onTab: (t: FileTab) => void
  line: { from: number; to: number } | null
  onLine: (from: number | null, to?: number) => void
  menuFor: (item: GitItem) => MenuEntry[]
  compareBase?: string
  onCompare: (commitId: string) => void
  afterCommit: (branch: string) => void
}) {
  const content = useQuery({
    queryKey: repoKey(org, project, 'content', repo.name, versionToStr(version), item.path, item.objectId),
    queryFn: async (): Promise<FileData> => {
      const meta = await ado<{ content?: string; contentMetadata?: { isBinary?: boolean; contentType?: string } }>({
        org,
        path: `${repoPath(project, repo.name)}/items`,
        query: { path: item.path, includeContent: true, ...versionQuery(version) }
      })
      if (meta.contentMetadata?.isBinary) {
        const b64 = await ado<string>({
          org,
          path: `${repoPath(project, repo.name)}/items`,
          query: { path: item.path, download: true, ...versionQuery(version) },
          responseType: 'base64'
        })
        return { isBinary: true, contentType: meta.contentMetadata.contentType, data: b64 }
      }
      return { isBinary: false, contentType: meta.contentMetadata?.contentType, data: meta.content ?? '' }
    }
  })
  const isMd = MD_RE.test(item.path)
  const isSvg = /\.svg$/i.test(item.path)
  const [mode, setMode] = useState<'preview' | 'code' | 'lines'>(isMd || isSvg ? 'preview' : 'code')
  const [editing, setEditing] = useState(false)
  const [editTab, setEditTab] = useState<'conteudo' | 'preview' | 'diff'>('conteudo')
  const [draft, setDraft] = useState('')
  const [commitOpen, setCommitOpen] = useState(false)
  const [copied, setCopied] = useState<string | null>(null)

  useEffect(() => {
    setMode(isMd || isSvg ? 'preview' : 'code')
    setEditing(false)
  }, [item.path, isMd, isSvg])
  useEffect(() => {
    if (line && mode !== 'lines') setMode('lines')
  }, [line?.from]) // eslint-disable-line react-hooks/exhaustive-deps

  const flash = (k: string) => {
    setCopied(k)
    setTimeout(() => setCopied(null), 1500)
  }
  const portalLink = (n?: number, end?: number) =>
    webUrl(
      org,
      `${seg(project)}/_git/${seg(repo.name)}?path=${encodeURIComponent(item.path)}&version=${versionCode(version)}&_a=contents` +
        (n ? `&line=${n}&lineEnd=${(end ?? n) + 1}&lineStartColumn=1&lineEndColumn=1` : '')
    )

  const scope = { org, project, repo: repo.name, version, path: item.path }
  const data = content.data
  const isBinary = !!data?.isBinary
  const text = data?.data ?? ''
  const dirty = editing && draft !== text

  const download = () => {
    if (!data) return
    const b64 = data.isBinary ? data.data : textToBase64(data.data)
    saveBase64(b64, baseName(item.path), data.contentType ?? 'application/octet-stream')
  }

  const body = () => {
    if (content.isLoading) return <Loading label="Carregando arquivo…" />
    if (content.isError) return <ErrorBox error={content.error} onRetry={() => content.refetch()} />
    if (!data) return null
    if (editing) {
      return (
        <div className="flex min-h-0 flex-1 flex-col">
          <Tabs
            className="px-4"
            value={editTab}
            onChange={setEditTab}
            tabs={[
              { key: 'conteudo', label: 'Conteúdo' },
              { key: 'preview', label: 'Pré-visualização' },
              { key: 'diff', label: 'Destacar alterações' }
            ]}
          />
          <div className="min-h-0 flex-1">
            {editTab === 'conteudo' && <CodeEditor value={draft} onChange={setDraft} path={item.path} />}
            {editTab === 'preview' &&
              (isMd ? (
                <div className="scroll h-full overflow-auto p-4">
                  <Markdown>{draft}</Markdown>
                </div>
              ) : (
                <Empty title="Pré-visualização indisponível">A pré-visualização é para arquivos Markdown.</Empty>
              ))}
            {editTab === 'diff' && <DiffViewer original={text} modified={draft} path={item.path} sideBySide={false} />}
          </div>
        </div>
      )
    }
    if (isBinary) {
      return IMAGE_RE.test(item.path) && data.contentType?.startsWith('image/') ? (
        <div className="flex h-full items-center justify-center overflow-auto p-6">
          <img alt={item.path} className="max-h-full max-w-full" src={`data:${data.contentType};base64,${data.data}`} />
        </div>
      ) : (
        <Empty title="Arquivo binário">Use “Baixar” para abrir este arquivo.</Empty>
      )
    }
    if (mode === 'preview') {
      if (isMd)
        return (          <div className="scroll h-full overflow-auto p-4">
            <Markdown>{text}</Markdown>
          </div>
        )
      if (isSvg)
        return (
          <div className="flex h-full items-center justify-center overflow-auto bg-surface p-6">
            <img alt={item.path} className="max-h-full max-w-full" src={'data:image/svg+xml;base64,' + textToBase64(text)} />
          </div>
        )
    }
    if (mode === 'lines')
      return (
        <LinesView
          text={text}
          line={line}
          onLine={(n, shift) => (shift && line ? onLine(line.from, n) : onLine(n))}
        />
      )
    return <CodeEditor value={text} readOnly path={item.path} />
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Tabs
        className="px-4 pt-1"
        value={tab}
        onChange={onTab}
        tabs={[
          { key: 'conteudo', label: 'Conteúdo' },
          { key: 'historico', label: 'Histórico' },
          { key: 'comparar', label: 'Comparar' },
          { key: 'blame', label: 'Blame' }
        ]}
      />
      {tab === 'conteudo' && (
        <>
          <Toolbar className="py-2">
            <Code>{item.path}</Code>
            <Button size="sm" variant="ghost" icon={<AdoIcon name="Copy" className="size-3.5" />} onClick={() => void copyText(item.path).then(() => flash('path'))}>
              {copied === 'path' ? 'Copiado' : 'Copiar caminho'}
            </Button>
            <span className="text-[12px] text-muted">
              {formatBytes(item.size)} · {shortHash(item.objectId)}
            </span>
            {line && (
              <Button size="sm" variant="ghost" icon={<AdoIcon name="Link" className="size-3.5" />} onClick={() => void copyText(portalLink(line.from, line.to)).then(() => flash('line'))}>
                {copied === 'line' ? 'Copiado' : 'Copiar link da linha ' + line.from + (line.to > line.from ? '–' + line.to : '')}
              </Button>
            )}
            <div className="flex-1" />
            {!isBinary && !editing && data && (
              <Segment
                value={mode}
                onChange={(m) => {
                  setMode(m)
                  if (m !== 'lines') onLine(null)
                }}
                options={[...(isMd || isSvg ? [{ key: 'preview' as const, label: 'Renderizado' }] : []), { key: 'code' as const, label: 'Código' }, { key: 'lines' as const, label: 'Linhas' }]}
              />
            )}
            {!isBinary && !editing && data && (
              <Button
                size="sm"
                icon={<AdoIcon name="Edit" className="size-3.5" />}
                onClick={() => {
                  setDraft(text)
                  setEditTab('conteudo')
                  setEditing(true)
                }}
              >
                Editar
              </Button>
            )}
            {editing && (
              <>
                <Button size="sm" variant="primary" disabled={!dirty} onClick={() => setCommitOpen(true)}>
                  Commitar
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>
                  Cancelar
                </Button>
              </>
            )}
            {!editing && (
              <Button size="sm" variant="ghost" icon={<AdoIcon name="Download" className="size-3.5" />} onClick={download} disabled={!data}>
                Baixar
              </Button>
            )}
            {!editing && (
              <Button size="sm" variant="ghost" icon={<History className="size-3.5" />} onClick={() => onTab('historico')}>
                Histórico
              </Button>
            )}
            {!editing && <DotsMenu entries={menuFor(item)} title="Mais ações do arquivo" />}
          </Toolbar>
          <div className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1">{body()}</div>
          </div>
        </>
      )}
      {tab === 'historico' && <HistoryTab scope={scope} onCompare={onCompare} />}
      {tab === 'comparar' && <CompareTab scope={scope} initialBase={compareBase} binary={isBinary} />}
      {tab === 'blame' && (
        <BlameTab
          scope={scope}
          tip={item.objectId}
          binary={isBinary}
          line={line}
          onLine={(n) => onLine(n)}
          portalUrl={portalLink()}
        />
      )}
      <CommitDialog
        open={commitOpen}
        onClose={() => setCommitOpen(false)}
        title="Commitar alterações"
        org={org}
        project={project}
        repo={repo}
        version={version}
        defaultMessage={'Atualiza ' + baseName(item.path)}
        build={() => [{ changeType: 'edit', path: item.path, content: draft }]}
        onDone={(r) => {
          setCommitOpen(false)
          setEditing(false)
          afterCommit(r.branch)
        }}
      />
    </div>
  )
}
