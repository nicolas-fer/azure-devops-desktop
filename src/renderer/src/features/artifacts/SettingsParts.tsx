// Painéis de configuração do feed: permissões, views e fontes upstream.
import { useEffect, useState } from 'react'
import { AdoIcon } from '@/components/AdoIcon'
import { Badge, Button, Empty, Field, Input, Modal, QueryView, Section, Select, Table } from '@/components/ui'
import { useScope } from '@/lib/context'
import {
  ASSIGNABLE_ROLES,
  PROTOCOL_LABEL,
  PUBLIC_UPSTREAMS,
  ROLE_LABEL,
  errMsg,
  protocolGroup,
  useFeedPermissions,
  useFeedViews,
  useFeeds,
  useIdentitySearch,
  useSetPermission,
  useUpdateFeed,
  useViewAction,
  type Feed,
  type FeedPermission,
  type FeedUpstream,
  type FeedView,
  type IdentityHit
} from './api'

const VISIBILITY_LABEL: Record<string, string> = {
  organization: 'Membros da organização',
  collection: 'Membros da organização',
  private: 'Pessoas específicas',
  none: 'Ninguém'
}

function Msg({ text, error }: { text: string | null; error?: boolean }) {
  if (!text) return null
  return <span className={'text-[12px] break-words ' + (error ? 'text-fail-ink' : 'text-done-ink')}>{text}</span>
}

// ---------------------------------------------------------------- Permissões

