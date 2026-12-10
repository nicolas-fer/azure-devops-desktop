// Peças compartilhadas das telas de Artifacts: filtros na URL, feed selecionado, seletor de feed e blocos de código.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { AdoIcon } from '@/components/AdoIcon'
import { Check, Plug } from 'lucide-react'
import { Button, Empty, ErrorBox, IconButton, Input, Loading, PageHeader, cx } from '@/components/ui'
import { useScope } from '@/lib/context'
import { openExternal, seg, webUrl } from '@/lib/api'
import { useFeeds, type Feed } from './api'
import { CreateFeedModal } from './CreateFeedModal'

/** Lê e grava filtros na URL (?feed=&pkg=&tab=&proto=&view=&q=&origem=&sub=). */
export function useArtifactParams() {
  const [sp, setSp] = useSearchParams()
  const set = (patch: Record<string, string | null>) =>
    setSp(
      (prev) => {
        const n = new URLSearchParams(prev)
        for (const [k, v] of Object.entries(patch)) {
          if (v) n.set(k, v)
          else n.delete(k)
        }
        return n
      },
      { replace: true }
    )
  return { sp, set }
}

/** Navegação entre as telas de Artifacts mantendo o feed escolhido (?feed=). */
export function useFeedNav() {
  const { org, project } = useScope()
  const navigate = useNavigate()
  const [sp] = useSearchParams()
  const root = '/' + seg(org) + '/' + seg(project) + '/artifacts'
  const to = (sub = '', extra: Record<string, string | undefined> = {}, feedId?: string | null) => {
    const q = new URLSearchParams()
    const f = feedId === undefined ? sp.get('feed') : feedId
    if (f) q.set('feed', f)
    for (const [k, v] of Object.entries(extra)) if (v) q.set(k, v)
    const s = q.toString()
    return root + (sub ? '/' + sub : '') + (s ? '?' + s : '')
  }
  return { to, go: (sub = '', extra: Record<string, string | undefined> = {}, feedId?: string | null) => navigate(to(sub, extra, feedId)) }
}

/** Url do feed no portal web. */
export const feedPortalUrl = (org: string, feed: Feed, sub = '') =>
  webUrl(org, (feed.scope.kind === 'project' ? seg(feed.scope.project) + '/' : '') + '_artifacts/feed/' + seg(feed.name) + sub)

/** Garante a lista de feeds e o feed escolhido; sem feeds, oferece criar um. */
export function FeedGate({ children }: { children: (ctx: { org: string; project: string; feeds: Feed[]; feed: Feed }) => ReactNode }) {
  const { org, project } = useScope()
  const feeds = useFeeds(org, project)
  const { sp } = useArtifactParams()
  const nav = useFeedNav()
  const [creating, setCreating] = useState(false)
  if (feeds.isLoading) return <Loading label="Carregando feeds…" />
  if (feeds.isError) return <ErrorBox error={feeds.error} onRetry={() => feeds.refetch()} />
  const all = feeds.data ?? []
  const feed = all.find((f) => f.id === sp.get('feed')) ?? all[0]
  if (!feed) {
    return (
      <>
        <PageHeader title="Artifacts" actions={<Button variant="primary" size="sm" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={() => setCreating(true)}>Criar feed</Button>} />
        <Empty title="Nenhum feed disponível">Crie um feed para publicar e consumir pacotes.</Empty>
        <CreateFeedModal open={creating} onClose={() => setCreating(false)} org={org} project={project} onCreated={(id) => nav.go('', {}, id)} />
      </>
    )
  }
  return <>{children({ org, project, feeds: all, feed })}</>
}

