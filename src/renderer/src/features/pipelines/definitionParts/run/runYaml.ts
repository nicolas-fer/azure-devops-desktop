// Parser local do azure-pipelines.yml para o modal "Executar pipeline" (parâmetros com tipo, default multi-linha, values e recursos).
import { parseYamlMeta } from '../../lib'

export interface RunParam {
  name: string
  displayName?: string
  type: string
  default?: string
  values?: string[]
}

export interface RunResource {
  kind: 'repositories' | 'pipelines' | 'containers'
  alias: string
  /** Ref/versão padrão declarada no YAML (informativo). */
  ref?: string
}

export interface RunYamlMeta {
  parameters: RunParam[]
  resources: RunResource[]
  stages: string[]
}

type Fields = Record<string, string | string[]>

const isBlank = (l: string) => !l.trim() || l.trim().startsWith('#')
const indentOf = (l: string) => l.length - l.trimStart().length
const str = (v: string | string[] | undefined) => (typeof v === 'string' ? v : undefined)
const arr = (v: string | string[] | undefined) => (Array.isArray(v) ? v : undefined)

function unquote(v: string): string {
  const t = v.trim()
  if (t.length >= 2 && (t[0] === '"' || t[0] === "'") && t.endsWith(t[0])) return t.slice(1, -1)
  return t.replace(/\s+#.*$/, '').trim()
}

function baseIndent(lines: string[]): number {
  const ne = lines.filter((l) => !isBlank(l))
  return ne.length ? Math.min(...ne.map(indentOf)) : 0
}

function dedent(lines: string[]): string[] {
  const ne = lines.filter((l) => l.trim())
  const min = ne.length ? Math.min(...ne.map(indentOf)) : 0
  return lines.map((l) => l.slice(Math.min(min, indentOf(l))))
}

/** Linhas filhas da chave `key` (no nível de indentação do bloco). */
function blockOf(lines: string[], key: string): string[] {
  const base = baseIndent(lines)
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!
    if (isBlank(l) || indentOf(l) !== base) continue
    const m = l.trim().match(/^([\w.-]+):\s*(.*)$/)
    if (!m || m[1] !== key) continue
    const raw = m[2]!.trim()
    if (raw && !raw.startsWith('#')) return []
    const out: string[] = []
    for (let j = i + 1; j < lines.length; j++) {
      const s = lines[j]!
      if (isBlank(s)) {
        out.push(s)
        continue
      }
      const ind = indentOf(s)
      if (ind > base || (ind === base && s.trim().startsWith('-'))) out.push(s)
      else break
    }
    return out
  }
  return []
}

/** Campos de um mapeamento: escalares, listas (values) e blocos literais (| e >). */
function parseFields(lines: string[], keyIndent: number): Fields {
  const out: Fields = {}
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!
    if (isBlank(l) || indentOf(l) !== keyIndent) continue
    const m = l.trim().match(/^([\w.-]+):\s*(.*)$/)
    if (!m) continue
    const key = m[1]!
    const raw = m[2]!.trim()
    const nested: string[] = []
    let j = i + 1
    while (j < lines.length && (isBlank(lines[j]!) || indentOf(lines[j]!) > keyIndent)) {
      nested.push(lines[j]!)
      j++
    }
    i = j - 1
    while (nested.length && !nested[nested.length - 1]!.trim()) nested.pop()

    if (/^[|>][-+]?$/.test(raw)) {
      const body = dedent(nested).map((s) => s.trimEnd())
      out[key] = raw[0] === '|' ? body.join('\n') : body.join(' ')
    } else if (raw === '') {
      const content = nested.filter((s) => s.trim())
      const items = content.filter((s) => s.trim().startsWith('-'))
      if (content.length && items.length === content.length) out[key] = items.map((s) => unquote(s.trim().replace(/^-\s*/, '')))
      else out[key] = dedent(nested).join('\n').trimEnd()
    } else if (raw.startsWith('[') && raw.endsWith(']')) {
      out[key] = raw.slice(1, -1).split(',').map(unquote).filter(Boolean)
    } else {
      out[key] = unquote(raw)
    }
  }
  return out
}

/** Itens de uma lista ("- chave: valor ..."), cada um como mapa de campos. */
function parseItems(lines: string[]): Fields[] {
  const base = baseIndent(lines)
  const chunks: string[][] = []
  for (const l of lines) {
    if (isBlank(l)) {
      if (chunks.length) chunks[chunks.length - 1]!.push(l)
      continue
    }
    if (indentOf(l) === base && l.trim().startsWith('-')) chunks.push([l])
    else if (chunks.length) chunks[chunks.length - 1]!.push(l)
  }
  return chunks.map((c) => {
    const first = c[0]!
    const after = first.slice(base + 1)
    const keyIndent = base + 1 + (after.length - after.trimStart().length)
    const body = [' '.repeat(keyIndent) + first.slice(keyIndent), ...c.slice(1)]
    return parseFields(body, keyIndent)
  })
}

export function parseRunYaml(text: string): RunYamlMeta {
  const lines = text.replace(/\t/g, '  ').split(/\r?\n/)

  const parameters: RunParam[] = []
  for (const f of parseItems(blockOf(lines, 'parameters'))) {
    const name = str(f.name)
    if (!name) continue
    parameters.push({
      name,
      displayName: str(f.displayName),
      type: str(f.type) || 'string',
      default: str(f.default),
      values: arr(f.values)
    })
  }

  const resLines = blockOf(lines, 'resources')
  const resources: RunResource[] = []
  const kinds: [RunResource['kind'], string][] = [
    ['repositories', 'repository'],
    ['pipelines', 'pipeline'],
    ['containers', 'container']
  ]
  for (const [kind, keyName] of kinds) {
    for (const f of parseItems(blockOf(resLines, kind))) {
      const alias = str(f[keyName])
      if (!alias || alias === 'self' || alias === 'none') continue
      resources.push({ kind, alias, ref: str(f.ref) ?? str(f.version) ?? str(f.branch) })
    }
  }

  return { parameters, resources, stages: parseYamlMeta(text).stages }
}

/** Valor do parâmetro no corpo do Run: boolean, number e object seguem o tipo; o resto vai como texto. */
export function toTemplateValue(type: string, raw: string): unknown {
  if (type === 'boolean') return raw === 'true'
  if (type === 'number') {
    const n = Number(raw)
    return raw.trim() !== '' && Number.isFinite(n) ? n : raw
  }
  if (type === 'object') {
    try {
      return JSON.parse(raw)
    } catch {
      return raw
    }
  }
  return raw
}