export function PermissionsPanel({ org, feed }: { org: string; feed: Feed }) {
  const perms = useFeedPermissions(org, feed)
  const setPerm = useSetPermission(org, feed)
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null)
  const [search, setSearch] = useState('')
  const [debounced, setDebounced] = useState('')
  const [picked, setPicked] = useState<IdentityHit | null>(null)
  const [role, setRole] = useState<string>('reader')
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search), 350)
    return () => clearTimeout(t)
  }, [search])
  const hits = useIdentitySearch(org, picked ? '' : debounced)

  const change = (p: FeedPermission, next: string, done: string) => {
    setMsg(null)
    setPerm.mutate(
      { identityDescriptor: p.identityDescriptor, identityId: p.identityId, displayName: p.displayName, role: next },
      { onSuccess: () => setMsg({ text: done }), onError: (e) => setMsg({ text: errMsg(e), error: true }) }
    )
  }

  const add = () => {
    if (!picked) return
    setMsg(null)
    setPerm.mutate(
      { identityDescriptor: picked.descriptor, identityId: picked.id, displayName: picked.customDisplayName ?? picked.providerDisplayName, role },
      {
        onSuccess: () => {
          setMsg({ text: 'Permissão adicionada.' })
          setPicked(null)
          setSearch('')
        },
        onError: (e) => setMsg({ text: errMsg(e), error: true })
      }
    )
  }

  return (
    <>
      <Section title="Adicionar usuário ou grupo">
        <div className="flex flex-col gap-3 p-4">
          <div className="grid items-end gap-3 sm:grid-cols-[1fr_200px_auto]">
            <Field label="Usuário ou grupo" hint="Digite pelo menos 2 letras do nome ou e-mail.">
              <Input
                value={picked ? (picked.customDisplayName ?? picked.providerDisplayName ?? '') : search}
                onChange={(e) => {
                  setPicked(null)
                  setSearch(e.target.value)
                }}
                placeholder="Buscar usuário ou grupo"
              />
            </Field>
            <Field label="Papel">
              <Select className="w-full" value={role} onChange={(e) => setRole(e.target.value)}>
                {ASSIGNABLE_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </option>
                ))}
              </Select>
            </Field>
            <Button variant="primary" icon={<AdoIcon name="CalculatorAddition" size={14} />} disabled={!picked} loading={setPerm.isPending} onClick={add}>
              Adicionar
            </Button>
          </div>
          {!picked && debounced.trim().length >= 2 && (
            <div className="max-h-48 overflow-auto rounded-md bg-surface shadow-callout">
              {hits.isLoading && <div className="px-3 py-2 text-muted">Buscando…</div>}
              {hits.isError && <div className="px-3 py-2 text-fail-ink">{errMsg(hits.error)}</div>}
              {hits.data && hits.data.length === 0 && <div className="px-3 py-2 text-muted">Nenhum usuário ou grupo encontrado.</div>}
              {(hits.data ?? []).map((h) => (
                <button key={h.id} type="button" className="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-row-hover" onClick={() => setPicked(h)}>
                  <span className="min-w-0 flex-1 truncate">{h.customDisplayName ?? h.providerDisplayName}</span>
                  {h.isContainer && <Badge>grupo</Badge>}
                </button>
              ))}
            </div>
          )}
          <Msg text={msg?.text ?? null} error={msg?.error} />
        </div>
      </Section>

      <Section title="Permissões do feed">
        <QueryView query={perms} empty={(d) => d.length === 0} emptyTitle="Nenhuma permissão listada">
          {(list) => (
            <Table<FeedPermission>
              persistKey="artifacts.feedSettings.permissions.v2"
              rows={list}
              rowKey={(p) => p.role + '-' + p.identityDescriptor}
              columns={[
                {
                  key: 'quem',
                  header: 'Usuário ou grupo',
                  render: (p) => <span className="block truncate font-medium">{p.displayName ?? p.identityDescriptor.split(/[;\\]/).pop() ?? p.identityDescriptor}</span>
                },
                {
                  key: 'papel',
                  header: 'Papel',
                  width: 190,
                  render: (p) =>
                    p.isInheritedRole || !(ASSIGNABLE_ROLES as readonly string[]).includes(p.role) ? (
                      <span>{ROLE_LABEL[p.role] ?? p.role}</span>
                    ) : (
                      <Select
                        className="w-40"
                        aria-label={'Papel de ' + (p.displayName ?? '')}
                        value={p.role}
                        disabled={setPerm.isPending}
                        onChange={(e) => change(p, e.target.value, 'Papel atualizado.')}
                      >
                        {ASSIGNABLE_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABEL[r]}
                          </option>
                        ))}
                      </Select>
                    )
                },
                { key: 'herdada', header: 'Origem', width: 110, render: (p) => <span className="text-muted">{p.isInheritedRole ? 'Herdada' : 'Direta'}</span> },
                {
                  key: 'remover',
                  header: '',
                  width: 120,
                  align: 'right',
                  render: (p) => (
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={<AdoIcon name="Delete" size={14} />}
                      disabled={p.isInheritedRole || setPerm.isPending}
                      title={p.isInheritedRole ? 'Permissão herdada: remova na origem' : undefined}
                      onClick={() => {
                        if (window.confirm('Remover a permissão de ' + (p.displayName ?? 'este usuário') + '?')) change(p, 'none', 'Permissão removida.')
                      }}
                    >
                      Remover
                    </Button>
                  )
                }
              ]}
            />
          )}
        </QueryView>
      </Section>
    </>
  )
}

// ---------------------------------------------------------------- Views

