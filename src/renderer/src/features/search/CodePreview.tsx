import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { Button, Code, Empty, ErrorBox, ExternalButton, IconButton, Loading, cx } from '@/components/ui'
import { ado, seg, webUrl } from '@/lib/api'
import { useTabs } from '@/tabs/context'
import type { CodeResult } from './types'

interface MatchRange {
  start: number
  end: number
}

function computeRanges(content: string, item: CodeResult, searchText: string): MatchRange[] {
  const apiMatches = (item.matches?.content ?? [])
    .filter((m) => typeof m.charOffset === 'number' && typeof m.length === 'number' && m.length > 0 && m.charOffset >= 0 && m.charOffset + m.length <= content.length)
    .map((m) => ({ start: m.charOffset, end: m.charOffset + m.length }))
    .sort((a, b) => a.start - b.start)

  if (apiMatches.length > 0) return apiMatches

  const terms = searchText
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t && !/^[a-z]+:/i.test(t))
    .map((t) => t.replace(/^["']|["']$/g, ''))
    .filter((t) => t.length >= 2)

  if (terms.length === 0) return []
  const lower = content.toLowerCase()
  const out: MatchRange[] = []
  for (const term of terms) {
    const q = term.toLowerCase()
    let pos = 0
    while (pos < lower.length) {
      const idx = lower.indexOf(q, pos)
      if (idx < 0) break
      out.push({ start: idx, end: idx + q.length })
      pos = idx + q.length
      if (out.length >= 500) break
    }
  }
  return out.sort((a, b) => a.start - b.start)
}

export function CodePreview({ org, item, searchText }: { org: string; item: CodeResult; searchText: string }) {
  const navigate = useNavigate()
  const { openTab } = useTabs()
  const branch = item.versions?.[0]?.branchName
  const repoRef = item.repository.id || item.repository.name
  const [activeIdx, setActiveIdx] = useState(0)
  const activeRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    setActiveIdx(0)
  }, [item.repository.id, item.path, branch])

  const fileQuery = useQuery({
    queryKey: ['search', 'file', org, item.project.name, repoRef, item.path, branch ?? ''],
    queryFn: () =>
      ado<{ content?: string; contentMetadata?: { isBinary?: boolean; contentType?: string } }>({
        org,
        path: `${seg(item.project.name)}/_apis/git/repositories/${seg(repoRef)}/items`,
        query: {
          path: item.path,
          includeContent: true,
          ...(branch ? { 'versionDescriptor.version': branch, 'versionDescriptor.versionType': 'branch' } : {})
        }
      })
  })

  const content = fileQuery.data?.content ?? ''
  const isBinary = !!fileQuery.data?.contentMetadata?.isBinary
  const ranges = useMemo(() => (content ? computeRanges(content, item, searchText) : []), [content, item, searchText])

  useEffect(() => {
    if (activeRef.current) {
      activeRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }
  }, [activeIdx, content])

  const lines = useMemo(() => {
    if (!content) return []
    const rawLines = content.split(/\r?\n/)
    const lineStarts: number[] = []
    let offset = 0
    for (let i = 0; i < rawLines.length; i++) {
      lineStarts.push(offset)
      const sepLen = content[offset + rawLines[i]!.length] === '\r' ? 2 : 1
      offset += rawLines[i]!.length + sepLen
    }

    return rawLines.map((lineText, lineIndex) => {
      const lineStart = lineStarts[lineIndex]!
      const lineEnd = lineStart + lineText.length
      const parts: ReactNode[] = []
      let cursor = lineStart

      ranges.forEach((r, matchIdx) => {
        if (r.end <= lineStart || r.start >= lineEnd) return
        const s = Math.max(r.start, lineStart)
        const e = Math.min(r.end, lineEnd)
        if (s > cursor) parts.push(<Fragment key={`t-${cursor}`}>{content.slice(cursor, s)}</Fragment>)
        const isCurrent = matchIdx === activeIdx
        parts.push(
          <mark
            key={`m-${matchIdx}-${s}`}
            ref={isCurrent ? activeRef : undefined}
            className={cx(
              'rounded-[2px] px-0.5 text-fg',
              isCurrent ? 'bg-zone-progress/60 ring-1 ring-zone-progress font-semibold' : 'bg-zone-progress/25'
            )}
          >
            {content.slice(s, e)}
          </mark>
        )
        cursor = e
      })

      if (cursor < lineEnd) parts.push(<Fragment key={`t-end-${cursor}`}>{content.slice(cursor, lineEnd)}</Fragment>)
      return { num: lineIndex + 1, nodes: parts.length ? parts : lineText }
    })
  }, [content, ranges, activeIdx])

  const filesRoute = `/${org}/${seg(item.project.name)}/repos/files/${seg(item.repository.name)}${item.path.split('/').map(encodeURIComponent).join('/')}`
  const portalUrl = webUrl(
    org,
    `${seg(item.project.name)}/_git/${seg(item.repository.name)}?path=${encodeURIComponent(item.path)}${branch ? `&version=GB${encodeURIComponent(branch)}` : ''}`
  )

  const prevMatch = () => setActiveIdx((i) => (ranges.length ? (i - 1 + ranges.length) % ranges.length : 0))
  const nextMatch = () => setActiveIdx((i) => (ranges.length ? (i + 1) % ranges.length : 0))

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2.5">
        <AdoIcon name="FileCode" size={16} className="shrink-0 text-muted" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate font-semibold">{item.fileName}</span>
            <Code className="max-w-[320px] truncate">{item.path}</Code>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[12px] text-muted">
            <span>{item.project.name}</span>
            <span>·</span>
            <span>{item.repository.name}</span>
            {branch && (
              <>
                <span>·</span>
                <span>{branch}</span>
              </>
            )}
          </div>
        </div>

        {ranges.length > 0 && (
          <div className="flex items-center gap-1 rounded-sm border border-border bg-bg px-1.5 py-0.5">
            <span className="narrow px-1 text-[12px] font-semibold">
              {activeIdx + 1} / {ranges.length}
            </span>
            <IconButton title="Ocorrência anterior" onClick={prevMatch} className="size-6">
              <AdoIcon name="ChevronUp" size={14} />
            </IconButton>
            <IconButton title="Próxima ocorrência" onClick={nextMatch} className="size-6">
              <AdoIcon name="ChevronDown" size={14} />
            </IconButton>
          </div>
        )}

        <Button
          size="sm"
          icon={<AdoIcon name="FabricFolder" size={14} />}
          onClick={(e) => {
            if (e.ctrlKey || e.metaKey) openTab(filesRoute, { background: true })
            else navigate(filesRoute)
          }}
        >
          Abrir em Arquivos
        </Button>
        <ExternalButton url={portalUrl} />
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {fileQuery.isLoading ? (
          <Loading label="Carregando arquivo…" />
        ) : fileQuery.isError ? (
          <ErrorBox error={fileQuery.error} onRetry={() => fileQuery.refetch()} />
        ) : isBinary ? (
          <Empty title="Arquivo binário">A pré-visualização de texto não está disponível para este arquivo.</Empty>
        ) : !content ? (
          <Empty title="Arquivo vazio" />
        ) : (
          <table className="w-full border-collapse font-mono text-[12.5px] leading-5">
            <tbody>
              {lines.map((line) => (
                <tr key={line.num} className="hover:bg-surface-2">
                  <td className="narrow w-12 select-none border-r border-border px-2 text-right align-top text-[12px] text-muted">
                    {line.num}
                  </td>
                  <td className="whitespace-pre px-3 align-top">{line.nodes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
