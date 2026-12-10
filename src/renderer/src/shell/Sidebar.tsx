import { Fragment, useRef, useState } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { GitPullRequest, PanelLeftClose, PanelLeftOpen, Plus, Rocket, FolderGit2, SquarePlus } from 'lucide-react'
import { cx } from '@/components/ui'
import { adoList, seg } from '@/lib/api'
import type { FeatureModule } from '@/features/types'
import { MenuItem, MenuLabel, MenuSeparator, PopMenu } from './Menu'
import { COLLAPSED_KEY } from './storage'

type NavItem = FeatureModule['nav'][number]

const FALLBACK_TYPES = ['Task', 'Bug', 'User Story']

/** Subitens de um hub, com cabeçalhos de grupo (campo group da nav). */
function SubNav({ root, nav, indent, onNavigate }: { root: string; nav: NavItem[]; indent: string; onNavigate?: () => void }) {
  return (
    <>
      {nav.map((n, i) => (
        <Fragment key={n.path}>
          {n.group && n.group !== nav[i - 1]?.group && (
            <div className={cx('flex h-6 items-end pb-0.5 text-[10.5px] font-semibold tracking-wide text-shell-muted/70 uppercase', indent)}>
              {n.group}
            </div>
          )}
          <NavLink
            to={root + '/' + n.path}
            onClick={onNavigate}
            className={({ isActive }) =>
              cx(
                'flex h-7 items-center text-[12.5px] transition-colors hover:text-white',
                indent,
                isActive ? 'font-semibold text-white' : 'text-shell-muted'
              )
            }
          >
            {n.label}
          </NavLink>
        </Fragment>
      ))}
    </>
  )
}

/** Hub da barra lateral. Recolhida: só o ícone, com flyout dos subitens ao passar o mouse. */
function Hub({
  f,
  base,
  collapsed,
  active,
  showSub
}: {
  f: FeatureModule
  base: string
  collapsed: boolean
  active: boolean
  showSub: boolean
}) {
  const root = base + '/' + f.path
  const Icon = f.icon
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
    <div ref={wrapRef} onMouseEnter={enter} onMouseLeave={leave} onFocus={enter} onBlur={leave}>
      <NavLink
        to={f.nav[0] ? root + '/' + f.nav[0].path : root}
        aria-label={f.label}
        title={collapsed ? undefined : f.label}
        className={cx(
          'flex h-8 items-center gap-2.5 border-l-[3px] px-3 text-sm transition-colors duration-150 hover:bg-shell-hover',
          active ? 'border-shell-accent bg-shell-active font-semibold text-white' : 'border-transparent text-shell-fg'
        )}
      >
        <Icon className="size-4 shrink-0" />
        {!collapsed && <span className="truncate">{f.label}</span>}
      </NavLink>
      {active && showSub && !collapsed && f.nav.length > 1 && (
        <div className="flex flex-col py-0.5">
          <SubNav root={root} nav={f.nav} indent="pl-[41px]" />
        </div>
      )}
      {collapsed && rect && (
        <div
          style={{ position: 'fixed', left: rect.right, top: Math.max(8, Math.min(rect.top, window.innerHeight - 48 - f.nav.length * 28)) }}
          className="z-50 max-h-[80vh] w-56 overflow-auto rounded-sm border border-shell-line bg-shell py-1 text-shell-fg shadow-[0_8px_24px_rgba(0,0,0,0.18)]"
          onMouseEnter={enter}
          onMouseLeave={leave}
        >
          <NavLink to={f.nav[0] ? root + '/' + f.nav[0].path : root} onClick={() => setRect(null)} className="flex h-8 items-center px-4 text-sm font-semibold text-white">
            {f.label}
          </NavLink>
          {f.nav.length > 1 && <SubNav root={root} nav={f.nav} indent="pl-4" onNavigate={() => setRect(null)} />}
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
          className={cx('rounded-sm border border-shell-line p-1 text-shell-fg hover:bg-shell-hover', open && 'bg-shell-hover')}
        >
          <Plus className="size-4" />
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
        <MenuItem key={t} icon={<SquarePlus className="size-4" />} onSelect={() => navigate(base + '/boards/workitems?new=' + encodeURIComponent(t))}>
          {t}
        </MenuItem>
      ))}
      <MenuSeparator />
      <MenuItem icon={<FolderGit2 className="size-4" />} onSelect={() => navigate(base + '/_settings/repos')}>
        Novo repositório
      </MenuItem>
      <MenuItem icon={<Rocket className="size-4" />} onSelect={() => navigate(base + '/pipelines/list')}>
        Novo pipeline
      </MenuItem>
      <MenuItem icon={<GitPullRequest className="size-4" />} onSelect={() => navigate(base + '/repos/pullrequests')}>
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
    <div className={cx('border-b border-shell-line', collapsed ? 'flex flex-col items-center gap-2 py-2' : 'flex items-center gap-2 px-3 py-2.5')}>
      <span
        title={name}
        className="flex size-7 shrink-0 items-center justify-center rounded-sm bg-shell-accent text-sm font-bold text-shell"
        aria-hidden
      >
        {initial}
      </span>
      {!collapsed && (
        <span title={name} className="min-w-0 flex-1 truncate text-sm font-semibold text-white">
          {name}
        </span>
      )}
      <QuickCreate org={org} project={name} base={base} />
    </div>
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
  /** Nome do projeto: mostra o cabeçalho com inicial e criação rápida. */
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
  const settingsActive = !!settings && isActive(settings)
  return (
    <aside className={cx('flex shrink-0 flex-col bg-shell text-shell-fg', collapsed ? 'w-12' : 'w-56')}>
      {project !== undefined && org !== undefined && <ProjectHeader org={org} project={project} base={base} collapsed={collapsed} />}
      <nav className="flex-1 overflow-auto py-2">
        {features
          .filter((f) => f.showInSidebar !== false)
          .map((f) => (
            <Hub key={f.id} f={f} base={base} collapsed={collapsed} active={isActive(f)} showSub />
          ))}
        {settings && settingsActive && !collapsed && settings.nav.length > 1 && (
          <div className="mt-1 flex flex-col border-t border-shell-line py-0.5">
            <SubNav root={base + '/' + settings.path} nav={settings.nav} indent="pl-[41px]" />
          </div>
        )}
      </nav>
      <div className="border-t border-shell-line py-2">
        {settings && <Hub f={settings} base={base} collapsed={collapsed} active={settingsActive} showSub={false} />}
        <button
          onClick={toggle}
          title={collapsed ? 'Expandir' : 'Recolher'}
          aria-label={collapsed ? 'Expandir a barra lateral' : 'Recolher a barra lateral'}
          className="flex h-8 w-full items-center gap-2.5 border-l-[3px] border-transparent px-3 text-[12px] text-shell-muted hover:bg-shell-hover hover:text-white"
        >
          {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
          {!collapsed && 'Recolher'}
        </button>
      </div>
    </aside>
  )
}
