// Grafo de commits: calcula as "raias" (lanes) a partir dos pais de cada commit da página e desenha um SVG por linha.
import type { GitCommit } from '../repoApi'

export interface GraphRow {
  col: number
  /** Raias esperando um commit antes desta linha. */
  before: (string | null)[]
  /** Raias esperando um commit depois desta linha. */
  after: (string | null)[]
  /** Raias que recebem o 2º pai em diante (merge). */
  merges: number[]
  /** Outras raias que terminam neste commit (convergem). */
  joins: number[]
}

export const GRAPH_ROW_H = 32
const LANE_W = 14
const PAD = 9

export function buildGraph(commits: Pick<GitCommit, 'commitId' | 'parents'>[]): { rows: GraphRow[]; lanes: number } {
  const lanes: (string | null)[] = []
  const rows: GraphRow[] = []
  let max = 1
  for (const c of commits) {
    const before = [...lanes]
    let col = lanes.indexOf(c.commitId)
    if (col < 0) {
      col = lanes.indexOf(null)
      if (col < 0) {
        col = lanes.length
        lanes.push(null)
      }
    }
    const joins: number[] = []
    lanes.forEach((id, i) => {
      if (id === c.commitId && i !== col) joins.push(i)
    })
    for (const j of joins) lanes[j] = null
    const parents = c.parents ?? []
    lanes[col] = parents[0] ?? null
    const merges: number[] = []
    for (const p of parents.slice(1)) {
      let k = lanes.indexOf(p)
      if (k < 0) {
        k = lanes.indexOf(null)
        if (k < 0) {
          k = lanes.length
          lanes.push(p)
        } else lanes[k] = p
      }
      merges.push(k)
    }
    while (lanes.length > 0 && lanes[lanes.length - 1] === null) lanes.pop()
    max = Math.max(max, before.length, lanes.length, col + 1, ...merges.map((m) => m + 1))
    rows.push({ col, before, after: [...lanes], merges, joins })
  }
  return { rows, lanes: max }
}

const TONES = ['text-fg', 'text-done-ink', 'text-progress-ink', 'text-fail-ink', 'text-muted']
const tone = (i: number) => TONES[i % TONES.length]
const x = (i: number) => PAD + i * LANE_W

export const graphWidth = (lanes: number) => PAD * 2 + Math.max(0, lanes - 1) * LANE_W

/** Célula de uma linha do grafo. */
export function GraphCell({ row, lanes }: { row: GraphRow; lanes: number }) {
  const h = GRAPH_ROW_H
  const mid = h / 2
  const w = graphWidth(lanes)
  const cx0 = x(row.col)
  const curve = (x1: number, y1: number, x2: number, y2: number) => `M${x1},${y1} C${x1},${(y1 + y2) / 2} ${x2},${(y1 + y2) / 2} ${x2},${y2}`
  const through: number[] = []
  row.before.forEach((id, i) => {
    if (id && i !== row.col && !row.joins.includes(i) && row.after[i] === id) through.push(i)
  })
  return (
    <svg width={w} height={h} className="block" aria-hidden>
      {through.map((i) => (
        <path key={`t${i}`} d={`M${x(i)},0 V${h}`} className={tone(i)} stroke="currentColor" strokeWidth={1.5} fill="none" />
      ))}
      {row.before[row.col] && <path d={`M${cx0},0 V${mid}`} className={tone(row.col)} stroke="currentColor" strokeWidth={1.5} fill="none" />}
      {row.joins.map((i) => (
        <path key={`j${i}`} d={curve(x(i), 0, cx0, mid)} className={tone(i)} stroke="currentColor" strokeWidth={1.5} fill="none" />
      ))}
      {row.after[row.col] && <path d={`M${cx0},${mid} V${h}`} className={tone(row.col)} stroke="currentColor" strokeWidth={1.5} fill="none" />}
      {row.merges.map((k) => (
        <path key={`m${k}`} d={curve(cx0, mid, x(k), h)} className={tone(k)} stroke="currentColor" strokeWidth={1.5} fill="none" />
      ))}
      <circle cx={cx0} cy={mid} r={4} className={tone(row.col)} fill="currentColor" stroke="var(--color-surface, white)" strokeWidth={1.5} />
    </svg>
  )
}
