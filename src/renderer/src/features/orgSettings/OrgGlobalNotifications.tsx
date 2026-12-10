import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ado, adoList, seg, webUrl } from '@/lib/api'
import { useScope } from '@/lib/context'
import { Button, Empty, ErrorBox, ExternalButton, Input, Loading, PageHeader, Section, Table, Tabs } from '@/components/ui'
import { errMsg } from '../projectSettings/shared'
import { searchGroups, type IdentityHit } from './geralParts/usersApi'

interface Subscription {
  id: string
  description?: string
  status?: string
  subscriber?: { id?: string; displayName?: string }
  filter?: { eventType?: string }
  scope?: { name?: string }
}

const CATEGORY: Record<string, string> = {
  'ms.vss-code': 'Repositórios',
  'ms.vss-work': 'Boards',
  'ms.vss-build': 'Pipelines',
  'ms.vss-release': 'Pipelines',
  'ms.vss-test': 'Planos de teste',
  'ms.vss-wiki': 'Wiki',
  'ms.vss-artifacts': 'Artifacts',
  'ms.vss-packages': 'Artifacts'
}

const categoryOf = (eventType?: string) => {
  if (!eventType) return 'Outros'
  const key = Object.keys(CATEGORY).find((item) => eventType.startsWith(item))
  return key ? CATEGORY[key] : 'Outros'
}

const isDefault = (item: Subscription) => /default/i.test(item.subscriber?.displayName ?? '') || (item.subscriber?.id ?? '').startsWith('00000002')

async function loadSubscriptions(org: string, subscriberId?: string) {
  return adoList<Subscription>({
    org,
    path: '_apis/notification/subscriptions',
    query: { queryFlags: 'includeAllSubscriptions', subscriberId }
  })
}

export function OrgGlobalNotifications() {
  const { org } = useScope()
  const qc = useQueryClient()
  const [tab, setTab] = useState<'defaults' | 'subscribers' | 'stats' | 'settings'>('defaults')
  const portal = webUrl(org, '_settings/organizationNotificationSettings')

  return (
    <>
      <PageHeader title="Notificações globais" actions={<ExternalButton url={portal} label="Abrir no navegador" />}>
        <Tabs
          tabs={[
            { key: 'defaults', label: 'Assinaturas padrão' },
            { key: 'subscribers', label: 'Assinantes' },
            { key: 'stats', label: 'Estatísticas' },
            { key: 'settings', label: 'Configurações' }
          ]}
          value={tab}
          onChange={setTab}
        />
      </PageHeader>
      <div className="flex flex-col gap-4 p-6">
        {tab === 'defaults' && <Defaults org={org} onChanged={() => qc.invalidateQueries({ queryKey: ['os', org, 'notif'] })} />}
        {tab === 'subscribers' && <Subscribers org={org} />}
        {tab === 'stats' && <PortalNote title="Estatísticas de entrega não têm API pública nesta versão." url={portal} />}
        {tab === 'settings' && <PortalNote title="As configurações globais de notificação são alteradas no portal." url={portal} />}
      </div>
    </>
  )
}

