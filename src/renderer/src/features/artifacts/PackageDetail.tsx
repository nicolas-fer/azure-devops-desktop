// Detalhe do pacote em página própria: cabeçalho com versão e ações, abas Visão geral, Versões e Upstreams.
import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { AdoIcon } from '@/components/AdoIcon'
import { ArrowUpCircle } from 'lucide-react'
import { Badge, Button, Empty, ErrorBox, IdCell, Loading, Markdown, Section, Select, Table, Tabs, TimeAgo, formatDate } from '@/components/ui'
import { openExternal, saveBase64, seg, webUrl } from '@/lib/api'
import type { Zone } from '@/lib/zones'
import {
  PROTOCOL_CAPS,
  PROTOCOL_LABEL,
  downloadPackageVersion,
  errMsg,
  protocolGroup,
  useFeedViews,
  usePackage,
  usePackageVersions,
  useProvenance,
  useVersionAction,
  useVersionDetail,
  useVersionMetrics,
  type Feed,
  type FeedPackage,
  type PackageVersion,
  type VersionAction
} from './api'
import { ArtifactsFrame, CopyBlock, FeedGate, feedPortalUrl, useArtifactParams, useFeedNav } from './common'
import { PROTOCOL_ICON } from './icons'
import { installSnippets } from './install'

type PTab = 'visao' | 'versoes' | 'upstreams'

export function PackageDetail() {
  const { pkgId } = useParams()
  return <FeedGate>{({ org, project, feeds, feed }) => <PackageBody org={org} project={project} feeds={feeds} feed={feed} pkgId={pkgId ?? ''} />}</FeedGate>
}

function PackageBody({ org, project, feeds, feed, pkgId }: { org: string; project: string; feeds: Feed[]; feed: Feed; pkgId: string }) {
  const nav = useFeedNav()
  const pkg = usePackage(org, feed, pkgId)
  const versions = usePackageVersions(org, feed, pkgId)
  return (
    <>
      <ArtifactsFrame
        org={org}
        project={project}
        feeds={feeds}
        feed={feed}
        subtitle={pkg.data ? pkg.data.name + ' · ' + feed.name : feed.name}
        breadcrumb={
          <Button variant="ghost" size="sm" icon={<AdoIcon name="Back" size={14} />} onClick={() => nav.go('')}>
            Voltar aos pacotes
          </Button>
        }
      />
      {pkg.isLoading || versions.isLoading ? (
        <Loading label="Carregando pacote…" />
      ) : pkg.isError ? (
        <ErrorBox error={pkg.error} onRetry={() => pkg.refetch()} />
      ) : versions.isError ? (
        <ErrorBox error={versions.error} onRetry={() => versions.refetch()} />
      ) : !pkg.data ? (
        <Empty title="Pacote não encontrado" />
      ) : (
        <PackageView org={org} feed={feed} pkg={pkg.data} versions={versions.data ?? []} />
      )}
    </>
  )
}

const metaStr = (v: PackageVersion | undefined, ...keys: string[]): string | undefined => {
  const d = v?.protocolMetadata?.data
  if (!d) return undefined
  for (const k of keys) {
    const x = d[k]
    if (typeof x === 'string' && x) return x
    if (Array.isArray(x) && x.length) return x.join(', ')
  }
  return undefined
}

