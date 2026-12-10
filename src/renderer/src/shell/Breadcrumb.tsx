import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { home, orgSettings, projectFeatures, projectSettings, search, userSettings } from '@/features/registry'
import type { FeatureModule } from '@/features/types'
import { useTabs } from '@/tabs/context'

interface Crumb {
  label: string
  to: string
}

/** Telas sem item próprio na navegação: rótulo amigável e a página-mãe. */
const EXTRA: Record<string, { label: string; parent?: string }> = {
  run: { label: 'Execução', parent: 'list' },
  edit: { label: 'Editar pipeline', parent: 'list' },
  release: { label: 'Release', parent: 'releases' },
  pullrequest: { label: 'Pull request', parent: 'pullrequests' }
}

const ORG_FEATURES: FeatureModule[] = [home, orgSettings, userSettings, search]

function pageCrumb(f: FeatureModule, root: string, seg: string | undefined): Crumb | null {
  if (!seg) return null
  const nav = f.nav.find((n) => n.path === seg)
  if (nav) return { label: nav.label, to: root + '/' + nav.path }
  const extra = EXTRA[seg]
  if (extra) return { label: extra.label, to: root + '/' + (extra.parent ?? seg) }
  const decoded = decodeURIComponent(seg)
  return { label: decoded.charAt(0).toUpperCase() + decoded.slice(1), to: root + '/' + seg }
}

/** Hub e página atuais, a partir da rota. A organização e o projeto vêm dos seletores. */
export function useCrumbs(): { hub: Crumb | null; page: Crumb | null } {
  const { pathname } = useLocation()
  const seg = pathname.split('/').filter(Boolean)
  const org = seg[0]
  if (!org) return { hub: null, page: null }
  const second = seg[1]
  if (second === undefined) return { hub: null, page: null }

  // Rotas de organização: /:org/_home, /:org/_settings, /:org/_usersettings, /:org/_search
  if (second.startsWith('_')) {
    const f = ORG_FEATURES.find((x) => x.path === second)
    if (!f) return { hub: null, page: null }
    const root = '/' + org + '/' + f.path
    return { hub: { label: f.label, to: f.nav[0] ? root + '/' + f.nav[0].path : root }, page: pageCrumb(f, root, seg[2]) }
  }

  // Rotas de projeto: /:org/:project/<hub>/<página>
  const base = '/' + org + '/' + second
  const f = [...projectFeatures, projectSettings].find((x) => x.path === seg[2])
  if (!f) return { hub: null, page: null }
  const root = base + '/' + f.path
  return { hub: { label: f.label, to: f.nav[0] ? root + '/' + f.nav[0].path : root }, page: pageCrumb(f, root, seg[3]) }
}

/** Larguras (px) que o cabeçalho reserva a cada trecho do breadcrumb, calculadas a partir do espaço disponível. */
export interface CrumbFit {
  /** Largura mínima do breadcrumb inteiro (soma dos pisos abaixo e das barras). */
  nav: number
  org: number
  project: number
  /** Hub do meio: piso de ~4 caracteres, ou só o "…" quando nem isso cabe. */
  hub: number
  /** Último trecho (página atual; o hub quando não há página): piso de ~12 caracteres. */
  last: number
  /** O hub do meio não coube com 4 caracteres: vira um único "…" (o caminho inteiro fica no title). */
  hubEllipsis: boolean
}

interface Metrics {
  width: number
  fixed: number
  font: string
}

let measureCtx: CanvasRenderingContext2D | null = null
function textWidth(font: string, s: string): number {
  if (!measureCtx) measureCtx = document.createElement('canvas').getContext('2d')
  if (!measureCtx) return s.length * 7
  measureCtx.font = font
  return measureCtx.measureText(s).width
}

const SEARCH_MIN = 140
const SEARCH_MARGIN = 8
const SPACER_MIN = 16
const SLACK = 8

function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