function Defaults({ org, onChanged }: { org: string; onChanged: () => void }) {
  const subs = useQuery({
    queryKey: ['os', org, 'notif', 'defaults'],
    enabled: !!org,
    queryFn: () => loadSubscriptions(org)
  })
  const [error, setError] = useState<string | null>(null)
  const toggle = useMutation({
    mutationFn: (item: Subscription) =>
      ado({
        org,
        method: 'PATCH',
        path: `_apis/notification/subscriptions/${seg(item.id)}`,
        contentType: 'application/json-patch+json',
        body: [{ op: 'replace', path: '/status', value: item.status === 'enabled' ? 'disabled' : 'enabled' }]
      }),
    onSuccess: onChanged,
    onError: (reason) => setError(errMsg(reason))
  })
  const defaults = useMemo(() => {
    const rows = subs.data ?? []
    const marked = rows.filter(isDefault)
    return marked.length > 0 ? marked : rows
  }, [subs.data])
  const groups = useMemo(() => {
    const map = new Map<string, Subscription[]>()
    for (const item of defaults) {
      const key = categoryOf(item.filter?.eventType)
      map.set(key, [...(map.get(key) ?? []), item])
    }
    return [...map.entries()]
  }, [defaults])

  if (subs.isLoading) return <Loading />
  if (subs.isError) return <ErrorBox error={subs.error} onRetry={() => subs.refetch()} />
  if (defaults.length === 0) return <Empty title="Nenhuma assinatura padrão" />
  return (
    <div className="flex flex-col gap-4">
      {error && <ErrorBox error={error} />}
      {groups.map(([category, items]) => (
        <Section key={category} title={category}>
          <ul>
            {items.map((item) => {
              const on = item.status !== 'disabled'
              return (
                <li key={item.id} className="flex items-center gap-3 border-b border-border px-3 py-2 text-sm last:border-b-0">
                  <span className="flex-1">{item.description || item.filter?.eventType || item.id}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={on}
                    aria-label={on ? 'Desligar assinatura' : 'Ligar assinatura'}
                    disabled={toggle.isPending}
                    onClick={() => toggle.mutate(item)}
                    className={`relative h-5 w-9 rounded-full ${on ? 'bg-accent' : 'bg-surface-2 border border-border'}`}
                  >
                    <span className={`absolute top-0.5 size-4 rounded-full bg-surface ${on ? 'right-0.5' : 'left-0.5'}`} />
                  </button>
                </li>
              )
            })}
          </ul>
        </Section>
      ))}
    </div>
  )
}

function Subscribers({ org }: { org: string }) {
  const [text, setText] = useState('')
  const [picked, setPicked] = useState<IdentityHit | null>(null)
  const hits = useQuery({
    queryKey: ['os', org, 'identity-search', text],
    enabled: text.trim().length >= 2,
    queryFn: () => searchGroups(org, text.trim())
  })
  const subs = useQuery({
    queryKey: ['os', org, 'notif', 'subscriber', picked?.id],
    enabled: !!picked,
    queryFn: () => loadSubscriptions(org, picked!.id)
  })
  return (
    <div className="flex flex-col gap-4">
      <Input value={text} onChange={(event) => setText(event.target.value)} placeholder="Buscar uma identidade" className="w-80" aria-label="Buscar assinante" />
      {hits.data && hits.data.length > 0 && (
        <ul className="max-h-40 overflow-auto rounded-sm border border-border bg-surface">
          {hits.data.slice(0, 12).map((hit) => (
            <li key={hit.id}>
              <button type="button" className="w-full px-3 py-1.5 text-left text-sm hover:bg-surface-2" onClick={() => setPicked(hit)}>
                {hit.providerDisplayName}
              </button>
            </li>
          ))}
        </ul>
      )}
      {picked && <div className="text-sm">Assinaturas de <b>{picked.providerDisplayName}</b></div>}
      {subs.isLoading && <Loading />}
      {subs.isError && <ErrorBox error={subs.error} onRetry={() => subs.refetch()} />}
      {subs.data &&
        (subs.data.length === 0 ? (
          <Empty title="Nenhuma assinatura para essa identidade" />
        ) : (
          <Section title="Assinaturas">
            <Table
              persistKey="orgSettings.notifications.subscriber"
              rows={subs.data}
              rowKey={(item) => item.id}
              columns={[
                { key: 'desc', header: 'Assinatura', render: (item) => item.description || item.filter?.eventType || item.id },
                { key: 'cat', header: 'Categoria', render: (item) => categoryOf(item.filter?.eventType) },
                { key: 'status', header: 'Situação', render: (item) => (item.status === 'disabled' ? 'Desligada' : 'Ligada') }
              ]}
            />
          </Section>
        ))}
    </div>
  )
}

function PortalNote({ title, url }: { title: string; url: string }) {
  return (
    <Empty title={title}>
      <ExternalButton url={url} label="Abrir no portal" />
    </Empty>
  )
}
