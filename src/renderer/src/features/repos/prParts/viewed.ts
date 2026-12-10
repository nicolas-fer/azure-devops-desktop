// Arquivos marcados como vistos na pull request, persistidos entre visitas (localStorage).
// Guarda o id do conteúdo (objectId) de cada arquivo: se ele muda numa atualização, volta a "não visto".
import { useState } from 'react'
import type { GitPullRequest } from '../repoApi'

const read = (key: string): Record<string, string> => {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? '{}') as unknown
    return v && typeof v === 'object' ? (v as Record<string, string>) : {}
  } catch {
    return {}
  }
}

export function useViewedFiles(org: string, project: string, pr: GitPullRequest) {
  const key = `devops-desktop:pr-viewed:${org}/${project}/${pr.repository.id}/${pr.pullRequestId}`
  const [state, setState] = useState(() => ({ key, map: read(key) }))
  const map = state.key === key ? state.map : read(key)
  return {
    isViewed: (path: string, rev: string) => map[path] === rev,
    toggle: (path: string, rev: string) => {
      const next = { ...map }
      if (next[path] === rev) delete next[path]
      else next[path] = rev
      try {
        localStorage.setItem(key, JSON.stringify(next))
      } catch {
        /* sem armazenamento: vale só nesta sessão */
      }
      setState({ key, map: next })
    }
  }
}