function computeFit(m: Metrics, org: string, project: string | undefined, hub: string | undefined, page: string | undefined): CrumbFit {
  const w = (s: string) => textWidth(m.font, s)
  const ch = w('abcdefghijklmnopqrstuvwxyz') / 26
  const PAD = 16 // px-2 dos botões
  const PICK = 36 // px-2 + espaço + seta dos seletores
  const SLASH = Math.ceil(w('/')) + 4
  const floor = (s: string, chars: number, extra: number) => Math.ceil(Math.min(w(s), chars * ch)) + extra

  const orgMin = floor(safeDecode(org), 4, PICK)
  const projMin = project !== undefined ? floor(safeDecode(project), 12, PICK) : 0
  const lastLabel = page ?? hub
  const lastMin = lastLabel ? floor(lastLabel, 12, PAD) : 0
  const mid = hub && page ? hub : undefined
  const midMin = mid ? floor(mid, 4, PAD) : 0
  const slashes = (1 + (project !== undefined ? 1 : 0) + (hub ? 1 : 0) + (page ? 1 : 0)) * SLASH
  const base = slashes + orgMin + projMin + lastMin
  // Espaço do breadcrumb com a busca no mínimo (a busca encolhe antes) e o resto do cabeçalho como está
  const avail = m.width - m.fixed - SPACER_MIN - SEARCH_MARGIN - SEARCH_MIN - SLACK
  const hubEllipsis = !!mid && base + midMin > avail
  const hubW = mid ? (hubEllipsis ? Math.ceil(w('…')) + PAD : midMin) : 0
  return { nav: Math.ceil(base + hubW), org: orgMin, project: projMin, hub: hubW, last: lastMin, hubEllipsis }
}

/**
 * Calcula quanto cada trecho do breadcrumb precisa na largura atual do cabeçalho.
 * O cabeçalho (headerRef) marca com data-crumb-flex o que é flexível (breadcrumb, espaçador e busca);
 * o resto conta como largura fixa.
 */
export function useCrumbFit(org: string, project: string | undefined) {
  const headerRef = useRef<HTMLElement>(null)
  const { hub, page } = useCrumbs()
  const [m, setM] = useState<Metrics | null>(null)

  const measure = useCallback(() => {
    const el = headerRef.current
    if (!el || el.clientWidth === 0) return
    let fixed = 0
    for (const c of Array.from(el.children) as HTMLElement[]) {
      if (c.hasAttribute('data-crumb-flex')) continue
      const cs = getComputedStyle(c)
      if (cs.display === 'none' || cs.position === 'fixed' || cs.position === 'absolute') continue
      fixed += c.getBoundingClientRect().width + (parseFloat(cs.marginLeft) || 0) + (parseFloat(cs.marginRight) || 0)
    }
    const hs = getComputedStyle(el)
    const next: Metrics = { width: el.clientWidth, fixed: Math.round(fixed), font: hs.fontStyle + ' 400 14px ' + hs.fontFamily }
    setM((prev) => (prev && prev.width === next.width && prev.fixed === next.fixed && prev.font === next.font ? prev : next))
  }, [])

  useLayoutEffect(() => {
    measure()
  })
  useEffect(() => {
    const el = headerRef.current
    if (!el) return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [measure])

  const hubLabel = hub?.label
  const pageLabel = page?.label
  const fit = useMemo(() => (m ? computeFit(m, org, project, hubLabel, pageLabel) : null), [m, org, project, hubLabel, pageLabel])
  return { headerRef, fit }
}

/** Trechos "hub / página" do breadcrumb (organização e projeto são os seletores do cabeçalho). */
export function Crumbs({ fit, org, project }: { fit: CrumbFit | null; org: string; project?: string }) {
  const { hub, page } = useCrumbs()
  const navigate = useNavigate()
  const { openTab } = useTabs()
  const items = [hub, page].filter((c): c is Crumb => !!c)
  const fullPath = [safeDecode(org), project !== undefined ? safeDecode(project) : '', ...items.map((c) => c.label)].filter(Boolean).join(' / ')
  return (
    <>
      {items.map((c, i) => {
        const last = i === items.length - 1
        const collapsed = !last && !!fit?.hubEllipsis
        return (
          <Fragment key={c.to + i}>
            <span aria-hidden className="shrink-0 text-disabled">
              /
            </span>
            <button
              title={collapsed ? fullPath : c.label}
              onClick={(e) => ((e.ctrlKey || e.metaKey) ? openTab(c.to, { background: true }) : navigate(c.to))}
              onAuxClick={(e) => {
                if (e.button !== 1) return
                e.preventDefault()
                openTab(c.to, { background: true })
              }}
              style={fit ? { minWidth: last ? fit.last : fit.hub } : undefined}
              className={
                'min-w-0 truncate rounded-sm px-2 py-1 text-sm transition-[background-color] duration-75 hover:bg-fill hover:text-fg ' +
                (collapsed ? 'shrink-0 ' : last ? 'shrink ' : 'shrink-[1000] ') +
                (last ? 'text-fg' : '')
              }
            >
              {collapsed ? '…' : c.label}
            </button>
          </Fragment>
        )
      })}
    </>
  )
}