function PackageView({ org, feed, pkg, versions }: { org: string; feed: Feed; pkg: FeedPackage; versions: PackageVersion[] }) {
  const { sp, set } = useArtifactParams()
  const nav = useFeedNav()
  const sorted = [...versions].sort((a, b) => new Date(b.publishDate).getTime() - new Date(a.publishDate).getTime())
  const current = sorted.find((v) => v.version === sp.get('v')) ?? sorted.find((v) => v.isLatest) ?? sorted[0]
  const tab = (['visao', 'versoes', 'upstreams'].includes(sp.get('ptab') ?? '') ? sp.get('ptab') : 'visao') as PTab
  const g = protocolGroup(pkg.protocolType)
  const Icon = PROTOCOL_ICON[g]
  if (!current) return <Empty title="Nenhuma versão encontrada" />

  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <div className="border-b border-border px-6 py-4">
        <div className="flex flex-wrap items-center gap-3">
          <Icon className="size-5 text-muted" />
          <h2 className="min-w-0 truncate text-xl font-semibold tracking-[-0.02em]">{pkg.name}</h2>
          <Badge>{PROTOCOL_LABEL[g]}</Badge>
          <Select className="w-48" aria-label="Versão" value={current.version} onChange={(e) => set({ v: e.target.value })}>
            {sorted.map((v) => (
              <option key={v.id} value={v.version}>
                {v.version}
                {v.isLatest ? ' (última)' : ''}
              </option>
            ))}
          </Select>
          <div className="flex-1" />
          <VersionActions org={org} feed={feed} pkg={pkg} version={current} onDeleted={() => nav.go('')} />
        </div>
        <p className="mt-1 text-muted">{current.packageDescription || current.description || 'Sem descrição.'}</p>
      </div>
      <div className="border-b border-border px-6">
        <Tabs<PTab>
          tabs={[
            { key: 'visao', label: 'Visão geral' },
            { key: 'versoes', label: 'Versões', count: sorted.length },
            { key: 'upstreams', label: 'Upstreams' }
          ]}
          value={tab}
          onChange={(k) => set({ ptab: k === 'visao' ? null : k })}
        />
      </div>
      <div className="p-6">
        {tab === 'visao' && <Overview org={org} feed={feed} pkg={pkg} version={current} />}
        {tab === 'versoes' && <VersionsTab org={org} feed={feed} pkg={pkg} versions={sorted} />}
        {tab === 'upstreams' && <UpstreamsTab org={org} feed={feed} pkg={pkg} version={current} />}
      </div>
    </div>
  )
}

