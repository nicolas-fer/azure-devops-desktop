// Estado salvo no localStorage por chave (opções de coluna e filtros do hub Work items).
import { useCallback, useState } from 'react'

/** Como useState, mas lê e grava no localStorage; ao trocar a chave, recarrega o valor daquela chave. */
export function usePersisted<T>(key: string, initial: T): readonly [T, (v: T | ((prev: T) => T)) => void] {
  const read = (): T => {
    try {
      const raw = localStorage.getItem(key)
      return raw ? (JSON.parse(raw) as T) : initial
    } catch {
      return initial
    }
  }
  const [state, setState] = useState(() => ({ key, val: read() }))
  let cur = state
  if (state.key !== key) {
    cur = { key, val: read() }
    setState(cur)
  }
  const set = useCallback(
    (v: T | ((prev: T) => T)) =>
      setState((p) => {
        const val = typeof v === 'function' ? (v as (prev: T) => T)(p.val) : v
        try {
          localStorage.setItem(key, JSON.stringify(val))
        } catch {
          /* sem armazenamento: vale só nesta sessão */
        }
        return { key, val }
      }),
    [key]
  )
  return [cur.val, set] as const
}