/** Cabeçalho comum: título, ações do topo (criar, conectar, buscar em upstreams, lixeira, configurações) e seletor de feed. */
export function ArtifactsFrame({
  org,
  project,
  feeds,
  feed,
  subtitle,
  breadcrumb,
  tabs,
  children
}: {
  org: string
  project: string
  feeds: Feed[]
  feed: Feed
  subtitle?: ReactNode
  breadcrumb?: ReactNode
  tabs?: ReactNode
  children?: ReactNode
}) {
  const nav = useFeedNav()
  const [creating, setCreating] = useState(false)
  const scopeLabel = feed.scope.kind === 'project' ? 'Projeto ' + feed.scope.project : 'Organização'
  return (
    <>
      <PageHeader
        title="Artifacts"
        subtitle={subtitle ?? feed.name + ' · ' + scopeLabel}
        breadcrumb={breadcrumb}
        actions={
          <>
            <Button variant="primary" size="sm" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={() => setCreating(true)}>
              Criar feed
            </Button>
            <Button size="sm" icon={<Plug className="size-3.5" />} onClick={() => nav.go('connect')}>
              Conectar ao feed
            </Button>
            <Button size="sm" icon={<AdoIcon name="Search" size={14} />} onClick={() => openExternal(feedPortalUrl(org, feed, '/search'))} title="A busca em upstreams não tem API pública: abre o portal">
              Buscar em upstreams
            </Button>
            <Button size="sm" icon={<AdoIcon name="Delete" size={14} />} onClick={() => nav.go('recycle')}>
              Lixeira
            </Button>
            <IconButton title="Configurações do feed" onClick={() => nav.go('', { tab: 'config' })}>
              <AdoIcon name="Settings" size={16} />
            </IconButton>
          </>
        }
      >
        {tabs}
      </PageHeader>
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-6 py-3">
        <FeedSelector feeds={feeds} feed={feed} onSelect={(id) => nav.go('', {}, id)} />
        <span className="text-[12px] text-muted">
          Upstreams:{' '}
          {feed.upstreamSources && feed.upstreamSources.length > 0 ? feed.upstreamSources.map((u) => u.name).join(' · ') : 'nenhum'}
          {feed.upstreamEnabled === false && ' · desativados'}
        </span>
        <div className="flex-1" />
        {children}
        <Button variant="ghost" size="sm" icon={<AdoIcon name="NavigateExternalInline" size={14} />} onClick={() => openExternal(feedPortalUrl(org, feed))}>
          Abrir no navegador
        </Button>
      </div>
      <CreateFeedModal open={creating} onClose={() => setCreating(false)} org={org} project={project} onCreated={(id) => nav.go('', {}, id)} />
    </>
  )
}

/** Seletor de feed com busca e agrupamento por escopo (projeto ou organização). */
export function FeedSelector({ feeds, feed, onSelect }: { feeds: Feed[]; feed: Feed; onSelect: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [open])
  const groups = useMemo(() => {
    const t = text.trim().toLowerCase()
    const list = feeds.filter((f) => !t || f.name.toLowerCase().includes(t))
    return [
      { key: 'project', label: 'Projeto', items: list.filter((f) => f.scope.kind === 'project') },
      { key: 'org', label: 'Organização', items: list.filter((f) => f.scope.kind === 'org') }
    ].filter((g) => g.items.length > 0)
  }, [feeds, text])
  const iconName = feed.scope.kind === 'project' ? 'FabricFolder' : 'Globe'
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-label="Feed"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-8 w-72 items-center gap-2 rounded-sm border border-field-border bg-field px-2 text-sm hover:bg-fill"
      >
        <AdoIcon name={iconName} size={14} className="shrink-0 text-muted" />
        <span className="min-w-0 flex-1 truncate text-left font-medium">{feed.name}</span>
        <AdoIcon name="ChevronDown" size={14} className="shrink-0 text-muted" />
      </button>
      {open && (
        <div className="absolute top-9 left-0 z-30 w-80 rounded-md bg-surface shadow-callout">
          <div className="border-b border-border p-2">
            <Input autoFocus placeholder="Buscar feed" aria-label="Buscar feed" value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <div className="max-h-72 overflow-auto py-1">
            {groups.length === 0 && <div className="px-3 py-2 text-muted">Nenhum feed encontrado.</div>}
            {groups.map((g) => (
              <div key={g.key}>
                <div className="text-[12px] font-semibold text-muted px-3 py-1">{g.key === 'project' ? 'Projeto ' + (g.items[0]?.scope.kind === 'project' ? g.items[0].scope.project : '') : g.label}</div>
                {g.items.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setOpen(false)
                      setText('')
                      onSelect(f.id)
                    }}
                    className={cx('flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-row-hover', f.id === feed.id && 'bg-row-selected font-semibold')}
                  >
                    <span className="min-w-0 flex-1 truncate">{f.name}</span>
                    {f.id === feed.id && <Check className="size-3.5 text-muted" />}
                  </button>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

/** Bloco de código com botão Copiar. */
export function CopyBlock({ title, text, code }: { title?: string; text?: string; code: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }
  return (
    <section>
      <div className="mb-1 flex items-center gap-2">
        {title && <span className="text-base font-semibold flex-1">{title}</span>}
        {!title && <span className="flex-1" />}
        <Button size="sm" variant="ghost" onClick={copy} icon={copied ? <Check className="size-3.5" /> : <AdoIcon name="Copy" size={14} />}>
          {copied ? 'Copiado' : 'Copiar'}
        </Button>
      </div>
      {text && <p className="mb-1 text-[12px] text-muted">{text}</p>}
      <pre className="overflow-auto rounded-sm bg-surface-2 p-2 font-mono text-[12.5px] whitespace-pre-wrap break-all">{code}</pre>
    </section>
  )
}
