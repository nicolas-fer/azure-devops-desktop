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

export const menuItemClass = 'flex h-8 w-full items-center px-3 text-left text-sm text-fg hover:bg-fill disabled:text-disabled'
export const menuPanelClass = 'absolute right-0 top-full z-30 mt-1 min-w-52 rounded-md bg-surface py-1 shadow-callout'
