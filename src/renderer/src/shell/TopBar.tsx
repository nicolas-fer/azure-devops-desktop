import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { Avatar, Button, Modal, cx } from '@/components/ui'
import { openExternal, webUrl } from '@/lib/api'
import { useAccounts, useCurrentUser, useProjects } from '@/lib/context'
import { userSettings } from '@/features/registry'
import { useTabActive, useTabs } from '@/tabs/context'
import { useTabHistory } from '@/tabs/history'
import { Crumbs, useCrumbFit } from './Breadcrumb'
import { HeaderMenu, MenuItem, MenuLabel, MenuSeparator } from './Menu'
import { Picker } from './Picker'
import { ShortcutsDialog } from './ShortcutsDialog'
import { useShortcuts, type GoTarget } from './shortcuts'
import { readLast } from './storage'

const MARKETPLACE_URL = 'https://marketplace.visualstudio.com/azuredevops'
const DOCS_URL = 'https://learn.microsoft.com/pt-br/azure/devops/'
const REPO_URL = 'https://github.com/nicolas-fer/azure-devops-desktop'

/** Símbolo da marca: o D na cor do texto e o commit no azul de comunicação, nos dois temas. */
function AppMark() {
  return (
    <svg viewBox="10 8 48 48" aria-hidden className="size-5 shrink-0">
      <path d="M13 8H29A24 24 0 0 1 48.5 18.009A14 14 0 0 0 38.5 21.717A14 14 0 0 0 29 18H20V46H29A14 14 0 0 0 38.5 42.283A14 14 0 0 0 48.5 45.991A24 24 0 0 1 29 56H13A3 3 0 0 1 10 53V11A3 3 0 0 1 13 8Z" fill="var(--text-primary-color)" />
      <path d="M58 32A10 10 0 1 1 38 32A10 10 0 1 1 58 32Z" fill="var(--communication-background)" />
    </svg>
  )
}

function AboutDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Sobre o DevOps Desktop"
      width={440}
      footer={
        <>
          <Button onClick={() => void openExternal(REPO_URL)}>Código-fonte</Button>
          <Button variant="primary" onClick={onClose}>
            Fechar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2 text-sm">
        <p>Cliente desktop do Azure DevOps com autenticação via PAT.</p>
        <p className="text-muted">
          As telas e o visual seguem o portal web (dev.azure.com). O que o portal faz sem API pública abre no navegador.
        </p>
      </div>
    </Modal>
  )
}