/** Botões de ação de uma versão, conforme o tipo do pacote (baixar, promover, deslistar, deprecar, yank, excluir). */
function VersionActions({ org, feed, pkg, version, onDeleted, compact }: { org: string; feed: Feed; pkg: FeedPackage; version: PackageVersion; onDeleted?: () => void; compact?: boolean }) {
  const g = protocolGroup(pkg.protocolType)
  const caps = PROTOCOL_CAPS[g]
  const act = useVersionAction(org, feed, pkg)
  const views = useFeedViews(org, feed)
  const [target, setTarget] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [downloading, setDownloading] = useState(false)
  const available = (views.data ?? []).filter((v) => !version.views.some((x) => x.name === v.name))
  const busy = act.isPending || downloading

  const run = (action: VersionAction, confirm?: string, after?: () => void) => {
    if (confirm && !window.confirm(confirm)) return
    setError(null)
    act.mutate({ version: version.version, action }, { onSuccess: after, onError: (e) => setError(errMsg(e)) })
  }
  const download = async () => {
    setError(null)
    if (caps.download === 'portal') {
      openExternal(webUrl(org, (feed.scope.kind === 'project' ? seg(feed.scope.project) + '/' : '') + '_artifacts/feed/' + seg(feed.name) + '/' + PROTOCOL_LABEL[g] + '/' + seg(pkg.name) + '/overview/' + seg(version.version)))
      return
    }
    setDownloading(true)
    try {
      saveBase64(await downloadPackageVersion(org, feed, pkg, version.version), pkg.name + '.' + version.version + '.nupkg')
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setDownloading(false)
    }
  }
  const listLabel = caps.list === 'yank' ? (version.isListed ? 'Yank' : 'Desfazer yank') : version.isListed ? 'Deslistar' : 'Listar'

  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap items-center justify-end gap-1">
        {caps.download && (
          <Button size="sm" variant={compact ? 'ghost' : 'default'} disabled={busy} loading={downloading} icon={caps.download === 'portal' ? <AdoIcon name="NavigateExternalInline" size={14} /> : <AdoIcon name="Download" size={14} />} onClick={download} title={caps.download === 'portal' ? 'Abre o portal para baixar este tipo de pacote' : undefined}>
            Baixar
          </Button>
        )}
        {caps.promote && available.length > 0 && (
          <>
            <Select className="w-36" aria-label="View de destino" value={target} onChange={(e) => setTarget(e.target.value)} disabled={busy}>
              <option value="">Promover para…</option>
              {available.map((v) => (
                <option key={v.id} value={v.name}>
                  @{v.name}
                </option>
              ))}
            </Select>
            <Button size="sm" variant={compact ? 'ghost' : 'default'} disabled={!target || busy} icon={<ArrowUpCircle className="size-3.5" />} onClick={() => run({ kind: 'promote', view: target }, undefined, () => setTarget(''))}>
              Promover
            </Button>
          </>
        )}
        {caps.list && (
          <Button
            size="sm"
            variant={compact ? 'ghost' : 'default'}
            disabled={busy}
            icon={version.isListed ? <AdoIcon name="EyeHide" size={14} /> : <AdoIcon name="EyeShow" size={14} />}
            onClick={() => run({ kind: 'list', listed: !version.isListed }, version.isListed ? listLabel + ' a versão ' + version.version + '?' : undefined)}
          >
            {listLabel}
          </Button>
        )}
        {caps.deprecate && (
          <Button
            size="sm"
            variant={compact ? 'ghost' : 'default'}
            disabled={busy}
            icon={<AdoIcon name="Warning" size={14} />}
            onClick={() => {
              const msg = window.prompt('Mensagem de deprecação para ' + pkg.name + '@' + version.version + ' (deixe em branco para remover a deprecação):')
              if (msg === null) return
              run({ kind: 'deprecate', message: msg })
            }}
          >
            Deprecar
          </Button>
        )}
        {caps.cargoYank && (
          <>
            <Button size="sm" variant={compact ? 'ghost' : 'default'} disabled={busy} icon={<AdoIcon name="Blocked" size={14} />} onClick={() => run({ kind: 'yank', yanked: true }, 'Fazer yank da versão ' + version.version + '?')}>
              Yank
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => run({ kind: 'yank', yanked: false })}>
              Desfazer yank
            </Button>
          </>
        )}
        {caps.delete && (
          <Button
            size="sm"
            variant="danger"
            disabled={busy}
            loading={act.isPending}
            icon={<AdoIcon name="Delete" size={14} />}
            onClick={() => run({ kind: 'delete' }, 'Excluir a versão ' + version.version + ' de ' + pkg.name + '? Ela vai para a lixeira do feed.', onDeleted && versionsLeft(pkg) <= 1 ? onDeleted : undefined)}
          >
            Excluir
          </Button>
        )}
      </div>
      {error && <span className="max-w-full text-right text-[12px] break-all text-fail-ink">{error}</span>}
    </div>
  )
}
const versionsLeft = (pkg: FeedPackage) => pkg.versions.length

