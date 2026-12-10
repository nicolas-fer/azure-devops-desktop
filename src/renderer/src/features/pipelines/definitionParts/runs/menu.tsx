// Menu "…" compartilhado pelas partes da página do pipeline: fecha ao clicar fora e ao pressionar Esc.
import { useEffect, type RefObject } from 'react'

export function useDismiss(ref: RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) close()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, ref, close])
}

export const menuItemClass = 'block w-full px-3 py-2 text-left text-[13px] text-fg hover:bg-surface-2 disabled:opacity-50'
export const menuPanelClass = 'absolute right-0 top-full z-30 mt-1 min-w-52 rounded-sm border border-rule bg-surface py-1 shadow-lg'
