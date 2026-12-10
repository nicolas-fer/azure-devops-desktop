import { Fragment } from 'react'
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

/** Trechos "hub / página" do breadcrumb (organização e projeto são os seletores do cabeçalho). */
export function Crumbs() {
  const { hub, page } = useCrumbs()
  const navigate = useNavigate()
  const { openTab } = useTabs()
  const items = [hub, page].filter((c): c is Crumb => !!c)
  return (
    <>
      {items.map((c, i) => (
        <Fragment key={c.to + i}>
          <span aria-hidden className="text-disabled">
            /
          </span>
          <button
            title={c.label}
            onClick={(e) => ((e.ctrlKey || e.metaKey) ? openTab(c.to, { background: true }) : navigate(c.to))}
            onAuxClick={(e) => {
              if (e.button !== 1) return
              e.preventDefault()
              openTab(c.to, { background: true })
            }}
            className={
              'max-w-[200px] truncate rounded-sm px-2 py-1 text-sm transition-[background-color] duration-75 hover:bg-fill hover:text-fg ' +
              (i === items.length - 1 ? 'text-fg' : '')
            }
          >
            {c.label}
          </button>
        </Fragment>
      ))}
    </>
  )
}