function Overview({ org, feed, pkg, version }: { org: string; feed: Feed; pkg: FeedPackage; version: PackageVersion }) {
  const detail = useVersionDetail(org, feed, pkg.id, version.id)
  const metrics = useVersionMetrics(org, feed, pkg.id, version.id)
  const prov = useProvenance(org, feed, pkg.id, version.id)
  const full = detail.data ?? version
  const readme = metaStr(full, 'readme', 'Readme')
  const body = readme ?? full.description ?? full.packageDescription ?? ''
  const authors = full.author || metaStr(full, 'authors', 'author', 'Authors')
  const tags = full.tags && full.tags.length > 0 ? full.tags.join(', ') : metaStr(full, 'tags', 'keywords')
  const links = [
    ['Página do projeto', metaStr(full, 'projectUrl', 'homepage', 'url')],
    ['Licença', metaStr(full, 'licenseUrl', 'license')],
    ['Repositório', metaStr(full, 'repositoryUrl', 'repository')]
  ].filter((x): x is [string, string] => !!x[1] && /^https?:\/\//.test(x[1]!))
  const snippets = installSnippets({ org, feed, pkg, version: version.version })
  const deps = full.dependencies ?? []
  const data = prov.data?.provenance?.data ?? null
  const pick = (...keys: string[]) => keys.map((k) => data?.[k]).find((x) => !!x)
  const buildId = pick('Build.BuildId', 'buildId')
  const prow: [string, string | undefined][] = [
    ['Repositório', pick('Build.Repository.Name', 'Build.Repository.Uri', 'repository')],
    ['Branch', pick('Build.SourceBranch', 'Build.SourceBranchName')],
    ['Commit', pick('Build.SourceVersion', 'commit')],
    ['Build', pick('Build.BuildNumber', 'Build.BuildId')]
  ]

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex min-w-0 flex-col gap-4">
        {snippets.length > 0 && (
          <Section title="Instalação">
            <div className="flex flex-col gap-3 p-3">
              {snippets.map((s) => (
                <CopyBlock key={s.title} title={s.title} code={s.code} />
              ))}
            </div>
          </Section>
        )}
        <Section title={readme ? 'README' : 'Descrição'}>
          <div className="p-3">{body ? <Markdown>{body}</Markdown> : <p className="text-muted">Sem descrição ou README para esta versão.</p>}</div>
        </Section>
        <Section title={'Dependências (' + deps.length + ')'}>
          {deps.length === 0 ? (
            <p className="p-3 text-muted">Sem dependências declaradas nesta versão.</p>
          ) : (
            <ul className="flex flex-col">
              {deps.map((d, i) => (
                <li key={d.packageName + '-' + i} className="flex items-center gap-3 border-b border-border px-3 py-1 text-sm last:border-b-0">
                  <span className="font-medium">{d.packageName}</span>
                  <span className="narrow text-muted">{d.versionRange ?? ''}</span>
                  <span className="ml-auto text-[12px] text-muted">{d.group ?? ''}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <Section title="Detalhes">
          <dl className="flex flex-col gap-2 p-3">
            <Row label="Versão">
              <IdCell>{version.version}</IdCell>
            </Row>
            <Row label="Publicado">{version.publishDate ? formatDate(version.publishDate) : '—'}</Row>
            <Row label="Autores">{authors || '—'}</Row>
            <Row label="Tags">{tags || '—'}</Row>
            <Row label="Views">
              <span className="flex flex-wrap gap-1">
                {version.views.length === 0 ? '—' : version.views.map((v) => <Badge key={v.id}>@{v.name}</Badge>)}
              </span>
            </Row>
            <Row label="Links">
              {links.length === 0 ? (
                '—'
              ) : (
                <span className="flex flex-col gap-0.5">
                  {links.map(([l, u]) => (
                    <button key={l} type="button" className="w-fit text-left underline" onClick={() => openExternal(u)}>
                      {l}
                    </button>
                  ))}
                </span>
              )}
            </Row>
          </dl>
        </Section>
        <Section title="Estatísticas">
          {metrics.isError ? (
            <p className="p-3 text-muted">Estatísticas indisponíveis para este feed.</p>
          ) : (
            <dl className="flex flex-col gap-2 p-3">
              <Row label="Downloads">{metrics.isLoading ? '…' : (metrics.data?.downloadCount ?? 0).toLocaleString('pt-BR')}</Row>
              <Row label="Usuários">{metrics.isLoading ? '…' : (metrics.data?.downloadUniqueUsers ?? 0).toLocaleString('pt-BR')}</Row>
              <Row label="Último download">{metrics.data?.lastDownloaded ? <TimeAgo date={metrics.data.lastDownloaded} /> : '—'}</Row>
            </dl>
          )}
        </Section>
        <Section title="Proveniência">
          {prov.isLoading ? (
            <p className="p-3 text-muted">Carregando…</p>
          ) : !data || Object.keys(data).length === 0 ? (
            <p className="p-3 text-muted">Sem informação de proveniência: a versão não foi publicada por um pipeline ou veio de um upstream.</p>
          ) : (
            <dl className="flex flex-col gap-2 p-3">
              {prow.map(([l, v]) => (
                <Row key={l} label={l}>
                  <span className="break-all">{v ?? '—'}</span>
                </Row>
              ))}
              {buildId && (
                <Button size="sm" variant="ghost" icon={<AdoIcon name="NavigateExternalInline" size={14} />} onClick={() => openExternal(webUrl(org, (feed.scope.kind === 'project' ? seg(feed.scope.project) + '/' : '') + '_build/results?buildId=' + seg(buildId)))}>
                  Abrir build no portal
                </Button>
              )}
            </dl>
          )}
        </Section>
      </div>
    </div>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-sm font-semibold">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  )
}

function VersionsTab({ org, feed, pkg, versions }: { org: string; feed: Feed; pkg: FeedPackage; versions: PackageVersion[] }) {
  const { set } = useArtifactParams()
  return (
    <Table<PackageVersion>
      persistKey="artifacts.package.versions.v2"
      rows={versions}
      rowKey={(v) => v.id}
      zone={(v): Zone => (v.isListed ? 'done' : 'idle')}
      onRowClick={(v) => set({ v: v.version, ptab: null })}
      columns={[
        {
          key: 'versao',
          header: 'Versão',
          width: 170,
          render: (v) => (
            <span className="inline-flex items-center gap-2">
              <IdCell>{v.version}</IdCell>
              {v.isLatest && <Badge>última</Badge>}
              {!v.isListed && <Badge>não listada</Badge>}
            </span>
          )
        },
        {
          key: 'views',
          header: 'Views',
          width: 200,
          render: (v) => (
            <span className="flex flex-wrap gap-1">
              {v.views.map((x) => (
                <Badge key={x.id}>@{x.name}</Badge>
              ))}
            </span>
          )
        },
        {
          key: 'data',
          header: 'Publicado',
          width: 150,
          render: (v) => (
            <span className="text-muted" title={formatDate(v.publishDate)}>
              <TimeAgo date={v.publishDate} />
            </span>
          )
        },
        { key: 'autor', header: 'Autor', width: 140, render: (v) => <span className="truncate text-muted">{v.author || '—'}</span> },
        {
          key: 'acoes',
          header: '',
          width: 560,
          align: 'right',
          render: (v) => (
            <span onClick={(e) => e.stopPropagation()}>
              <VersionActions org={org} feed={feed} pkg={pkg} version={v} compact />
            </span>
          )
        }
      ]}
    />
  )
}

function UpstreamsTab({ org, feed, pkg, version }: { org: string; feed: Feed; pkg: FeedPackage; version: PackageVersion }) {
  const chain = version.sourceChain ?? []
  const g = protocolGroup(pkg.protocolType)
  const sources = (feed.upstreamSources ?? []).filter((u) => protocolGroup(u.protocol) === g)
  return (
    <div className="flex max-w-4xl flex-col gap-4">
      <Section title="Origem desta versão">
        {chain.length === 0 ? (
          <p className="p-3 text-muted">A versão {version.version} foi publicada diretamente neste feed.</p>
        ) : (
          <ul className="flex flex-col">
            {chain.map((s, i) => (
              <li key={(s.id ?? '') + i} className="flex items-center gap-3 border-b border-border px-3 py-1.5 last:border-b-0">
                <span className="narrow text-muted">{i + 1}</span>
                <span className="font-medium">{s.name ?? s.feedName ?? 'Upstream'}</span>
                <span className="min-w-0 flex-1 truncate text-muted">{s.location ?? ''}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
      <Section
        title={'Fontes upstream de ' + PROTOCOL_LABEL[g] + ' (' + sources.length + ')'}
        actions={
          <Button size="sm" variant="ghost" icon={<AdoIcon name="NavigateExternalInline" size={14} />} onClick={() => openExternal(feedPortalUrl(org, feed, '/search'))} title="A busca em upstreams não tem API pública: abre o portal">
            Buscar em upstreams
          </Button>
        }
      >
        {sources.length === 0 ? (
          <p className="p-3 text-muted">Este feed não tem fontes upstream para este tipo de pacote.</p>
        ) : (
          <ul className="flex flex-col">
            {sources.map((u, i) => (
              <li key={(u.id ?? '') + i} className="flex items-center gap-3 border-b border-border px-3 py-1.5 last:border-b-0">
                <span className="narrow text-muted">{i + 1}</span>
                <span className="font-medium">{u.name}</span>
                <span className="min-w-0 flex-1 truncate text-muted">{u.displayLocation ?? u.location ?? ''}</span>
                <Badge>{u.upstreamSourceType === 'internal' ? 'Azure Artifacts' : 'Pública'}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  )
}
