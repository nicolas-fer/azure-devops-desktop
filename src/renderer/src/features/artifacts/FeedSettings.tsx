// Configurações do feed (editáveis): Detalhes do feed, Permissões, Views e Fontes upstream.
import { useEffect, useState } from 'react'
import { Tabs, Section, Field, Input, Textarea, Button } from '@/components/ui'
import { errMsg, useDeleteFeed, useFeedRetention, useSaveRetention, useUpdateFeed, type Feed } from './api'
import { useArtifactParams, useFeedNav } from './common'
import { PermissionsPanel, UpstreamsPanel, ViewsPanel } from './SettingsParts'

type Sub = 'detalhes' | 'permissoes' | 'views' | 'upstreams'

export function FeedSettings({ org, feed }: { org: string; feed: Feed }) {
  const { sp, set } = useArtifactParams()
  const sub = (['detalhes', 'permissoes', 'views', 'upstreams'].includes(sp.get('sub') ?? '') ? sp.get('sub') : 'detalhes') as Sub
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="border-b border-border px-6">
        <Tabs<Sub>
          tabs={[
            { key: 'detalhes', label: 'Detalhes do feed' },
            { key: 'permissoes', label: 'Permissões' },
            { key: 'views', label: 'Views' },
            { key: 'upstreams', label: 'Fontes upstream' }
          ]}
          value={sub}
          onChange={(k) => set({ sub: k === 'detalhes' ? null : k })}
        />
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-6">
        <div className="mx-auto flex max-w-4xl flex-col gap-4">
          {sub === 'detalhes' && <DetailsPanel org={org} feed={feed} />}
          {sub === 'permissoes' && <PermissionsPanel org={org} feed={feed} />}
          {sub === 'views' && <ViewsPanel org={org} feed={feed} />}
          {sub === 'upstreams' && <UpstreamsPanel org={org} feed={feed} />}
        </div>
      </div>
    </div>
  )
}

function Notice({ text, error }: { text: string | null; error?: boolean }) {
  if (!text) return null
  return <span className={'text-[12px] break-words ' + (error ? 'text-fail-ink' : 'text-done-ink')}>{text}</span>
}

function DetailsPanel({ org, feed }: { org: string; feed: Feed }) {
  const nav = useFeedNav()
  const update = useUpdateFeed(org, feed)
  const remove = useDeleteFeed(org, feed)
  const retention = useFeedRetention(org, feed)
  const saveRetention = useSaveRetention(org, feed)

  const [name, setName] = useState(feed.name)
  const [description, setDescription] = useState(feed.description ?? '')
  const [hideDeleted, setHideDeleted] = useState(!!feed.hideDeletedPackageVersions)
  const [detailsMsg, setDetailsMsg] = useState<{ text: string; error?: boolean } | null>(null)
  useEffect(() => {
    setName(feed.name)
    setDescription(feed.description ?? '')
    setHideDeleted(!!feed.hideDeletedPackageVersions)
    setDetailsMsg(null)
  }, [feed.id, feed.name, feed.description, feed.hideDeletedPackageVersions])

  const [count, setCount] = useState('')
  const [days, setDays] = useState('')
  const [retMsg, setRetMsg] = useState<{ text: string; error?: boolean } | null>(null)
  useEffect(() => {
    setCount(retention.data?.countLimit ? String(retention.data.countLimit) : '')
    setDays(retention.data?.daysToKeepRecentlyDownloadedPackages ? String(retention.data.daysToKeepRecentlyDownloadedPackages) : '')
  }, [retention.data])

  const dirty = name.trim() !== feed.name || description !== (feed.description ?? '') || hideDeleted !== !!feed.hideDeletedPackageVersions
  const countN = Number(count)
  const daysN = Number(days)
  const retentionValid = Number.isInteger(countN) && countN >= 1 && countN <= 5000 && Number.isInteger(daysN) && daysN >= 1 && daysN <= 365

  return (
    <>
      <Section title="Detalhes do feed">
        <div className="flex flex-col gap-4 p-4">
          <Field label="Nome">
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Descrição">
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-1" checked={hideDeleted} onChange={(e) => setHideDeleted(e.target.checked)} />
            <span>
              <span className="font-medium">Ocultar versões excluídas</span>
              <span className="block text-[12px] text-muted">Versões excluídas deixam de aparecer na listagem dos clientes de pacote.</span>
            </span>
          </label>
          <div className="flex items-center gap-3">
            <Button
              variant="primary"
              disabled={!dirty || !name.trim()}
              loading={update.isPending}
              onClick={() => {
                setDetailsMsg(null)
                update.mutate(
                  { name: name.trim(), description, hideDeletedPackageVersions: hideDeleted },
                  { onSuccess: () => setDetailsMsg({ text: 'Detalhes salvos.' }), onError: (e) => setDetailsMsg({ text: errMsg(e), error: true }) }
                )
              }}
            >
              Salvar
            </Button>
            <Notice text={detailsMsg?.text ?? null} error={detailsMsg?.error} />
          </div>
        </div>
      </Section>

      <Section title="Políticas de retenção">
        <div className="flex flex-col gap-4 p-4">
          {retention.isLoading && <p className="text-muted">Carregando política de retenção…</p>}
          {retention.isError && <p className="text-muted">Não foi possível ler a política atual ({errMsg(retention.error)}). Você ainda pode definir uma nova.</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Máximo de versões por pacote" hint="De 1 a 5000. Versões mais antigas além do limite são excluídas.">
              <Input type="number" min={1} max={5000} value={count} onChange={(e) => setCount(e.target.value)} />
            </Field>
            <Field label="Dias para manter pacotes baixados recentemente" hint="De 1 a 365. Versões baixadas nesse período não são excluídas pelo limite.">
              <Input type="number" min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} />
            </Field>
          </div>
          <div className="flex items-center gap-3">
            <Button
              variant="primary"
              disabled={!retentionValid}
              loading={saveRetention.isPending}
              onClick={() => {
                setRetMsg(null)
                saveRetention.mutate(
                  { countLimit: countN, daysToKeepRecentlyDownloadedPackages: daysN },
                  { onSuccess: () => setRetMsg({ text: 'Retenção salva.' }), onError: (e) => setRetMsg({ text: errMsg(e), error: true }) }
                )
              }}
            >
              Salvar retenção
            </Button>
            <Notice text={retMsg?.text ?? null} error={retMsg?.error} />
          </div>
        </div>
      </Section>

      <Section title="Excluir feed">
        <div className="flex flex-wrap items-center gap-3 p-4">
          <p className="min-w-0 flex-1 text-muted">Exclui o feed {feed.name} e seus pacotes. O feed vai para a lixeira de feeds da organização, onde pode ser restaurado por até 30 dias.</p>
          <Button
            variant="danger"
            loading={remove.isPending}
            onClick={() => {
              const typed = window.prompt('Para excluir o feed, digite o nome dele: ' + feed.name)
              if (typed === null) return
              if (typed.trim() !== feed.name) {
                setDetailsMsg({ text: 'O nome digitado não confere; o feed não foi excluído.', error: true })
                return
              }
              remove.mutate(undefined, { onSuccess: () => nav.go('', {}, null), onError: (e) => setDetailsMsg({ text: errMsg(e), error: true }) })
            }}
          >
            Excluir feed
          </Button>
        </div>
      </Section>
    </>
  )
}
