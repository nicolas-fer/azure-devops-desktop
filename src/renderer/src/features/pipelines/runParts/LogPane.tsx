// Visualizador de log: número de linha, cores ANSI, grupos recolhíveis, busca, link por linha, log bruto, download e seguir ao vivo.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button, Input, cx } from '@/components/ui'
import { parseAnsi, stripAnsi, type AnsiSeg, type AnsiState } from './ansi'
import { copyText, downloadText } from './util'
import { AdoIcon } from '@/components/AdoIcon'

const LH = 18
const TS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z\s?/

interface Row {
  n: number
  ts: string
  body: string
  segs: AnsiSeg[]
  kind: 'plain' | 'error' | 'warning' | 'section' | 'command' | 'debug' | 'group'
  depth: number
  /** Para kind=group: índice da linha do cabeçalho; demais: grupo imediato (ou -1). */
  group: number
  /** Cadeia de grupos ancestrais (índices). */
  ancestors: number[]
  hasError?: boolean
  size?: number
}

const KIND_CLS: Record<string, string> = {
  error: 'text-fail-ink bg-zone-fail/10',
  warning: 'text-progress-ink bg-zone-progress/10',
  section: 'font-semibold text-fg bg-surface-2',
  group: 'font-semibold text-fg bg-surface-2/60',
  command: 'text-link',
  debug: 'text-muted'
}