export function TopBar({ org }: { org: string }) {
  const { project } = useParams()
  const navigate = useNavigate()
  const accounts = useAccounts()
  const projects = useProjects(org)
  const user = useCurrentUser(org)
  const [text, setText] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const inProject = project !== undefined && !project.startsWith('_')
  const active = useTabActive()
  const { openTab } = useTabs()
  const queryClient = useQueryClient()
  const [refreshing, setRefreshing] = useState(false)
  const [help, setHelp] = useState(false)
  const [about, setAbout] = useState(false)
  const history = useTabHistory()
  const { headerRef, fit } = useCrumbFit(org, inProject ? project : undefined)

  // Recarrega os dados (todas as consultas em uso) sem recarregar a janela: abas, rolagem e filtros ficam
  const refresh = async () => {
    if (refreshing) return
    setRefreshing(true)
    try {
      await queryClient.invalidateQueries()
    } finally {
      setRefreshing(false)
    }
  }

  const focusSearch = () => {
    searchRef.current?.focus()
    searchRef.current?.select()
  }

  // Atalhos do portal: "?", "g w|c|b|h|s", "s" e "/" (só na aba ativa, nunca ao digitar em campos)
  useShortcuts({
    active,
    onHelp: () => setHelp(true),
    onSearch: focusSearch,
    onGo: (target: GoTarget) => {
      const last = readLast()
      const proj = inProject ? project! : last.org === org ? last.project : undefined
      const base = proj ? '/' + org + '/' + encodeURIComponent(proj) : null
      if (target === 'home') navigate('/' + org + '/_home')
      else if (target === 'settings') navigate(base ? base + '/_settings' : '/' + org + '/_settings')
      else if (!base) navigate('/' + org + '/_home')
      else navigate(base + (target === 'boards' ? '/boards' : target === 'repos' ? '/repos' : '/pipelines'))
    }
  })

  // Ctrl+K foca a busca; F5 e Ctrl+R recarregam os dados. Só na aba ativa (abas ocultas também estão montadas)
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase()
      if ((e.ctrlKey || e.metaKey) && key === 'k') {
        e.preventDefault()
        searchRef.current?.focus()
      } else if (key === 'f5' || ((e.ctrlKey || e.metaKey) && !e.shiftKey && key === 'r')) {
        e.preventDefault()
        void refresh()
      } else if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault()
        history.back()
      } else if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault()
        history.forward()
      }
    }
    // Botões laterais do mouse (voltar = 3, avançar = 4)
    const onMouse = (e: MouseEvent) => {
      if (e.button === 3) {
        e.preventDefault()
        history.back()
      } else if (e.button === 4) {
        e.preventDefault()
        history.forward()
      }
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mouseup', onMouse)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mouseup', onMouse)
    }
  })

  const settingsBase = '/' + org + '/' + userSettings.path
  // Item do cabeçalho: coluna de 48px (36px para voltar/avançar), como a barra de comandos do portal
  const barBtn =
    'flex h-12 shrink-0 items-center justify-center text-muted transition-[background-color] duration-75 hover:bg-fill hover:text-fg disabled:cursor-default disabled:text-disabled disabled:hover:bg-transparent'

  return (
    <header ref={headerRef} className="relative z-10 flex h-12 shrink-0 items-center bg-header text-muted shadow-[0_1px_0_var(--border-subtle-color)]">
      <button title="Voltar (Alt+←)" aria-label="Voltar" onClick={history.back} disabled={!history.canBack} className={cx(barBtn, 'w-9')}>
        <AdoIcon name="Back" />
      </button>
      <button title="Avançar (Alt+→)" aria-label="Avançar" onClick={history.forward} disabled={!history.canForward} className={cx(barBtn, 'w-9')}>
        <AdoIcon name="Forward" />
      </button>
      <button
        onClick={() => navigate('/' + org + '/_home')}
        className="mr-1 flex h-12 shrink-0 items-center gap-2 px-2 text-base font-semibold text-fg transition-[background-color] duration-75 hover:bg-fill"
      >
        <AppMark />
        DevOps Desktop
      </button>
      <nav aria-label="Breadcrumb" data-crumb-flex style={fit ? { minWidth: fit.nav } : undefined} className="flex min-w-0 items-center">
        <span aria-hidden className="px-0.5 text-disabled">
          /
        </span>
        <Picker
          title="Trocar de organização"
          className="min-w-0 shrink-[100]"
          style={fit ? { minWidth: fit.org } : undefined}
          value={org}
          options={(accounts.data ?? []).map((a) => a.accountName)}
          onChange={(o) => navigate('/' + o + '/_home')}
          onOpenNew={(o) => openTab('/' + o + '/_home', { background: true })}
          footer={{ label: 'Configurações da organização', onClick: () => navigate('/' + org + '/_settings') }}
        />
        {inProject && (
          <>
            <span aria-hidden className="px-0.5 text-disabled">
              /
            </span>
            <Picker
              title="Trocar de projeto"
              className="min-w-0 shrink"
              style={fit ? { minWidth: fit.project } : undefined}
              value={project!}
              options={(projects.data ?? []).map((p) => p.name).sort((a, b) => a.localeCompare(b))}
              onChange={(p) => navigate('/' + org + '/' + encodeURIComponent(p) + '/boards')}
              onOpenNew={(p) => openTab('/' + org + '/' + encodeURIComponent(p) + '/boards', { background: true })}
              footer={{ label: 'Todos os projetos', onClick: () => navigate('/' + org + '/_home') }}
            />
          </>
        )}
        <Crumbs fit={fit} org={org} project={inProject ? project : undefined} />
      </nav>
      <div data-crumb-flex className="min-w-4 flex-1" />
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!text.trim()) return
          const q = new URLSearchParams({ text })
          if (inProject) q.set('project', project!)
          navigate('/' + org + '/_search?' + q)
        }}
        data-crumb-flex
        className="relative mr-2 w-[200px] min-w-[140px] shrink-[1000] transition-[width] duration-300 ease-[cubic-bezier(0.1,0.9,0.2,1)] focus-within:w-[300px]"
      >
        <AdoIcon name="Search" size={14} className="pointer-events-none absolute top-[9px] left-2.5 text-muted" />
        <input
          ref={searchRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Pesquisar"
          title="Buscar código e work items (Ctrl+K)"
          aria-label="Buscar código e work items"
          className="h-8 w-full rounded-sm border border-[color:rgba(var(--palette-neutral-60),1)] bg-transparent pr-2 pl-8 text-sm text-fg outline-none placeholder:text-muted focus:border-accent focus:bg-field"
        />
      </form>

      <HeaderMenu title="Marketplace" icon={<AdoIcon name="Shop" />} width={248}>
        {() => (
          <>
            <MenuItem icon={<AdoIcon name="Shop" />} external onSelect={() => void openExternal(MARKETPLACE_URL)}>
              Procurar no marketplace
            </MenuItem>
            <MenuItem icon={<AdoIcon name="Puzzle" />} onSelect={() => navigate('/' + org + '/_settings/extensions')}>
              Gerenciar extensões
            </MenuItem>
          </>
        )}
      </HeaderMenu>

      <HeaderMenu title="Ajuda" icon={<AdoIcon name="Help" />} width={248}>
        {() => (
          <>
            <MenuItem icon={<AdoIcon name="ReadingMode" />} external onSelect={() => void openExternal(DOCS_URL)}>
              Documentação
            </MenuItem>
            <MenuItem icon={<AdoIcon name="KeyboardClassic" />} hint="?" onSelect={() => setHelp(true)}>
              Atalhos de teclado
            </MenuItem>
            <MenuItem icon={<AdoIcon name="Info" />} onSelect={() => setAbout(true)}>
              Sobre o app
            </MenuItem>
          </>
        )}
      </HeaderMenu>

      <button title="Recarregar dados (F5)" aria-label="Recarregar dados" onClick={() => void refresh()} disabled={refreshing} className={cx(barBtn, 'w-12')}>
        <AdoIcon name="Refresh" className={cx(refreshing && 'animate-spin')} />
      </button>

      <HeaderMenu title="Configurações do usuário" icon={<AdoIcon name="PlayerSettings" />} width={264}>
        {() => (
          <>
            <MenuLabel>Configurações do usuário</MenuLabel>
            {userSettings.nav.map((n) => (
              <MenuItem key={n.path} onSelect={() => navigate(settingsBase + '/' + n.path)}>
                {n.label}
              </MenuItem>
            ))}
          </>
        )}
      </HeaderMenu>

      <HeaderMenu
        title="Conta"
        width={288}
        icon={
          user.name ? (
            <Avatar name={user.name} size={28} />
          ) : (
            <span className="flex size-7 items-center justify-center rounded-full bg-fill-active text-muted">
              <AdoIcon name="Contact" size={18} />
            </span>
          )
        }
      >
        {() => (
          <>
            <div className="flex items-center gap-3 px-2 pt-1 pb-3">
              {user.name ? (
                <Avatar name={user.name} size={40} />
              ) : (
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-fill-active text-muted">
                  <AdoIcon name="Contact" size={24} />
                </span>
              )}
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold">{user.name ?? (user.loading ? 'Carregando…' : 'Conta')}</div>
                {user.email && <div className="truncate text-[12px] text-muted">{user.email}</div>}
              </div>
            </div>
            <MenuItem icon={<AdoIcon name="PlayerSettings" />} onSelect={() => navigate(settingsBase + '/profile')}>
              Perfil e configurações do usuário
            </MenuItem>
            <MenuItem icon={<AdoIcon name="Org" />} external onSelect={() => void openExternal(webUrl(org))}>
              Abrir a organização no portal
            </MenuItem>
            <MenuSeparator />
            <MenuLabel>Trocar de organização</MenuLabel>
            {(accounts.data ?? []).map((a) => (
              <MenuItem key={a.accountId} active={a.accountName === org} onSelect={() => navigate('/' + a.accountName + '/_home')}>
                {a.accountName}
              </MenuItem>
            ))}
            {!accounts.data?.length && <div className="px-2 py-2 text-sm text-muted">{accounts.isLoading ? 'Carregando…' : 'Nenhuma organização listada'}</div>}
          </>
        )}
      </HeaderMenu>

      <ShortcutsDialog open={help && active} onClose={() => setHelp(false)} />
      <AboutDialog open={about && active} onClose={() => setAbout(false)} />
    </header>
  )
}
