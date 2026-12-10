// Ajuste das colunas do backlog (grade CSS) à largura do contêiner, com a regra de largura de tabela da base:
// larguras são preferência, não mínimo; se a soma passa do contêiner as colunas encolhem na proporção até o mínimo de
// cada uma, e a sobra vai para o Título. Só abaixo da soma dos mínimos aparece rolagem horizontal.
import { useCallback, useRef, useState, type CSSProperties } from 'react'
import { fitColumnWidths, type FitColumn } from '@/components/ui'
import { colDef, type ColumnDef } from './model'

const LEAD_PX = 52 // coluna de arrastar e seleção
const TAIL_PX = 36 // coluna de ações "…"
const TITLE_MIN = 160

const prefOf = (c: ColumnDef | undefined) => Number(/(\d+)px/.exec(c?.width ?? '')?.[1]) || 120

/**
 * Devolve o ref do contêiner de rolagem (mede a largura útil, com ResizeObserver) e o style da grade: min-width e a
 * variável --bl-cols com o gridTemplateColumns das linhas (as linhas usam var(--bl-cols, padrão) em Row.tsx).
 */
export function useBacklogFit(cols: string[]) {
  const [box, setBox] = useState(0)
  const ro = useRef<ResizeObserver | null>(null)
  const ref = useCallback((el: HTMLElement | null) => {
    ro.current?.disconnect()
    ro.current = null
    if (!el) return
    const measure = () => setBox((prev) => (Math.abs(prev - el.clientWidth) < 1 ? prev : el.clientWidth))
    ro.current = new ResizeObserver(measure)
    ro.current.observe(el)
    measure()
  }, [])

  const fitCols: FitColumn[] = cols.map((k) => ({ key: k, width: prefOf(colDef(k)), ...(k === 'title' ? { flex: true, minWidth: TITLE_MIN } : {}) }))
  if (box <= 0) {
    // Ainda sem medida: grade original
    const minWidth = 4 + LEAD_PX + TAIL_PX + fitCols.reduce((s, c) => s + (c.width as number), 0)
    return { ref, style: { minWidth } as CSSProperties }
  }
  const fit = fitColumnWidths(fitCols, box, { flexKey: 'title', extraPx: LEAD_PX + TAIL_PX })
  const tracks = cols.map((k) => {
    const w = fit.width(k)
    return typeof w === 'number' ? `${w}px` : `minmax(${TITLE_MIN}px,1fr)`
  })
  return { ref, style: { minWidth: fit.minTotal, '--bl-cols': `${LEAD_PX}px ${tracks.join(' ')} ${TAIL_PX}px` } as CSSProperties }
}

