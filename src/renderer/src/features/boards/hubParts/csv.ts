// Leitura de CSV e mapeamento das colunas para campos do work item.
/** Divide o texto em linhas e células; aceita aspas, vírgula, ponto e vírgula ou tab. */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '')
  const first = text.split(/\r?\n/, 1)[0] ?? ''
  const count = (ch: string) => first.split(ch).length - 1
  const delim = [';', '\t', ','].reduce((best, ch) => (count(ch) > count(best) ? ch : best), ',')
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"'
          i++
        } else quoted = false
      } else cell += c
    } else if (c === '"') quoted = true
    else if (c === delim) {
      row.push(cell)
      cell = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      cell = ''
      rows.push(row)
      row = []
    } else cell += c
  }
  if (cell !== '' || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''))
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9.]/g, '')

/** Cabeçalhos aceitos (inglês do portal e português) → referência do campo. "type" é tratado à parte. */
const HEADERS: Record<string, string> = {
  title: 'System.Title',
  titulo: 'System.Title',
  workitemtype: 'type',
  type: 'type',
  tipo: 'type',
  tipodeworkitem: 'type',
  state: 'System.State',
  estado: 'System.State',
  assignedto: 'System.AssignedTo',
  atribuidoa: 'System.AssignedTo',
  areapath: 'System.AreaPath',
  caminhodearea: 'System.AreaPath',
  area: 'System.AreaPath',
  iterationpath: 'System.IterationPath',
  caminhodaiteracao: 'System.IterationPath',
  iteracao: 'System.IterationPath',
  tags: 'System.Tags',
  description: 'System.Description',
  descricao: 'System.Description',
  priority: 'Microsoft.VSTS.Common.Priority',
  prioridade: 'Microsoft.VSTS.Common.Priority'
}

export function mapHeader(h: string): string | null {
  const n = norm(h)
  if (HEADERS[n]) return HEADERS[n]!
  // Referência completa do campo (ex.: Microsoft.VSTS.Common.Severity)
  if (/^[A-Za-z]+(\.[A-Za-z0-9]+)+$/.test(h.trim())) return h.trim()
  return null
}
