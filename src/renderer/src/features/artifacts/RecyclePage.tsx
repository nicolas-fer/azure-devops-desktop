// Lixeira do feed: versões excluídas, com Restaurar e Excluir permanentemente.
import { useState } from 'react'
import { ArrowLeft, RotateCcw, Trash2 } from 'lucide-react'
import { Button, ErrorBox, Empty, IdCell, Loading, Table, TimeAgo, formatDate } from '@/components/ui'
import { PROTOCOL_LABEL, errMsg, protocolGroup, useRecycleAction, useRecycleBin, type Feed, type RecycledRow } from './api'
import { ArtifactsFrame, FeedGate, useFeedNav } from './common'
import { PROTOCOL_ICON } from './icons'

export function RecyclePage() {
  return <FeedGate>{({ org, project, feeds, feed }) => <RecycleBody org={org} project={project} feeds={feeds} feed={feed} />}</FeedGate>
}

const rowId = (r: RecycledRow) => r.pkg.id + '@' + r.version.id

function RecycleBody({ org, project, feeds, feed }: { org: string; project: string; feeds: Feed[]; feed: Feed }) {
  const nav = useFeedNav()
  const bin = useRecycleBin(org, feed)
  const act = useRecycleAction(org, feed)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [msg, setMsg] = useState<string | null>(null)
  const rows = bin.data ?? []
  const chosen = rows.filter((r) => selected.has(rowId(r)))
  const allChecked = rows.length > 0 && chosen.length === rows.length

  const run = (list: RecycledRow[], action: 'restore' | 'purge') => {
    if (list.length === 0) return
    if (action === 'purge' && !window.confirm('Excluir permanentemente ' + list.length + ' versão(ões)? Esta ação não pode ser desfeita.')) return
    setMsg(null)
    act.mutate(
      { rows: list, action },
      {
        onSuccess: (r) => {
          setMsg(r.errors.length ? r.done + ' ok; falhas: ' + r.errors.slice(0, 3).join(' | ') : (action === 'restore' ? r.done + ' versão(ões) restaurada(s).' : r.done + ' versão(ões) excluída(s) em definitivo.'))
          setSelected(new Set())
        },
        onError: (e) => setMsg(errMsg(e))
      }
    )
  }
  const toggle = (id: string) =>
    setSelected((prev) => {
      const n = new Set(prev)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  return (
    <>
      <ArtifactsFrame
        org={org}
        project={project}
        feeds={feeds}
        feed={feed}
        subtitle={'Lixeira · ' + feed.name}
        breadcrumb={
          <Button variant="ghost" size="sm" icon={<ArrowLeft className="size-3.5" />} onClick={() => nav.go('')}>
            Voltar aos pacotes
          </Button>
        }
      />
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-6 py-2">
        <span className="text-sm font-medium">{chosen.length > 0 ? chosen.length + ' selecionado(s)' : rows.length + ' versão(ões) excluída(s)'}</span>
        <Button size="sm" icon={<RotateCcw className="size-3.5" />} disabled={chosen.length === 0 || act.isPending} onClick={() => run(chosen, 'restore')}>
          Restaurar
        </Button>
        <Button size="sm" variant="danger" icon={<Trash2 className="size-3.5" />} disabled={chosen.length === 0 || act.isPending} loading={act.isPending} onClick={() => run(chosen, 'purge')}>
          Excluir permanentemente
        </Button>
        {msg && <span className="text-[12px] break-words text-muted">{msg}</span>}
      </div>
      {bin.isLoading ? (
        <Loading label="Carregando lixeira…" />
      ) : bin.isError ? (
        <ErrorBox error={bin.error} onRetry={() => bin.refetch()} />
      ) : rows.length === 0 ? (
        <Empty title="Lixeira vazia">Pacotes excluídos do feed aparecem aqui até serem apagados em definitivo.</Empty>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto">
          <Table<RecycledRow>
            persistKey="artifacts.recycle"
            rows={rows}
            rowKey={rowId}
            zone={() => 'fail'}
            columns={[
              {
                key: 'sel',
                header: (
                  <input type="checkbox" aria-label="Selecionar todos" checked={allChecked} onChange={() => setSelected(allChecked ? new Set() : new Set(rows.map(rowId)))} />
                ),
                width: 36,
                render: (r) => <input type="checkbox" aria-label={'Selecionar ' + r.pkg.name} checked={selected.has(rowId(r))} onChange={() => toggle(rowId(r))} />
              },
              {
                key: 'pacote',
                header: 'Pacote',
                render: (r) => {
                  const g = protocolGroup(r.pkg.protocolType)
                  const Icon = PROTOCOL_ICON[g]
                  return (
                    <span className="flex items-center gap-2" title={PROTOCOL_LABEL[g]}>
                      <Icon className="size-3.5 text-muted" />
                      <span className="font-medium">{r.pkg.name}</span>
                    </span>
                  )
                }
              },
              { key: 'versao', header: 'Versão', width: 160, render: (r) => <IdCell>{r.version.version}</IdCell> },
              {
                key: 'excluido',
                header: 'Excluído',
                width: 140,
                render: (r) => (
                  <span className="text-muted" title={formatDate(r.version.deletedDate)}>
                    <TimeAgo date={r.version.deletedDate} />
                  </span>
                )
              },
              {
                key: 'apagar',
                header: 'Apagado em definitivo em',
                width: 190,
                render: (r) => <span className="text-muted">{formatDate(r.version.scheduledPermanentDeleteDate, 'dd/MM/yyyy') || '—'}</span>
              },
              {
                key: 'acoes',
                header: '',
                width: 260,
                align: 'right',
                render: (r) => (
                  <span className="flex justify-end gap-1">
                    <Button size="sm" variant="ghost" icon={<RotateCcw className="size-3.5" />} disabled={act.isPending} onClick={() => run([r], 'restore')}>
                      Restaurar
                    </Button>
                    <Button size="sm" variant="danger" icon={<Trash2 className="size-3.5" />} disabled={act.isPending} onClick={() => run([r], 'purge')}>
                      Excluir permanentemente
                    </Button>
                  </span>
                )
              }
            ]}
          />
        </div>
      )}
    </>
  )
}
