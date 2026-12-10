import { Fragment, useRef, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { cx } from '@/components/ui'
import { adoList, seg } from '@/lib/api'
import type { FeatureModule } from '@/features/types'
import { HUB_ICONS, NAV_ICONS } from './hubIcons'
import { MenuItem, MenuLabel, MenuSeparator, PopMenu } from './Menu'
import { COLLAPSED_KEY } from './storage'

type NavItem = FeatureModule['nav'][number]

const FALLBACK_TYPES = ['Task', 'Bug', 'User Story']

/** Coluna dos ícones: 47px, a mesma medida da navegação vertical do portal. */
const ICON_COL = 'flex w-[47px] shrink-0 items-center justify-center'
/** Barra de 3px na borda esquerda: azul no item atual, cinza no grupo que o contém. */
const Marker = ({ strong }: { strong: boolean }) => (
  <span aria-hidden className={cx('absolute inset-y-0 left-0 w-[3px]', strong ? 'bg-shell-accent' : 'bg-fill-active')} />
)

/** Ícone do serviço: o colorido do portal quando existe, senão o do próprio módulo. */
function HubGlyph({ f }: { f: FeatureModule }) {
  const src = HUB_ICONS[f.id]
  if (src) return <img src={src} alt="" draggable={false} className="size-6" />
  const Icon = f.icon
  return <Icon className="size-4" />
}

/** Páginas de um hub: linhas de 40px com o ícone do portal; a atual em semibold com a barra azul. */
function SubNav({ hubId, root, nav, onNavigate }: { hubId: string; root: string; nav: NavItem[]; onNavigate?: () => void }) {
  return (
    <>
      {nav.map((n, i) => {
        const icon = NAV_ICONS[hubId + '/' + n.path]
        return (
          <Fragment key={n.path}>
            {n.group && n.group !== nav[i - 1]?.group && (
              <div className="flex h-8 items-end pb-1 pl-[47px] text-[12px] font-semibold text-shell-muted">{n.group}</div>
            )}
            <NavLink
              to={root + '/' + n.path}
              onClick={onNavigate}
              className={({ isActive }) =>
                cx(
                  'relative flex h-10 items-center text-sm text-shell-fg transition-[background-color] duration-75',
                  isActive ? 'bg-shell-active font-semibold' : 'hover:bg-shell-hover'
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && <Marker strong />}
                  <span className={ICON_COL}>{icon && <AdoIcon name={icon} />}</span>
                  <span className="min-w-0 flex-1 truncate pr-2">{n.label}</span>
                </>
              )}
            </NavLink>
          </Fragment>
        )
      })}
    </>
  )
}

/** Serviço (grupo de hubs) na navegação. Recolhida: só o ícone, com flyout das páginas ao passar o mouse. */
function Hub({ f, base, collapsed, active }: { f: FeatureModule; base: string; collapsed: boolean; active: boolean }) {
  const root = base + '/' + f.path
  const first = f.nav[0] ? root + '/' + f.nav[0].path : root
  const hasPages = f.nav.length > 1
  const wrapRef = useRef<HTMLDivElement>(null)
  const timer = useRef<number>(0)
  const [rect, setRect] = useState<DOMRect | null>(null)

  const enter = () => {
    if (!collapsed) return
    window.clearTimeout(timer.current)
    setRect(wrapRef.current?.getBoundingClientRect() ?? null)
  }
  const leave = () => {
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setRect(null), 120)
  }

  return (
    <div
      ref={wrapRef}
      onMouseEnter={enter}
      onMouseLeave={leave}
      onFocus={enter}
      onBlur={leave}
      className={cx('relative', active && 'bg-shell-group')}
    >
      {active && <Marker strong={!hasPages || collapsed} />}
      <NavLink
        to={first}
        aria-label={f.label}
        title={collapsed ? undefined : f.label}
        className={cx('flex h-12 items-center text-sm text-shell-fg transition-[background-color] duration-75', !active && 'hover:bg-shell-group')}
      >
        <span className={ICON_COL}>
          <HubGlyph f={f} />
        </span>
        {!collapsed && <span className={cx('min-w-0 flex-1 truncate pr-2', active && 'font-semibold')}>{f.label}</span>}
      </NavLink>
      {active && !collapsed && hasPages && <SubNav hubId={f.id} root={root} nav={f.nav} />}
      {collapsed && rect && (
        <div
          style={{ position: 'fixed', left: rect.right, top: Math.max(8, Math.min(rect.top, window.innerHeight - 56 - f.nav.length * 40)) }}
          className="z-50 max-h-[80vh] w-[260px] overflow-auto bg-shell text-shell-fg shadow-callout"
          onMouseEnter={enter}
          onMouseLeave={leave}
        >
          <NavLink to={first} onClick={() => setRect(null)} className="flex h-12 items-center px-4 text-sm font-semibold hover:bg-shell-group">
            {f.label}
          </NavLink>
          {hasPages && <SubNav hubId={f.id} root={root} nav={f.nav} onNavigate={() => setRect(null)} />}
        </div>
      )}
    </div>
  )
}

