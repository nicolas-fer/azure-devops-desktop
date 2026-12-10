// Favoritos de pipelines (estrela). Não há REST pública de favoritos: guardado no localStorage por organização/projeto.
import { useCallback, useState } from 'react'

const key = (org: string, project: string) => `devops.pipelines.favoritos.${org}/${project}`

function read(k: string): number[] {
  try {
    const v = JSON.parse(localStorage.getItem(k) ?? '[]')
    return Array.isArray(v) ? v.filter((n) => typeof n === 'number') : []
  } catch {
    return []
  }
}

export function useFavorites(org: string, project: string) {
  const k = key(org, project)
  const [ids, setIds] = useState<number[]>(() => read(k))
  const [prev, setPrev] = useState(k)
  if (prev !== k) {
    setPrev(k)
    setIds(read(k))
  }

  const toggle = useCallback(
    (id: number) =>
      setIds((cur) => {
        const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]
        localStorage.setItem(k, JSON.stringify(next))
        return next
      }),
    [k]
  )

  return { ids: new Set(ids), toggle }
}
