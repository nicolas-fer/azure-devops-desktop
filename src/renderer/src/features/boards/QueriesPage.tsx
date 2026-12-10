import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useScope } from '@/lib/context'
import { QueriesHome } from './queryParts/Home'
import { useQueryTree, type QNode } from './queryParts/hooks'
import { DEFAULT_WIQL } from './queryParts/model'
import { QueryView, type OpenQuery, type QueryTab } from './queryParts/QueryView'

const favKey = (org: string, project: string) => 'devops-desktop:boards:favoritos:' + org + '/' + project

function readFavs(k: string): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(k) ?? '[]')
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}
function writeFavs(k: string, v: string[]) {
  try {
    localStorage.setItem(k, JSON.stringify(v))
  } catch {
    /* sem armazenamento */
  }
}

let nonce = 0

/** Hub Boards > Queries: página inicial (Favoritos / Todos) e query aberta (Resultados / Editor / Gráficos). */
export function QueriesPage() {
  const { org, project } = useScope()
  const [params, setParams] = useSearchParams()
  const wiqlParam = params.get('wiql')
  const favStore = favKey(org, project)
  const [favs, setFavs] = useState<string[]>(() => readFavs(favStore))
  const [open, setOpen] = useState<OpenQuery | null>(() => (wiqlParam ? { node: null, wiql: wiqlParam, tab: 'results', autoRun: true, nonce: ++nonce } : null))
  const tree = useQueryTree(org, project)

  useEffect(() => {
    setFavs(readFavs(favStore))
  }, [favStore])

  // ?wiql=<texto codificado>: abre uma query nova, ainda não salva, pronta para executar.
  useEffect(() => {
    if (!wiqlParam) return
    setOpen({ node: null, wiql: wiqlParam, tab: 'results', autoRun: true, nonce: ++nonce })
    const next = new URLSearchParams(params)
    next.delete('wiql')
    setParams(next, { replace: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wiqlParam])

  const toggleFav = (id: string) =>
    setFavs((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      writeFavs(favStore, next)
      return next
    })

  const openNode = (n: QNode, tab: QueryTab) => setOpen({ node: n, wiql: n.wiql ?? DEFAULT_WIQL, tab, autoRun: tab === 'results', nonce: ++nonce })

  if (open) {
    return (
      <QueryView
        key={open.nonce}
        org={org}
        project={project}
        initial={open}
        tree={tree.data ?? []}
        isFav={(id) => favs.includes(id)}
        onToggleFav={toggleFav}
        onBack={() => setOpen(null)}
        onNodeChange={(n) => setOpen((o) => (o ? { ...o, node: n } : o))}
        onDeleted={() => setOpen(null)}
      />
    )
  }
  return <QueriesHome org={org} project={project} tree={tree} favs={favs} onToggleFav={toggleFav} onOpen={openNode} onNew={() => setOpen({ node: null, wiql: DEFAULT_WIQL, tab: 'editor', autoRun: false, nonce: ++nonce })} />
}