/** Criação rápida: novo work item (por tipo), repositório, pipeline e pull request. */
function QuickCreate({ org, project, base }: { org: string; project: string; base: string }) {
  return (
    <PopMenu
      width={248}
      trigger={({ open, toggle }) => (
        <button
          title="Criar"
          aria-label="Criar"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={toggle}
          className={cx('flex size-8 items-center justify-center rounded-sm text-shell-fg hover:bg-shell-group', open && 'bg-shell-active')}
        >
          <AdoIcon name="CalculatorAddition" size={14} />
        </button>
      )}
    >
      {() => <QuickCreateItems org={org} project={project} base={base} />}
    </PopMenu>
  )
}

function QuickCreateItems({ org, project, base }: { org: string; project: string; base: string }) {
  const navigate = useNavigate()
  const types = useQuery({
    queryKey: ['shell', org, project, 'workitemtypes'],
    enabled: !!org && !!project,
    staleTime: 5 * 60_000,
    queryFn: async () =>
      (await adoList<{ name: string; isDisabled?: boolean }>({ org, path: seg(project) + '/_apis/wit/workitemtypes' }))
        .filter((t) => !t.isDisabled)
        .map((t) => t.name)
  })
  const list = types.data && types.data.length > 0 ? types.data : FALLBACK_TYPES
  return (
    <>
      <MenuLabel>Novo work item</MenuLabel>
      {list.map((t) => (
        <MenuItem key={t} icon={<AdoIcon name="WorkItem" />} onSelect={() => navigate(base + '/boards/workitems?new=' + encodeURIComponent(t))}>
          {t}
        </MenuItem>
      ))}
      <MenuSeparator />
      <MenuItem icon={<AdoIcon name="OpenSource" />} onSelect={() => navigate(base + '/_settings/repos')}>
        Novo repositório
      </MenuItem>
      <MenuItem icon={<AdoIcon name="Rocket" />} onSelect={() => navigate(base + '/pipelines/list')}>
        Novo pipeline
      </MenuItem>
      <MenuItem icon={<AdoIcon name="BranchPullRequest" />} onSelect={() => navigate(base + '/repos/pullrequests')}>
        Nova pull request
      </MenuItem>
    </>
  )
}

/** Quadrado com a inicial do projeto, o nome e o botão "+" de criação rápida. */
function ProjectHeader({ org, project, base, collapsed }: { org: string; project: string; base: string; collapsed: boolean }) {
  const name = decodeURIComponent(project)
  const initial = (name.trim().charAt(0) || '?').toUpperCase()
  return (
    <div className={cx('flex shrink-0 items-center', collapsed ? 'flex-col gap-1 py-3' : 'h-12 pr-2')}>
      <span className={ICON_COL}>
        <span title={name} aria-hidden className="flex size-6 items-center justify-center rounded-sm bg-accent text-[12px] font-semibold text-accent-fg">
          {initial}
        </span>
      </span>
      {!collapsed && (
        <span title={name} className="min-w-0 flex-1 truncate text-sm font-semibold text-shell-fg">
          {name}
        </span>
      )}
      <QuickCreate org={org} project={name} base={base} />
    </div>
  )
}

/**
 * Navegação das telas de configurações (bolt-tablist): título, cabeçalhos de grupo e itens de 32px
 * só com texto, no fundo da página e separada do conteúdo por uma linha.
 */
