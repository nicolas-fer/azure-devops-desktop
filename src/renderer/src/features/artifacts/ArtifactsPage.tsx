// Página de Artifacts: topo do portal (feed, criar, conectar, upstreams, lixeira, configurações), lista de pacotes e configurações do feed.
import { useEffect, useMemo, useState } from 'react'
import { AdoIcon } from '@/components/AdoIcon'
import { ArrowUpCircle } from 'lucide-react'
import { Badge, Button, Empty, ErrorBox, IdCell, Input, Loading, Select, Standings, Table, Tabs, TimeAgo, cx } from '@/components/ui'
import type { Zone } from '@/lib/zones'
import {
  KNOWN_PROTOCOLS,
  PROTOCOL_CAPS,
  PROTOCOL_LABEL,
  errMsg,
  protocolGroup,
  useBulkPackageAction,
  useFeedViews,
  usePackageMetrics,
  usePackages,
  type Feed,
  type FeedPackage,
  type PackageVersion,
  type ProtocolGroup
} from './api'
import { ArtifactsFrame, FeedGate, useArtifactParams, useFeedNav } from './common'
import { FeedSettings } from './FeedSettings'
import { PROTOCOL_ICON } from './icons'

export { useArtifactParams } from './common'

export function ArtifactsPage() {
  return (
    <FeedGate>
      {({ org, project, feeds, feed }) => <ArtifactsBody org={org} project={project} feeds={feeds} feed={feed} />}
    </FeedGate>
  )
}

function ArtifactsBody({ org, project, feeds, feed }: { org: string; project: string; feeds: Feed[]; feed: Feed }) {
  const { sp, set } = useArtifactParams()
  const tab = sp.get('tab') === 'config' ? 'config' : 'pacotes'
  return (
    <>
    <ArtifactsFrame
      org={org}
      project={project}
      feeds={feeds}
      feed={feed}
      tabs={
        <Tabs
          tabs={[
            { key: 'pacotes', label: 'Pacotes' },
            { key: 'config', label: 'Configurações do feed' }
          ]}
          value={tab}
          onChange={(k) => set({ tab: k === 'config' ? 'config' : null, pkg: null })}
        />
      }
    />
    {tab === 'config' ? <FeedSettings org={org} feed={feed} /> : <PackagesView org={org} feed={feed} />}
    </>
  )
}

const latestOf = (p: FeedPackage): PackageVersion | undefined => p.versions.find((v) => v.isLatest) ?? p.versions[0]

/** Origem da versão: upstream (nome da fonte) ou este feed. */
export function originOf(v: PackageVersion | undefined): { upstream: boolean; label: string } {
  const chain = v?.sourceChain ?? []
  if (chain.length === 0) return { upstream: false, label: 'Este feed' }
  const last = chain[chain.length - 1]!
  return { upstream: true, label: last.name ?? last.feedName ?? 'Upstream' }
}

