// Árvore por pastas (trecho antes da barra) para listas de branches e tags.
export type TreeItem<T> =
  | { kind: 'folder'; path: string; name: string; depth: number; count: number; closed: boolean }
  | { kind: 'leaf'; depth: number; label: string; row: T }

interface Dir<T> {
  folders: Map<string, Dir<T>>
  leaves: { label: string; row: T }[]
  total: number
}

/** Achata a árvore em linhas (pastas e folhas). Pastas em `collapsed` ficam recolhidas. */
export function flattenTree<T>(rows: T[], nameOf: (r: T) => string, collapsed: Set<string>): TreeItem<T>[] {
  const root: Dir<T> = { folders: new Map(), leaves: [], total: 0 }
  for (const row of rows) {
    const parts = nameOf(row).split('/')
    let cur = root
    cur.total++
    for (const p of parts.slice(0, -1)) {
      if (!cur.folders.has(p)) cur.folders.set(p, { folders: new Map(), leaves: [], total: 0 })
      cur = cur.folders.get(p)!
      cur.total++
    }
    cur.leaves.push({ label: parts[parts.length - 1] ?? '', row })
  }
  const out: TreeItem<T>[] = []
  const walk = (d: Dir<T>, prefix: string, depth: number) => {
    for (const [name, sub] of [...d.folders.entries()].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'))) {
      const path = prefix + name
      const closed = collapsed.has(path)
      out.push({ kind: 'folder', path, name, depth, count: sub.total, closed })
      if (!closed) walk(sub, path + '/', depth + 1)
    }
    for (const l of [...d.leaves].sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'))) out.push({ kind: 'leaf', depth, label: l.label, row: l.row })
  }
  walk(root, '', 0)
  return out
}
