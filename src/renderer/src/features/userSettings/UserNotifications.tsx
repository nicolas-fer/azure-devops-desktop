import { useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ado, adoList } from '@/lib/api'
import { useMe, useScope } from '@/lib/context'
import { Empty, ErrorBox, Loading, PageHeader, Section, cx } from '@/components/ui'

interface Subscription {
  id: string
  description?: string
  status: string
  filter?: { eventType?: string }
}

interface EventType {
  id: string
  name: string
  category?: { id: string; name: string }
}

const isEnabled = (s: Subscription) => s.status === 'enabled'

function Switch({ checked, disabled, onChange, label }: { checked: boolean; disabled?: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        'relative h-5 w-9 shrink-0 rounded-full border transition-colors disabled:border-border disabled:bg-fill',
        checked ? 'border-accent bg-accent' : 'border-border bg-surface-2'
      )}
    >
      <span className={cx('absolute top-0.5 size-3.5 rounded-full bg-white shadow-sm transition-all', checked ? 'left-[18px]' : 'left-0.5 bg-muted')} />
    </button>
  )
}

/** Minhas assinaturas de notificação, por categoria, com liga e desliga. */
export function UserNotifications() {
  const { org } = useScope()
  const me = useMe(org)
  const queryClient = useQueryClient()
  const subsKey = ['user', org, 'subscriptions', me.data?.id]

  const subs = useQuery({
    queryKey: subsKey,
    enabled: !!me.data,
    queryFn: () => adoList<Subscription>({ org, path: '_apis/notification/subscriptions', query: { subscriberId: me.data!.id } })
  })
  const eventTypes = useQuery({
    queryKey: ['user', org, 'eventtypes'],
    staleTime: Infinity,
    queryFn: () => adoList<EventType>({ org, path: '_apis/notification/eventtypes' })
  })

  const toggle = useMutation({
    mutationFn: ({ id, enable }: { id: string; enable: boolean }) =>
      ado<Subscription>({
        org,
        method: 'PATCH',
        path: '_apis/notification/subscriptions/' + encodeURIComponent(id),
        body: { status: enable ? 'enabled' : 'disabledByUser' }
      }),
    onSuccess: (updated, vars) =>
      queryClient.setQueryData<Subscription[]>(subsKey, (old) =>
        (old ?? []).map((s) => (s.id === vars.id ? { ...s, status: updated?.status ?? (vars.enable ? 'enabled' : 'disabledByUser') } : s))
      )
  })

  const groups = useMemo(() => {
    const categoryOf = new Map((eventTypes.data ?? []).map((t) => [t.id, t.category?.name ?? 'Outras']))
    const byCategory = new Map<string, Subscription[]>()
    for (const s of subs.data ?? []) {
      const cat = (s.filter?.eventType && categoryOf.get(s.filter.eventType)) || 'Outras'
      byCategory.set(cat, [...(byCategory.get(cat) ?? []), s])
    }
    return [...byCategory.entries()]
      .map(([category, items]) => ({
        category,
        items: items.sort((a, b) => (a.description ?? '').localeCompare(b.description ?? '', 'pt-BR', { sensitivity: 'base' }))
      }))
      .sort((a, b) => a.category.localeCompare(b.category, 'pt-BR', { sensitivity: 'base' }))
  }, [subs.data, eventTypes.data])

  const total = subs.data?.length ?? 0
  const loading = me.isLoading || subs.isLoading
  return (
    <>
      <PageHeader
        title="Notificações"
        subtitle={subs.data ? total + (total === 1 ? ' assinatura' : ' assinaturas') : undefined}
        breadcrumb={<span>Configurações do usuário</span>}
      />
      <div className="flex max-w-4xl flex-col gap-4 p-6">
        {loading && <Loading />}
        {me.isError && <ErrorBox error={me.error} onRetry={() => me.refetch()} />}
        {subs.isError && <ErrorBox error={subs.error} onRetry={() => subs.refetch()} />}
        {toggle.isError && <ErrorBox error={toggle.error} />}
        {subs.data && total === 0 && <Empty title="Nenhuma assinatura sua">As notificações que você criar ou receber por padrão aparecem aqui.</Empty>}
        {groups.map((g) => (
          <Section key={g.category} title={g.category}>
            <ul>
              {g.items.map((s) => {
                const pending = toggle.isPending && toggle.variables?.id === s.id
                return (
                  <li key={s.id} className="flex min-h-10 items-center gap-3 border-b border-border px-3 py-1.5 last:border-b-0">
                    <span className={cx('min-w-0 flex-1 truncate text-sm', !isEnabled(s) && 'text-muted')}>{s.description || 'Sem descrição'}</span>
                    <Switch
                      checked={isEnabled(s)}
                      disabled={pending || s.status.startsWith('disabledBySystem')}
                      label={(isEnabled(s) ? 'Desativar: ' : 'Ativar: ') + (s.description || s.id)}
                      onChange={(v) => toggle.mutate({ id: s.id, enable: v })}
                    />
                  </li>
                )
              })}
            </ul>
          </Section>
        ))}
      </div>
    </>
  )
}