export function ViewsPanel({ org, feed }: { org: string; feed: Feed }) {
  const views = useFeedViews(org, feed)
  const act = useViewAction(org, feed)
  const update = useUpdateFeed(org, feed)
  const [name, setName] = useState('')
  const [visibility, setVisibility] = useState('private')
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null)
  const busy = act.isPending || update.isPending
  const fail = (e: unknown) => setMsg({ text: errMsg(e), error: true })
  return (
    <>
      <Section title="Adicionar view">
        <div className="grid items-end gap-3 p-4 sm:grid-cols-[1fr_220px_auto]">
          <Field label="Nome">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Producao" />
          </Field>
          <Field label="Visibilidade">
            <Select className="w-full" value={visibility} onChange={(e) => setVisibility(e.target.value)}>
              <option value="private">Pessoas específicas</option>
              <option value="organization">Membros da organização</option>
            </Select>
          </Field>
          <Button
            variant="primary"
            icon={<AdoIcon name="CalculatorAddition" size={14} />}
            disabled={!name.trim() || busy}
            loading={act.isPending}
            onClick={() => {
              setMsg(null)
              act.mutate({ kind: 'create', name, visibility }, { onSuccess: () => (setName(''), setMsg({ text: 'View criada.' })), onError: fail })
            }}
          >
            Adicionar
          </Button>
        </div>
        {msg && (
          <div className="px-4 pb-3">
            <Msg text={msg.text} error={msg.error} />
          </div>
        )}
      </Section>

      <Section title="Views do feed">
        <QueryView query={views} empty={(d) => d.length === 0} emptyTitle="Nenhuma view">
          {(list) => (
            <Table<FeedView>
              persistKey="artifacts.feedSettings.views"
              rows={list}
              rowKey={(v) => v.id}
              columns={[
                {
                  key: 'nome',
                  header: 'Nome',
                  render: (v) => (
                    <span className="flex items-center gap-2">
                      <span className="font-medium">@{v.name}</span>
                      {feed.defaultViewId === v.id && <Badge>padrão</Badge>}
                    </span>
                  )
                },
                { key: 'tipo', header: 'Tipo', width: 110, render: (v) => <span className="text-muted">{v.type}</span> },
                {
                  key: 'visibilidade',
                  header: 'Visibilidade',
                  width: 230,
                  render: (v) => (
                    <Select
                      className="w-52"
                      aria-label={'Visibilidade de @' + v.name}
                      value={v.visibility ?? 'private'}
                      disabled={busy}
                      onChange={(e) => {
                        setMsg(null)
                        act.mutate({ kind: 'visibility', id: v.id, visibility: e.target.value }, { onSuccess: () => setMsg({ text: 'Visibilidade de @' + v.name + ' atualizada.' }), onError: fail })
                      }}
                    >
                      {!['private', 'organization'].includes(v.visibility ?? 'private') && <option value={v.visibility}>{VISIBILITY_LABEL[v.visibility ?? ''] ?? v.visibility}</option>}
                      <option value="private">Pessoas específicas</option>
                      <option value="organization">Membros da organização</option>
                    </Select>
                  )
                },
                {
                  key: 'acoes',
                  header: '',
                  width: 300,
                  align: 'right',
                  render: (v) => (
                    <span className="flex justify-end gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy || feed.defaultViewId === v.id}
                        onClick={() => {
                          setMsg(null)
                          update.mutate({ defaultViewId: v.id }, { onSuccess: () => setMsg({ text: '@' + v.name + ' definida como padrão.' }), onError: fail })
                        }}
                      >
                        Definir como padrão
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<AdoIcon name="Delete" size={14} />}
                        disabled={busy || v.type === 'implicit' || feed.defaultViewId === v.id}
                        title={v.type === 'implicit' ? 'Views do sistema não podem ser excluídas' : feed.defaultViewId === v.id ? 'Defina outra view como padrão antes' : undefined}
                        onClick={() => {
                          if (!window.confirm('Excluir a view @' + v.name + '? Os pacotes continuam no feed.')) return
                          setMsg(null)
                          act.mutate({ kind: 'delete', id: v.id }, { onSuccess: () => setMsg({ text: 'View excluída.' }), onError: fail })
                        }}
                      >
                        Excluir
                      </Button>
                    </span>
                  )
                }
              ]}
            />
          )}
        </QueryView>
      </Section>
    </>
  )
}

// ---------------------------------------------------------------- Fontes upstream

const API_PROTOCOL: Record<string, string> = { nuget: 'nuget', npm: 'npm', maven: 'maven', pypi: 'PyPI', upack: 'upack', cargo: 'Cargo' }

