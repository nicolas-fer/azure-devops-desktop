// Parser mínimo de sequências ANSI SGR (cores e negrito) para o visualizador de log.
import type { CSSProperties } from 'react'

export interface AnsiState {
  fg?: string
  bg?: string
  bold?: boolean
  dim?: boolean
  italic?: boolean
  underline?: boolean
}

export interface AnsiSeg {
  text: string
  style?: CSSProperties
}

const BASE = ['#6b7280', '#dc4a4a', '#3fa968', '#c99a1d', '#4a8be0', '#b868d0', '#2fb5c4', '#9ca3af']
const BRIGHT = ['#8b94a3', '#f06b6b', '#5cc886', '#e3b93e', '#6ba4f0', '#d08be6', '#52d0de', '#d1d5db']

function color256(n: number): string | undefined {
  if (n < 0 || n > 255) return undefined
  if (n < 8) return BASE[n]
  if (n < 16) return BRIGHT[n - 8]
  if (n >= 232) {
    const v = 8 + (n - 232) * 10
    return `rgb(${v},${v},${v})`
  }
  const i = n - 16
  const f = (x: number) => (x === 0 ? 0 : 55 + x * 40)
  return `rgb(${f(Math.floor(i / 36))},${f(Math.floor((i % 36) / 6))},${f(i % 6)})`
}

function applyCodes(st: AnsiState, codes: number[]): AnsiState {
  const s = { ...st }
  for (let i = 0; i < codes.length; i++) {
    const c = codes[i]!
    if (c === 0) {
      delete s.fg
      delete s.bg
      s.bold = s.dim = s.italic = s.underline = false
    } else if (c === 1) s.bold = true
    else if (c === 2) s.dim = true
    else if (c === 3) s.italic = true
    else if (c === 4) s.underline = true
    else if (c === 22) s.bold = s.dim = false
    else if (c === 23) s.italic = false
    else if (c === 24) s.underline = false
    else if (c >= 30 && c <= 37) s.fg = BASE[c - 30]
    else if (c >= 90 && c <= 97) s.fg = BRIGHT[c - 90]
    else if (c >= 40 && c <= 47) s.bg = BASE[c - 40]
    else if (c >= 100 && c <= 107) s.bg = BRIGHT[c - 100]
    else if (c === 39) delete s.fg
    else if (c === 49) delete s.bg
    else if ((c === 38 || c === 48) && codes[i + 1] === 5) {
      const col = color256(codes[i + 2] ?? -1)
      if (c === 38) s.fg = col
      else s.bg = col
      i += 2
    } else if ((c === 38 || c === 48) && codes[i + 1] === 2) {
      const col = `rgb(${codes[i + 2] ?? 0},${codes[i + 3] ?? 0},${codes[i + 4] ?? 0})`
      if (c === 38) s.fg = col
      else s.bg = col
      i += 4
    }
  }
  return s
}

function styleOf(st: AnsiState): CSSProperties | undefined {
  const o: CSSProperties = {}
  if (st.fg) o.color = st.fg
  if (st.bg) o.backgroundColor = st.bg
  if (st.bold) o.fontWeight = 700
  if (st.dim) o.opacity = 0.7
  if (st.italic) o.fontStyle = 'italic'
  if (st.underline) o.textDecoration = 'underline'
  return Object.keys(o).length ? o : undefined
}

// eslint-disable-next-line no-control-regex
const SGR = /\u001b\[([0-9;]*)m/g
// eslint-disable-next-line no-control-regex
const OTHER_CSI = /\u001b\[[0-9;?]*[A-Za-ln-z]/g

/** Converte uma linha em trechos estilizados; devolve também o estado ao fim da linha (cores atravessam linhas). */
export function parseAnsi(line: string, start: AnsiState): { segs: AnsiSeg[]; end: AnsiState } {
  const clean = line.replace(OTHER_CSI, '')
  if (!clean.includes('\u001b[') && !clean.includes('\u001b')) {
    return { segs: [{ text: clean, style: styleOf(start) }], end: start }
  }
  const segs: AnsiSeg[] = []
  let st = start
  let last = 0
  for (const m of clean.matchAll(SGR)) {
    if (m.index! > last) segs.push({ text: clean.slice(last, m.index), style: styleOf(st) })
    const codes = (m[1] ?? '').split(';').map((x) => (x === '' ? 0 : Number(x)))
    st = applyCodes(st, codes)
    last = m.index! + m[0].length
  }
  if (last < clean.length) segs.push({ text: clean.slice(last).replace(/\u001b/g, ''), style: styleOf(st) })
  return { segs, end: st }
}

/** Remove sequências ANSI de um texto. */
export const stripAnsi = (s: string) => s.replace(SGR, '').replace(OTHER_CSI, '')