function parseLog(text: string): Row[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  if (lines.length && lines[lines.length - 1] === '') lines.pop()
  const rows: Row[] = []
  const stack: number[] = []
  let st: AnsiState = {}
  lines.forEach((raw, i) => {
    const tsm = raw.match(TS)
    const ts = tsm ? tsm[0].trim() : ''
    let body = tsm ? raw.slice(tsm[0].length) : raw
    let kind: Row['kind'] = 'plain'
    const tag = body.match(/^##\[(error|warning|section|group|endgroup|command|debug)\]/)
    const ancestors = [...stack]
    if (tag) {
      const t = tag[1]!
      body = body.slice(tag[0].length)
      if (t === 'endgroup') {
        stack.pop()
        // Linha de fechamento não aparece.
        rows.push({ n: i + 1, ts, body: '', segs: [], kind: 'plain', depth: -1, group: -1, ancestors })
        return
      }
      if (t === 'group') {
        kind = 'group'
        const r: Row = { n: i + 1, ts, body, segs: [], kind, depth: ancestors.length, group: i, ancestors }
        const p = parseAnsi(body, {})
        r.segs = p.segs
        rows.push(r)
        stack.push(i)
        return
      }
      kind = t as Row['kind']
    } else if (/^\s*(##\[error\]|Error:)/.test(body)) kind = 'error'
    const p = parseAnsi(body, st)
    st = p.end
    rows.push({ n: i + 1, ts, body, segs: p.segs, kind, depth: ancestors.length, group: ancestors.length ? ancestors[ancestors.length - 1]! : -1, ancestors })
  })
  // Marca grupos que contêm erro e o tamanho de cada grupo.
  for (const r of rows) {
    if (r.depth < 0) continue
    for (const g of r.ancestors) {
      const gr = rows[g]!
      gr.size = (gr.size ?? 0) + 1
      if (r.kind === 'error') gr.hasError = true
    }
  }
  return rows
}

export function LogPane({
  text,
  running,
  title,
  fileName,
  lineUrl,
  focusText,
  emptyLabel = 'Sem conteúdo de log'
}: {
  text: string | undefined
  running?: boolean
  title?: string
  fileName: string
  /** Gera o link web da linha n (copiado ao clicar no número). */
  lineUrl?: (n: number) => string
  /** Texto que deve ser localizado e destacado ao abrir (link de erro/aviso). */
  focusText?: string
  emptyLabel?: string
}) {
  const [query, setQuery] = useState('')
  const [cur, setCur] = useState(0)
  const [follow, setFollow] = useState(true)
  const [showTs, setShowTs] = useState(false)
  const [raw, setRaw] = useState(false)
  const [toggled, setToggled] = useState<Set<number>>(new Set())
  const [allOpen, setAllOpen] = useState<boolean | null>(null)
  const [highlight, setHighlight] = useState<number | null>(null)
  const [copied, setCopied] = useState(false)
  const [scrollTop, setScrollTop] = useState(0)
  const [height, setHeight] = useState(480)
  const boxRef = useRef<HTMLDivElement | null>(null)

  const rows = useMemo(() => parseLog(text ?? ''), [text])
  const q = query.trim().toLowerCase()

  const isOpen = (g: number) => {
    if (q) return true
    const r = rows[g]!
    const base = allOpen ?? !!r.hasError
    return toggled.has(g) ? !base : base
  }

  const visible = useMemo(() => {
    const out: number[] = []
    rows.forEach((r, idx) => {
      if (r.depth < 0) return
      for (const g of r.ancestors) if (!isOpen(g)) return
      out.push(idx)
    })
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, toggled, allOpen, q])

  const matches = useMemo(() => {
    if (!q) return [] as number[]
    const out: number[] = []
    visible.forEach((idx, vi) => {
      if (stripAnsi(rows[idx]!.body).toLowerCase().includes(q)) out.push(vi)
    })
    return out
  }, [q, visible, rows])

  const scrollToVisible = (vi: number) => {
    const el = boxRef.current
    if (el) el.scrollTop = Math.max(0, vi * LH - el.clientHeight / 2)
  }

  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    setHeight(el.clientHeight)
    const ro = new ResizeObserver(() => setHeight(el.clientHeight))
    ro.observe(el)
    return () => ro.disconnect()
  }, [raw])

  // Seguir ao vivo: acompanha o fim enquanto o log cresce.
  useEffect(() => {
    if (running && follow && !raw && boxRef.current) boxRef.current.scrollTop = boxRef.current.scrollHeight
  }, [rows, running, follow, raw, visible.length])

  // Link de erro/aviso: localiza a linha, abre o grupo que a contém e rola até ela.
  useEffect(() => {
    if (!focusText || !rows.length) return
    const needle = stripAnsi(focusText).slice(0, 80).toLowerCase()
    const idx = rows.findIndex((r) => r.depth >= 0 && stripAnsi(r.body).toLowerCase().includes(needle))
    if (idx < 0) return
    setFollow(false)
    setHighlight(rows[idx]!.n)
    setToggled((t) => {
      const n = new Set(t)
      for (const g of rows[idx]!.ancestors) if (!(allOpen ?? !!rows[g]!.hasError)) n.add(g)
      return n
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusText, rows.length > 0])

  useEffect(() => {
    if (highlight === null) return
    const vi = visible.findIndex((idx) => rows[idx]!.n === highlight)
    if (vi >= 0) scrollToVisible(vi)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlight, visible.length])

  useEffect(() => setCur(0), [q])

  const go = (d: number) => {
    if (!matches.length) return
    const n = (cur + d + matches.length) % matches.length
    setCur(n)
    scrollToVisible(matches[n]!)
  }

  const start = Math.max(0, Math.floor(scrollTop / LH) - 20)
  const end = Math.min(visible.length, Math.ceil((scrollTop + height) / LH) + 20)
  const matchSet = useMemo(() => new Set(matches), [matches])

  const copyLink = async (n: number) => {
    setHighlight(n)
    if (lineUrl && (await copyText(lineUrl(n)))) {
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col rounded-md bg-surface shadow-sm">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-2 py-1">
        {title && <span className="mr-2 max-w-64 truncate text-[12px] font-semibold">{title}</span>}
        <div className="relative w-52">
          <AdoIcon name="Search" size={14} className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-muted" />
          <Input
            aria-label="Buscar no log"
            placeholder="Buscar no log"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && go(e.shiftKey ? -1 : 1)}
            className="h-7 pl-7 text-[12px]"
          />
        </div>
        {q && (
          <>
            <span className="narrow text-[12px] text-muted">{matches.length ? `${cur + 1} de ${matches.length}` : '0 resultados'}</span>
            <button type="button" aria-label="Resultado anterior" className="text-muted hover:text-fg" onClick={() => go(-1)}>
              <AdoIcon name="ChevronUp" size={16} />
            </button>
            <button type="button" aria-label="Próximo resultado" className="text-muted hover:text-fg" onClick={() => go(1)}>
              <AdoIcon name="ChevronDown" size={16} />
            </button>
          </>
        )}
        <label className="flex items-center gap-1 text-[12px] text-muted">
          <input type="checkbox" checked={showTs} onChange={(e) => setShowTs(e.target.checked)} />
          Horários
        </label>
        <button type="button" className="text-[12px] text-muted hover:text-fg" onClick={() => { setAllOpen(true); setToggled(new Set()) }}>
          Expandir grupos
        </button>
        <button type="button" className="text-[12px] text-muted hover:text-fg" onClick={() => { setAllOpen(false); setToggled(new Set()) }}>
          Recolher grupos
        </button>
        <div className="flex-1" />
        {copied && <span className="text-[12px] text-zone-done">Link copiado</span>}
        {running && (
          <label className="flex items-center gap-1 text-[12px] text-muted">
            <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} />
            Seguir ao vivo
          </label>
        )}
        <Button size="sm" variant="ghost" icon={<AdoIcon name="TextDocument" size={14} />} onClick={() => setRaw((v) => !v)}>
          {raw ? 'Log formatado' : 'Ver log bruto'}
        </Button>
        <Button size="sm" variant="ghost" icon={<AdoIcon name="Download" size={14} />} disabled={!text} onClick={() => downloadText(fileName, text ?? '')}>
          Baixar
        </Button>
      </div>
      {raw ? (
        <textarea readOnly value={text ?? ''} aria-label="Log bruto" className="min-h-0 flex-1 resize-none bg-bg p-2 font-mono text-[12.5px] leading-[18px] whitespace-pre outline-none" />
      ) : (
        <div
          ref={boxRef}
          className="min-h-0 flex-1 overflow-auto bg-bg font-mono text-[12.5px]"
          onScroll={(e) => {
            const el = e.currentTarget
            setScrollTop(el.scrollTop)
            if (running && follow && el.scrollHeight - el.scrollTop - el.clientHeight > 80) setFollow(false)
          }}
        >
          {visible.length === 0 ? (
            <div className="px-3 py-3 text-muted">{emptyLabel}</div>
          ) : (
            <div style={{ height: visible.length * LH, minWidth: 'max-content', position: 'relative' }}>
              <div style={{ transform: `translateY(${start * LH}px)` }}>
                {visible.slice(start, end).map((idx, k) => {
                  const r = rows[idx]!
                  const vi = start + k
                  const isMatch = matchSet.has(vi)
                  const isCur = isMatch && matches[cur] === vi
                  return (
                    <div
                      key={r.n}
                      style={{ height: LH, lineHeight: `${LH}px` }}
                      className={cx(
                        'flex whitespace-pre',
                        KIND_CLS[r.kind],
                        highlight === r.n && 'outline outline-1 -outline-offset-1 outline-accent',
                        isMatch && 'bg-zone-progress/20',
                        isCur && 'bg-zone-progress/40'
                      )}
                    >
                      <button
                        type="button"
                        title={lineUrl ? 'Copiar link da linha' : undefined}
                        onClick={() => copyLink(r.n)}
                        className="group w-14 min-w-14 shrink-0 px-2 text-right text-muted select-none hover:text-fg"
                      >
                        <span className="group-hover:hidden">{r.n}</span>
                        <AdoIcon name="Link" size={12} className="ml-auto hidden group-hover:block" />
                      </button>
                      {showTs && <span className="mr-2 shrink-0 text-muted">{r.ts.slice(11, 23)}</span>}
                      <span style={{ paddingLeft: r.depth * 14 }} className="pr-3">
                        {r.kind === 'group' ? (
                          <button type="button" className="inline-flex items-center gap-1" onClick={() => setToggled((t) => { const n = new Set(t); if (n.has(idx)) n.delete(idx); else n.add(idx); return n })}>
                            {isOpen(idx) ? <AdoIcon name="ChevronDown" size={14} /> : <AdoIcon name="ChevronRight" size={14} />}
                            {r.segs.map((s, j) => <span key={j} style={s.style}>{s.text}</span>)}
                            {r.size ? <span className="ml-2 text-[12px] font-normal text-muted">{r.size} linha(s)</span> : null}
                          </button>
                        ) : (
                          r.segs.map((s, j) => <span key={j} style={s.style}>{s.text}</span>)
                        )}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
