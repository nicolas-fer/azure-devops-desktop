import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Building2,
  CircleHelp,
  Info,
  Keyboard,
  Puzzle,
  RefreshCw,
  Search as SearchIcon,
  ShoppingBag,
  UserCog
} from 'lucide-react'
import { Avatar, Button, Modal, cx } from '@/components/ui'
import { openExternal, webUrl } from '@/lib/api'
import { useAccounts, useProfile, useProjects } from '@/lib/context'
import { userSettings } from '@/features/registry'
import { useTabActive, useTabs } from '@/tabs/context'
import { useTabHistory } from '@/tabs/history'
import { Crumbs } from './Breadcrumb'
import { HeaderMenu, MenuItem, MenuLabel, MenuSeparator } from './Menu'
import { Picker } from './Picker'
import { ShortcutsDialog } from './ShortcutsDialog'
import { useShortcuts, type GoTarget } from './shortcuts'
import { readLast } from './storage'

const MARKETPLACE_URL = 'https://marketplace.visualstudio.com/azuredevops'
const DOCS_URL = 'https://learn.microsoft.com/pt-br/azure/devops/'
const REPO_URL = 'https://github.com/nicolas-fer/azure-devops-desktop'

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
          As telas seguem o portal web (dev.azure.com) com o visual do app. O que o portal faz sem API pública abre no navegador.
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
  const profile = useProfile()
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
  const iconCls = 'size-4'

  return (
    <header className="flex h-11 shrink-0 items-center gap-1.5 border-b border-[#0a2f36] bg-shell pr-3 pl-2 text-shell-fg">
      <div className="flex items-center">
        <button
          title="Voltar (Alt+←)"
          aria-label="Voltar"
          onClick={history.back}
          disabled={!history.canBack}
          className="rounded-sm p-1.5 hover:bg-shell-hover disabled:cursor-default disabled:opacity-35 disabled:hover:bg-transparent"
        >
          <ArrowLeft className="size-4" />
        </button>
        <button
          title="Avançar (Alt+→)"
          aria-label="Avançar"
          onClick={history.forward}
          disabled={!history.canForward}
          className="rounded-sm p-1.5 hover:bg-shell-hover disabled:cursor-default disabled:opacity-35 disabled:hover:bg-transparent"
        >
          <ArrowRight className="size-4" />
        </button>
      </div>
      <button onClick={() => navigate('/' + org + '/_home')} className="narrow mr-1 ml-1 shrink-0 text-base font-bold text-white">
        DevOps Desktop
      </button>
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-0.5">
        <span className="text-shell-muted">/</span>
        <Picker
          title="Trocar de organização"
          value={org}
          options={(accounts.data ?? []).map((a) => a.accountName)}
          onChange={(o) => navigate('/' + o + '/_home')}
          onOpenNew={(o) => openTab('/' + o + '/_home', { background: true })}
          footer={{ label: 'Configurações da organização', onClick: () => navigate('/' + org + '/_settings') }}
        />
        {inProject && (
          <>
            <span className="text-shell-muted">/</span>
            <Picker
              strong
              title="Trocar de projeto"
              value={project!}
              options={(projects.data ?? []).map((p) => p.name).sort((a, b) => a.localeCompare(b))}
              onChange={(p) => navigate('/' + org + '/' + encodeURIComponent(p) + '/boards')}
              onOpenNew={(p) => openTab('/' + org + '/' + encodeURIComponent(p) + '/boards', { background: true })}
              footer={{ label: 'Todos os projetos', onClick: () => navigate('/' + org + '/_home') }}
            />
          </>
        )}
        <Crumbs />
      </nav>
      <div className="flex-1" />
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!text.trim()) return
          const q = new URLSearchParams({ text })
          if (inProject) q.set('project', project!)
          navigate('/' + org + '/_search?' + q)
        }}
        className="relative w-[360px] shrink"
      >
        <SearchIcon className="absolute top-1.5 left-2 size-4 text-shell-muted" />
        <input
          ref={searchRef}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Buscar código e work items…"
          aria-label="Buscar código e work items"
          className="h-7 w-full rounded-sm border border-shell-line bg-[#0a3038] pr-16 pl-8 text-sm text-white outline-none placeholder:text-shell-muted focus:border-shell-accent"
        />
        <span className="narrow absolute top-1.5 right-2 rounded-sm border border-shell-line px-1 text-2xs leading-4 text-shell-muted">
          Ctrl K
        </span>
      </form>
      <div className="flex-1" />

      <HeaderMenu title="Marketplace" icon={<ShoppingBag className={iconCls} />} width={248}>
        {() => (
          <>
            <MenuItem icon={<ShoppingBag className={iconCls} />} external onSelect={() => void openExternal(MARKETPLACE_URL)}>
              Procurar no marketplace
            </MenuItem>
            <MenuItem icon={<Puzzle className={iconCls} />} onSelect={() => navigate('/' + org + '/_settings/extensions')}>
              Gerenciar extensões
            </MenuItem>
          </>
        )}
      </HeaderMenu>

      <HeaderMenu title="Ajuda" icon={<CircleHelp className={iconCls} />} width={248}>
        {() => (
          <>
            <MenuItem icon={<BookOpen className={iconCls} />} external onSelect={() => void openExternal(DOCS_URL)}>
              Documentação
            </MenuItem>
            <MenuItem icon={<Keyboard className={iconCls} />} hint="?" onSelect={() => setHelp(true)}>
              Atalhos de teclado
            </MenuItem>
            <MenuItem icon={<Info className={iconCls} />} onSelect={() => setAbout(true)}>
              Sobre o app
            </MenuItem>
          </>
        )}
      </HeaderMenu>

      <button
        title="Recarregar dados (F5)"
        aria-label="Recarregar dados"
        onClick={() => void refresh()}
        disabled={refreshing}
        className="rounded-sm p-1.5 hover:bg-shell-hover disabled:cursor-progress"
      >
        <RefreshCw className={cx('size-4', refreshing && 'animate-spin')} />
      </button>

      <HeaderMenu title="Configurações do usuário" icon={<UserCog className={iconCls} />} width={264}>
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
        icon={profile.data ? <Avatar name={profile.data.displayName} size={26} /> : <span className="block size-[26px] rounded-full bg-shell-line" />}
      >
        {() => (
          <>
            <div className="flex items-center gap-3 border-b border-border px-3 py-2">
              <Avatar name={profile.data?.displayName} size={32} />
              <div className="min-w-0">
                <div className="truncate text-sm font-semibold">{profile.data?.displayName ?? 'Carregando…'}</div>
                <div className="truncate text-2xs text-muted">{profile.data?.emailAddress ?? ''}</div>
              </div>
            </div>
            <MenuItem icon={<UserCog className={iconCls} />} onSelect={() => navigate(settingsBase + '/profile')}>
              Perfil e configurações do usuário
            </MenuItem>
            <MenuItem icon={<Building2 className={iconCls} />} external onSelect={() => void openExternal(webUrl(org))}>
              Abrir a organização no portal
            </MenuItem>
            <MenuSeparator />
            <MenuLabel>Trocar de organização</MenuLabel>
            {(accounts.data ?? []).map((a) => (
              <MenuItem key={a.accountId} active={a.accountName === org} onSelect={() => navigate('/' + a.accountName + '/_home')}>
                {a.accountName}
              </MenuItem>
            ))}
            {!accounts.data?.length && <div className="px-3 py-2 text-sm text-muted">{accounts.isLoading ? 'Carregando…' : 'Nenhuma organização listada'}</div>}
          </>
        )}
      </HeaderMenu>

      <ShortcutsDialog open={help && active} onClose={() => setHelp(false)} />
      <AboutDialog open={about && active} onClose={() => setAbout(false)} />
    </header>
  )
}