function PackagesView({ org, feed }: { org: string; feed: Feed }) {
  const { sp, set } = useArtifactParams()
  const nav = useFeedNav()
  const proto = (sp.get('proto') ?? 'todos') as ProtocolGroup | 'todos'
  const view = sp.get('view') ?? ''
  const q = sp.get('q') ?? ''
  const origem = sp.get('origem') ?? ''
  const estado = sp.get('estado') ?? ''

  // Palavra-chave com atraso curto: vai para o servidor sem uma chamada por tecla.
  const [text, setText] = useState(q)
  useEffect(() => setText(q), [q])
  useEffect(() => {
    if (text === q) return
    const t = setTimeout(() => set({ q: text || null }), 350)
    return () => clearTimeout(t)
  }, [text]) // eslint-disable-line react-hooks/exhaustive-deps

  const packages = usePackages(org, feed, { q, proto })
  const all = useMemo(() => packages.data?.pages.flat() ?? [], [packages.data])
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' } | null>({ key: 'nome', dir: 'asc' })
  const [selected, setSelected] = useState<Set<string>>(new Set())
  useEffect(() => setSelected(new Set()), [feed.id])

  // Zona por tipo de versão: verde = estável listada, âmbar = última versão é prerelease, cinza = não listado.
  const zoneOf = (p: FeedPackage): Zone => {
    if (!p.versions.some((v) => v.isListed)) return 'idle'
    const version = latestOf(p)?.version ?? ''
    return version.includes('-') ? 'progress' : 'done'
  }
  const countOf = (z: Zone) => all.filter((p) => zoneOf(p) === z).length

  const rows = all.filter((p) => {
    if (view && !p.versions.some((v) => v.views.some((x) => x.name === view))) return false
    if (origem === 'feed' && originOf(latestOf(p)).upstream) return false
    if (origem === 'upstream' && !originOf(latestOf(p)).upstream) return false
    if (estado === 'listado' && zoneOf(p) !== 'done') return false
    if (estado === 'pre-release' && zoneOf(p) !== 'progress') return false
    if (estado === 'nao-listado' && zoneOf(p) !== 'idle') return false
    if (q && !(p.name + ' ' + (latestOf(p)?.packageDescription ?? '')).toLowerCase().includes(q.toLowerCase())) return false
    return true
  })
  const metrics = usePackageMetrics(org, feed, useMemo(() => rows.map((p) => p.id), [rows.map((p) => p.id).join(',')])) // eslint-disable-line react-hooks/exhaustive-deps
  const chosen = rows.filter((p) => selected.has(p.id))
  const allChecked = rows.length > 0 && rows.every((p) => selected.has(p.id))
  const toggle = (id: string) =>
    setSelected((prev) => {
      const n = new Set(prev)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-6 py-3">
        <Standings
          items={[
            { key: 'listado', label: 'Listados', zone: 'done', count: countOf('done') },
            { key: 'pre-release', label: 'Pré-release', zone: 'progress', count: countOf('progress') },
            { key: 'nao-listado', label: 'Não listados', zone: 'idle', count: countOf('idle') }
          ]}
          value={(estado || null) as 'listado' | 'pre-release' | 'nao-listado' | null}
          onSelect={(k) => set({ estado: k })}
        />
        <div className="flex-1" />
        <div className="relative">
          <AdoIcon name="Search" size={14} className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-muted" />
          <Input className="w-56 pl-7" placeholder="Filtrar por palavra-chave" aria-label="Filtrar por palavra-chave" value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        <Select className="w-36" aria-label="Origem" value={origem} onChange={(e) => set({ origem: e.target.value || null })}>
          <option value="">Todas as origens</option>
          <option value="feed">Este feed</option>
          <option value="upstream">Upstream</option>
        </Select>
        <Select className="w-36" aria-label="Tipo de pacote" value={proto} onChange={(e) => set({ proto: e.target.value === 'todos' ? null : e.target.value })}>
          <option value="todos">Todos os tipos</option>
          {KNOWN_PROTOCOLS.map((g) => (
            <option key={g} value={g}>
              {PROTOCOL_LABEL[g]}
            </option>
          ))}
        </Select>
        <ViewSelect org={org} feed={feed} value={view} onChange={(v) => set({ view: v || null })} />
      </div>

      {chosen.length > 0 && <BulkBar org={org} feed={feed} chosen={chosen} onDone={() => setSelected(new Set())} />}

      {packages.isLoading ? (
        <Loading label="Carregando pacotes…" />
      ) : packages.isError ? (
        <ErrorBox error={packages.error} onRetry={() => packages.refetch()} />
      ) : all.length === 0 ? (
        <Empty title="Nenhum pacote neste feed">Publique um pacote ou verifique o feed selecionado.</Empty>
      ) : rows.length === 0 ? (
        <Empty title="Nenhum pacote encontrado">Ajuste os filtros ou a busca.</Empty>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto">
          <Table<FeedPackage>
            persistKey="artifacts.packages.v2"
            rows={rows}
            rowKey={(p) => p.id}
            zone={zoneOf}
            selectedKey={null}
            onRowClick={(p) => nav.go('package/' + p.id)}
            sort={sort}
            onSortChange={setSort}
            columns={[
              {
                key: 'sel',
                header: (
                  <input
                    type="checkbox"
                    aria-label="Selecionar todos"
                    checked={allChecked}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() => setSelected(allChecked ? new Set() : new Set(rows.map((p) => p.id)))}
                  />
                ),
                width: 36,
                render: (p) => (
                  <input
                    type="checkbox"
                    aria-label={'Selecionar ' + p.name}
                    checked={selected.has(p.id)}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() => toggle(p.id)}
                  />
                )
              },
              {
                key: 'nome',
                header: 'Pacote',
                sortValue: (p) => p.name.toLowerCase(),
                render: (p) => {
                  const g = protocolGroup(p.protocolType)
                  const Icon = PROTOCOL_ICON[g]
                  const description = latestOf(p)?.packageDescription ?? ''
                  return (
                    <span className="flex min-w-0 items-center gap-2" title={PROTOCOL_LABEL[g] + (description ? ' — ' + description : '')}>
                      <Icon className="size-3.5 shrink-0 text-muted" />
                      <span className="shrink-0 font-medium">{p.name}</span>
                      {description && <span className="min-w-0 truncate text-muted">{description}</span>}
                    </span>
                  )
                }
              },
              {
                key: 'versao',
                header: 'Versão',
                width: 150,
                render: (p) => <IdCell>{latestOf(p)?.version ?? '—'}</IdCell>
              },
              {
                key: 'views',
                header: 'Views',
                width: 170,
                render: (p) => (
                  <span className="flex flex-wrap gap-1">
                    {(latestOf(p)?.views ?? []).map((v) => (
                      <Badge key={v.id}>@{v.name}</Badge>
                    ))}
                  </span>
                )
              },
              {
                key: 'origem',
                header: 'Origem',
                width: 150,
                sortValue: (p) => originOf(latestOf(p)).label,
                render: (p) => {
                  const o = originOf(latestOf(p))
                  return <span className={cx('block truncate', o.upstream ? 'text-fg' : 'text-muted')}>{o.label}</span>
                }
              },
              {
                key: 'data',
                header: 'Publicado',
                width: 130,
                sortValue: (p) => new Date(latestOf(p)?.publishDate ?? 0).getTime(),
                render: (p) => (
                  <span className="whitespace-nowrap text-muted">
                    <TimeAgo date={latestOf(p)?.publishDate} />
                  </span>
                )
              },
              {
                key: 'downloads',
                header: 'Downloads',
                width: 110,
                align: 'right',
                sortValue: (p) => metrics.data?.get(p.id)?.downloadCount ?? 0,
                render: (p) => <span className="narrow text-muted">{metrics.data?.get(p.id)?.downloadCount?.toLocaleString('pt-BR') ?? '—'}</span>
              }
            ]}
          />
          {packages.hasNextPage && (
            <div className="flex justify-center py-3">
              <Button onClick={() => packages.fetchNextPage()} loading={packages.isFetchingNextPage}>
                Carregar mais pacotes
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** Barra de ações da seleção múltipla: Promover, Deslistar e Excluir (todas as versões dos pacotes marcados). */
function BulkBar({ org, feed, chosen, onDone }: { org: string; feed: Feed; chosen: FeedPackage[]; onDone: () => void }) {
  const views = useFeedViews(org, feed)
  const bulk = useBulkPackageAction(org, feed)
  const [target, setTarget] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const canList = chosen.filter((p) => PROTOCOL_CAPS[protocolGroup(p.protocolType)].list === 'listar')
  const canPromote = chosen.filter((p) => PROTOCOL_CAPS[protocolGroup(p.protocolType)].promote)
  const canDelete = chosen.filter((p) => PROTOCOL_CAPS[protocolGroup(p.protocolType)].delete)

  const run = (packages: FeedPackage[], action: Parameters<typeof bulk.mutate>[0]['action'], confirm: string) => {
    if (!window.confirm(confirm)) return
    setMsg(null)
    bulk.mutate(
      { packages, action },
      {
        onSuccess: (r) => {
          setMsg(r.errors.length ? r.done + ' versões ok; ' + r.errors.length + ' falhas: ' + r.errors.slice(0, 3).join(' | ') : r.done + ' versões atualizadas.')
          if (r.errors.length === 0) onDone()
        },
        onError: (e) => setMsg(errMsg(e))
      }
    )
  }

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-border bg-surface-2 px-6 py-2">
      <span className="text-sm font-medium">{chosen.length} selecionado(s)</span>
      <Select className="w-40" aria-label="View de destino" value={target} onChange={(e) => setTarget(e.target.value)} disabled={bulk.isPending}>
        <option value="">Promover para…</option>
        {(views.data ?? []).map((v) => (
          <option key={v.id} value={v.name}>
            @{v.name}
          </option>
        ))}
      </Select>
      <Button
        size="sm"
        icon={<ArrowUpCircle className="size-3.5" />}
        disabled={!target || canPromote.length === 0 || bulk.isPending}
        onClick={() => run(canPromote, { kind: 'promote', view: target }, 'Promover todas as versões de ' + canPromote.length + ' pacote(s) para @' + target + '?')}
      >
        Promover
      </Button>
      <Button
        size="sm"
        icon={<AdoIcon name="EyeHide" size={14} />}
        disabled={canList.length === 0 || bulk.isPending}
        title={canList.length === 0 ? 'Deslistar só vale para NuGet e Universal' : undefined}
        onClick={() => run(canList, { kind: 'list', listed: false }, 'Deslistar todas as versões de ' + canList.length + ' pacote(s)?')}
      >
        Deslistar
      </Button>
      <Button
        size="sm"
        variant="danger"
        icon={<AdoIcon name="Delete" size={14} />}
        disabled={canDelete.length === 0 || bulk.isPending}
        loading={bulk.isPending}
        onClick={() => run(canDelete, { kind: 'delete' }, 'Excluir todas as versões de ' + canDelete.length + ' pacote(s)? Elas vão para a lixeira do feed.')}
      >
        Excluir
      </Button>
      {msg && <span className="text-[12px] break-words text-muted">{msg}</span>}
    </div>
  )
}

/** Filtro de view (@Local, @Prerelease, @Release) carregado das views do feed. */
function ViewSelect({ org, feed, value, onChange }: { org: string; feed: Feed; value: string; onChange: (v: string) => void }) {
  const views = useFeedViews(org, feed)
  if (views.isError) return <span className="text-[12px] text-fail-ink">Views indisponíveis</span>
  return (
    <Select className="w-36" aria-label="View" value={value} disabled={views.isLoading} onChange={(e) => onChange(e.target.value)}>
      <option value="">Todas as views</option>
      {(views.data ?? []).map((v) => (
        <option key={v.id} value={v.name}>
          @{v.name}
        </option>
      ))}
    </Select>
  )
}