export function UpstreamsPanel({ org, feed }: { org: string; feed: Feed }) {
  const update = useUpdateFeed(org, feed)
  const [adding, setAdding] = useState(false)
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null)
  const list = feed.upstreamSources ?? []
  const fail = (e: unknown) => setMsg({ text: errMsg(e), error: true })
  const save = (next: FeedUpstream[], done: string) => {
    setMsg(null)
    update.mutate({ upstreamSources: next }, { onSuccess: () => setMsg({ text: done }), onError: fail })
  }
  const move = (i: number, d: -1 | 1) => {
    const next = [...list]
    const j = i + d
    if (j < 0 || j >= next.length) return
    ;[next[i], next[j]] = [next[j]!, next[i]!]
    save(next, 'Ordem das fontes atualizada.')
  }

  return (
    <>
      <Section
        title={'Fontes upstream (' + list.length + ')'}
        actions={
          <Button size="sm" variant="primary" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={() => setAdding(true)}>
            Adicionar fonte upstream
          </Button>
        }
      >
        <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-2">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={feed.upstreamEnabled !== false}
              disabled={update.isPending}
              onChange={(e) => {
                setMsg(null)
                update.mutate({ upstreamEnabled: e.target.checked }, { onSuccess: () => setMsg({ text: 'Configuração salva.' }), onError: fail })
              }}
            />
            Permitir pacotes de fontes upstream
          </label>
          <Msg text={msg?.text ?? null} error={msg?.error} />
        </div>
        {list.length === 0 ? (
          <Empty title="Sem upstreams">Este feed não consome pacotes de fontes externas.</Empty>
        ) : (
          <Table<FeedUpstream>
            persistKey="artifacts.feedSettings.upstreams.v2"
            rows={list}
            rowKey={(u) => u.id ?? u.name + '-' + u.protocol + '-' + (u.location ?? '')}
            zone={(u) => (u.status && u.status.toLowerCase() !== 'ok' && u.status.toLowerCase() !== 'enabled' ? 'idle' : 'done')}
            columns={[
              { key: 'ordem', header: '#', width: 40, render: (u) => <span className="narrow text-muted">{list.indexOf(u) + 1}</span> },
              { key: 'nome', header: 'Nome', render: (u) => <span className="font-medium">{u.name}</span> },
              { key: 'protocolo', header: 'Protocolo', width: 110, render: (u) => PROTOCOL_LABEL[protocolGroup(u.protocol)] },
              { key: 'tipo', header: 'Tipo', width: 110, render: (u) => <span className="text-muted">{u.upstreamSourceType === 'internal' ? 'Azure Artifacts' : u.upstreamSourceType === 'public' ? 'Pública' : (u.upstreamSourceType ?? '—')}</span> },
              { key: 'local', header: 'Local', render: (u) => <span className="block max-w-[320px] truncate text-muted" title={u.location}>{u.displayLocation ?? u.location ?? '—'}</span> },
              { key: 'status', header: 'Status', width: 90, render: (u) => <span className="text-muted">{u.status ?? '—'}</span> },
              {
                key: 'acoes',
                header: '',
                width: 190,
                align: 'right',
                render: (u) => {
                  const i = list.indexOf(u)
                  return (
                    <span className="flex justify-end gap-1">
                      <Button size="sm" variant="ghost" aria-label="Subir" title="Subir" disabled={i === 0 || update.isPending} icon={<AdoIcon name="Up" size={14} />} onClick={() => move(i, -1)} />
                      <Button size="sm" variant="ghost" aria-label="Descer" title="Descer" disabled={i === list.length - 1 || update.isPending} icon={<AdoIcon name="Down" size={14} />} onClick={() => move(i, 1)} />
                      <Button
                        size="sm"
                        variant="ghost"
                        icon={<AdoIcon name="Delete" size={14} />}
                        disabled={update.isPending}
                        onClick={() => {
                          if (window.confirm('Remover a fonte ' + u.name + ' (' + PROTOCOL_LABEL[protocolGroup(u.protocol)] + ')?')) save(list.filter((x) => x !== u), 'Fonte removida.')
                        }}
                      >
                        Remover
                      </Button>
                    </span>
                  )
                }
              }
            ]}
          />
        )}
      </Section>
      <AddUpstreamModal
        open={adding}
        onClose={() => setAdding(false)}
        org={org}
        feed={feed}
        pending={update.isPending}
        onAdd={(items) => {
          setAdding(false)
          save([...list, ...items], items.length + ' fonte(s) adicionada(s).')
        }}
      />
    </>
  )
}