function SettingsNav({ title, subtitle, root, nav }: { title: string; subtitle?: string; root: string; nav: NavItem[] }) {
  return (
    <nav aria-label={title} className="flex w-[260px] shrink-0 flex-col overflow-auto border-r border-border bg-header pb-4 text-fg">
      <div className="flex min-h-12 shrink-0 flex-col justify-center pt-3 pr-3 pl-8">
        <div className="truncate text-lg font-semibold">{title}</div>
        {subtitle && <div className="truncate text-[12px] text-muted">{subtitle}</div>}
      </div>
      {nav.map((n, i) => (
        <Fragment key={n.path}>
          {n.group && n.group !== nav[i - 1]?.group && (
            <div className="mt-4 flex h-8 shrink-0 items-center pr-3 pl-8 text-sm font-semibold">{n.group}</div>
          )}
          <NavLink
            to={root + '/' + n.path}
            title={n.label}
            className={({ isActive }) =>
              cx(
                'block h-8 shrink-0 truncate pr-3 pl-8 text-sm leading-8 transition-[background-color] duration-75',
                isActive ? 'bg-surface-2 font-semibold' : 'hover:bg-fill'
              )
            }
          >
            {n.label}
          </NavLink>
        </Fragment>
      ))}
    </nav>
  )
}

export function Sidebar({
  features,
  base,
  settings,
  project,
  org
}: {
  features: FeatureModule[]
  base: string
  settings?: FeatureModule
  /** Nome do projeto: mostra a navegação do projeto (cabeçalho com inicial, serviços e criação rápida). */
  project?: string
  org?: string
}) {
  const { pathname } = useLocation()
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) === '1')
  const toggle = () =>
    setCollapsed((c) => {
      localStorage.setItem(COLLAPSED_KEY, c ? '0' : '1')
      return !c
    })
  const isActive = (f: FeatureModule) => {
    const root = base + '/' + f.path
    return pathname === root || pathname.startsWith(root + '/')
  }

  // Configurações da organização e do usuário: só a lista de páginas, como no portal
  if (project === undefined || org === undefined) {
    const f = features[0]
    return f ? <SettingsNav title={f.label} root={base + '/' + f.path} nav={f.nav} /> : null
  }

  const settingsActive = !!settings && isActive(settings)
  const settingsRoot = settings ? base + '/' + settings.path : ''
  return (
    <>
      <aside
        className={cx(
          'flex shrink-0 flex-col border-r border-shell-line bg-shell text-shell-fg transition-[width] duration-200 ease-[cubic-bezier(0.4,0,0.2,1)]',
          collapsed ? 'w-12' : 'w-[260px]'
        )}
      >
        <ProjectHeader org={org} project={project} base={base} collapsed={collapsed} />
        <nav aria-label="Serviços do projeto" className="flex-1 overflow-x-hidden overflow-y-auto py-1">
          {features
            .filter((f) => f.showInSidebar !== false)
            .map((f) => (
              <Hub key={f.id} f={f} base={base} collapsed={collapsed} active={isActive(f)} />
            ))}
        </nav>
        <div className="mx-2.5 h-px shrink-0 bg-shell-line" />
        <div className={cx('flex shrink-0', collapsed ? 'flex-col' : 'items-stretch')}>
          {settings && (
            <NavLink
              to={settings.nav[0] ? settingsRoot + '/' + settings.nav[0].path : settingsRoot}
              aria-label={settings.label}
              title={settings.label}
              className={cx(
                'relative flex h-10 min-w-0 flex-1 items-center text-sm transition-[background-color] duration-75',
                settingsActive ? 'bg-shell-group font-semibold' : 'hover:bg-shell-group'
              )}
            >
              {settingsActive && <Marker strong />}
              <span className={ICON_COL}>
                <AdoIcon name="Settings" />
              </span>
              {!collapsed && <span className="min-w-0 flex-1 truncate">{settings.label}</span>}
            </NavLink>
          )}
          <button
            onClick={toggle}
            title={collapsed ? 'Expandir' : 'Recolher'}
            aria-label={collapsed ? 'Expandir a navegação' : 'Recolher a navegação'}
            className={cx('flex h-10 shrink-0 items-center justify-center text-shell-muted hover:bg-shell-group hover:text-shell-fg', collapsed ? 'w-full' : 'w-10')}
          >
            <AdoIcon name={collapsed ? 'DoubleChevronRight' : 'DoubleChevronLeft'} size={12} />
          </button>
        </div>
      </aside>
      {settings && settingsActive && <SettingsNav title={settings.label} subtitle={decodeURIComponent(project)} root={settingsRoot} nav={settings.nav} />}
    </>
  )
}