function AddUpstreamModal({ open, onClose, org, feed, pending, onAdd }: { open: boolean; onClose: () => void; org: string; feed: Feed; pending: boolean; onAdd: (items: FeedUpstream[]) => void }) {
  const { project } = useScope()
  const feeds = useFeeds(org, project)
  const [kind, setKind] = useState<'public' | 'internal'>('public')
  const [publicKey, setPublicKey] = useState('')
  const [otherId, setOtherId] = useState('')
  const [viewName, setViewName] = useState('')
  const [protocols, setProtocols] = useState<string[]>(['nuget', 'npm'])
  const other = (feeds.data ?? []).find((f) => f.id === otherId)
  const otherViews = useFeedViews(org, other)
  const existing = feed.upstreamSources ?? []
  const available = PUBLIC_UPSTREAMS.filter((u) => !existing.some((e) => e.location === u.location))
  useEffect(() => {
    if (otherViews.data && !otherViews.data.some((v) => v.name === viewName)) setViewName(otherViews.data.find((v) => v.name === 'Local')?.name ?? otherViews.data[0]?.name ?? '')
  }, [otherViews.data]) // eslint-disable-line react-hooks/exhaustive-deps

  const submit = () => {
    if (kind === 'public') {
      const u = available.find((x) => x.location === publicKey)
      if (u) onAdd([{ ...u }])
      return
    }
    if (!other) return
    const view = otherViews.data?.find((v) => v.name === viewName)
    const items: FeedUpstream[] = protocols.map((p) => ({
      name: other.name,
      protocol: API_PROTOCOL[p] ?? p,
      location: 'azure-feed://' + org + '/' + (other.scope.kind === 'project' ? other.scope.project + '/' : '') + other.name + '@' + viewName,
      upstreamSourceType: 'internal',
      internalUpstreamFeedId: other.id,
      internalUpstreamViewId: view?.id,
      internalUpstreamProjectId: other.project?.id
    }))
    if (items.length) onAdd(items)
  }
  const ok = kind === 'public' ? !!publicKey : !!other && !!viewName && protocols.length > 0

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Adicionar fonte upstream"
      footer={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" disabled={!ok} loading={pending} onClick={submit}>
            Adicionar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex gap-4">
          <label className="flex items-center gap-2">
            <input type="radio" name="upstream-kind" checked={kind === 'public'} onChange={() => setKind('public')} />
            Fonte pública
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="upstream-kind" checked={kind === 'internal'} onChange={() => setKind('internal')} />
            Feed do Azure Artifacts
          </label>
        </div>
        {kind === 'public' ? (
          <Field label="Fonte pública" hint={available.length === 0 ? 'Todas as fontes públicas conhecidas já estão neste feed.' : undefined}>
            <Select className="w-full" value={publicKey} onChange={(e) => setPublicKey(e.target.value)}>
              <option value="">Escolha uma fonte…</option>
              {available.map((u) => (
                <option key={u.location} value={u.location}>
                  {u.name} ({PROTOCOL_LABEL[protocolGroup(u.protocol)]})
                </option>
              ))}
            </Select>
          </Field>
        ) : (
          <>
            <Field label="Feed">
              <Select className="w-full" value={otherId} onChange={(e) => setOtherId(e.target.value)}>
                <option value="">Escolha um feed…</option>
                {(feeds.data ?? [])
                  .filter((f) => f.id !== feed.id)
                  .map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} — {f.scope.kind === 'project' ? 'projeto ' + f.scope.project : 'organização'}
                    </option>
                  ))}
              </Select>
            </Field>
            <Field label="View">
              <Select className="w-full" value={viewName} disabled={!other} onChange={(e) => setViewName(e.target.value)}>
                {(otherViews.data ?? []).map((v) => (
                  <option key={v.id} value={v.name}>
                    @{v.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Tipos de pacote">
              <div className="flex flex-wrap gap-3">
                {Object.keys(API_PROTOCOL).map((p) => (
                  <label key={p} className="flex items-center gap-1.5">
                    <input type="checkbox" checked={protocols.includes(p)} onChange={(e) => setProtocols((prev) => (e.target.checked ? [...prev, p] : prev.filter((x) => x !== p)))} />
                    {PROTOCOL_LABEL[p as keyof typeof PROTOCOL_LABEL]}
                  </label>
                ))}
              </div>
            </Field>
          </>
        )}
      </div>
    </Modal>
  )
}
