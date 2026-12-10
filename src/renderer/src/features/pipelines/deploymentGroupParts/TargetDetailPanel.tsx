import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import {
  Badge,
  Button,
  ErrorBox,
  Input,
  Loading,
  Section,
  SidePanel,
  StateLabel,
  Table,
  TimeAgo,
  formatDate,
  type Column
} from '@/components/ui'
import { ado, seg } from '@/lib/api'
import { ConfirmModal, InlineNote, errorText } from '../common'
import {
  jobResultLabel,
  jobResultZone,
  useDeploymentTargetDetail,
  useTargetJobHistory
} from './queries'
import type { DeploymentMachine, TaskAgentJobRequest } from './types'

export function TargetDetailPanel({
  org,
  project,
  groupId,
  poolId,
  target,
  onClose
}: {
  org: string
  project: string
  groupId: number
  poolId?: number
  target: DeploymentMachine | null
  onClose: () => void
}) {
  const qc = useQueryClient()
  const detail = useDeploymentTargetDetail(org, project, groupId, target?.id ?? null)
  const machine = detail.data ?? target
  const history = useTargetJobHistory(org, poolId, machine?.agent?.id)

  const [tags, setTags] = useState<string[]>([])
  const [newTag, setNewTag] = useState('')
  const [note, setNote] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [confirmRemove, setConfirmRemove] = useState(false)

  useEffect(() => {
    setTags(machine?.tags ?? [])
    setNewTag('')
    setNote(null)
  }, [machine?.id, machine?.tags])

  const tagsDirty = JSON.stringify(tags) !== JSON.stringify(machine?.tags ?? [])

  const saveTags = useMutation({
    mutationFn: () =>
      ado({
        org,
        path: `${seg(project)}/_apis/distributedtask/deploymentgroups/${groupId}/targets`,
        method: 'PATCH',
        body: [{ id: machine!.id, tags }]
      }),
    onSuccess: () => {
      setNote({ kind: 'ok', text: 'Tags atualizadas.' })
      qc.invalidateQueries({ queryKey: [org, project, 'pipelines', 'deploymentgroup', groupId] })
      qc.invalidateQueries({ queryKey: [org, project, 'pipelines', 'deploymentgroups'] })
    },
    onError: (e) => setNote({ kind: 'err', text: errorText(e) })
  })

  const removeTarget = useMutation({
    mutationFn: () =>
      ado({
        org,
        path: `${seg(project)}/_apis/distributedtask/deploymentgroups/${groupId}/targets/${machine!.id}`,
        method: 'DELETE'
      }),
    onSuccess: () => {
      setConfirmRemove(false)
      qc.invalidateQueries({ queryKey: [org, project, 'pipelines', 'deploymentgroup', groupId] })
      qc.invalidateQueries({ queryKey: [org, project, 'pipelines', 'deploymentgroups'] })
      onClose()
    }
  })

  const addTag = () => {
    const t = newTag.trim()
    if (!t || tags.includes(t)) return
    setTags((prev) => [...prev, t])
    setNewTag('')
  }

  const systemCaps = Object.entries(machine?.agent?.systemCapabilities ?? {}).sort(([a], [b]) => a.localeCompare(b))
  const userCaps = Object.entries(machine?.agent?.userCapabilities ?? {}).sort(([a], [b]) => a.localeCompare(b))
  const online = machine?.agent?.status === 'online'

  const historyCols: Column<TaskAgentJobRequest>[] = [
    {
      key: 'pipeline',
      header: 'Pipeline / Definição',
      render: (r) => <span className="truncate font-medium">{r.definition?.name ?? r.planType ?? 'Implantação'}</span>
    },
    {
      key: 'status',
      header: 'Resultado',
      width: 130,
      render: (r) => <StateLabel zone={jobResultZone(r)}>{jobResultLabel(r)}</StateLabel>
    },
    {
      key: 'when',
      header: 'Quando',
      width: 150,
      render: (r) => (
        <span className="text-[12px] text-muted" title={formatDate(r.finishTime ?? r.receiveTime ?? r.queueTime)}>
          <TimeAgo date={r.finishTime ?? r.receiveTime ?? r.queueTime} />
        </span>
      )
    }
  ]

  return (
    <>
      <SidePanel
        open={!!target}
        onClose={onClose}
        title={machine?.agent?.name ?? 'Target'}
        actions={
          machine && (
            <>
              <StateLabel zone={online ? 'done' : 'idle'}>{online ? 'Online' : 'Offline'}</StateLabel>
              <Button variant="danger" size="sm" icon={<AdoIcon name="Delete" size={14} />} onClick={() => setConfirmRemove(true)}>
                Remover
              </Button>
            </>
          )
        }
      >
        {machine && (
          <div className="flex flex-col gap-4 p-4">
            <div className="grid grid-cols-2 gap-3 rounded-md bg-surface-2 p-3 text-sm">
              <div>
                <div className="text-[12px] font-semibold text-muted">Sistema operacional</div>
                <div className="mt-0.5">{machine.agent.osDescription || '—'}</div>
              </div>
              <div>
                <div className="text-[12px] font-semibold text-muted">Versão do agente</div>
                <div className="mt-0.5 font-mono text-[12px]">{machine.agent.version || '—'}</div>
              </div>
            </div>

            {note && <InlineNote kind={note.kind}>{note.text}</InlineNote>}

            <Section
              title="Tags"
              actions={
                <Button variant="primary" size="sm" disabled={!tagsDirty} loading={saveTags.isPending} onClick={() => saveTags.mutate()}>
                  Salvar tags
                </Button>
              }
            >
              <div className="flex flex-col gap-3 p-3">
                <div className="flex flex-wrap gap-1.5">
                  {tags.length === 0 ? (
                    <span className="text-sm text-muted">Nenhuma tag definida.</span>
                  ) : (
                    tags.map((tag) => (
                      <Badge key={tag} className="gap-1 pr-1">
                        {tag}
                        <button
                          type="button"
                          aria-label={`Remover tag ${tag}`}
                          className="rounded-sm hover:text-fg"
                          onClick={() => setTags((prev) => prev.filter((t) => t !== tag))}
                        >
                          <AdoIcon name="Cancel" size={12} />
                        </button>
                      </Badge>
                    ))
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    className="w-56"
                    placeholder="Nova tag (ex.: web, prod)"
                    value={newTag}
                    onChange={(e) => setNewTag(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && addTag()}
                  />
                  <Button size="sm" icon={<AdoIcon name="CalculatorAddition" size={14} />} disabled={!newTag.trim()} onClick={addTag}>
                    Adicionar
                  </Button>
                </div>
              </div>
            </Section>

            <Section title={`Capabilities (${systemCaps.length + userCaps.length})`}>
              {detail.isLoading && systemCaps.length === 0 && userCaps.length === 0 ? (
                <Loading label="Carregando capabilities…" />
              ) : systemCaps.length === 0 && userCaps.length === 0 ? (
                <div className="px-3 py-4 text-sm text-muted">Nenhuma capability informada pelo agente.</div>
              ) : (
                <div className="max-h-64 overflow-auto">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-grid-line bg-surface-2 text-left">
                        <th className="colhead h-7 px-3">Nome</th>
                        <th className="colhead h-7 px-3">Valor</th>
                        <th className="colhead h-7 px-3">Tipo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {userCaps.map(([k, v]) => (
                        <tr key={`u:${k}`}>
                          <td className="px-3 py-1.5 font-mono text-[12px] font-medium">{k}</td>
                          <td className="px-3 py-1.5 font-mono text-[12px] break-all">{v}</td>
                          <td className="px-3 py-1.5">
                            <Badge>Usuário</Badge>
                          </td>
                        </tr>
                      ))}
                      {systemCaps.map(([k, v]) => (
                        <tr key={`s:${k}`}>
                          <td className="px-3 py-1.5 font-mono text-[12px]">{k}</td>
                          <td className="px-3 py-1.5 font-mono text-[12px] break-all text-muted">{v}</td>
                          <td className="px-3 py-1.5">
                            <Badge>Sistema</Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Section>

            <Section title="Histórico de implantações">
              {history.isLoading && <Loading label="Carregando histórico…" />}
              {history.isError && <ErrorBox className="mx-3 my-3" error={history.error} onRetry={() => history.refetch()} />}
              {history.data && history.data.length === 0 && (
                <div className="px-3 py-4 text-sm text-muted">Nenhuma implantação registrada para este target.</div>
              )}
              {history.data && history.data.length > 0 && (
                <Table
                  persistKey="pipelines.deploymentgroups.target.history"
                  rows={history.data}
                  columns={historyCols}
                  rowKey={(r) => r.requestId}
                  zone={(r) => jobResultZone(r)}
                />
              )}
            </Section>
          </div>
        )}
      </SidePanel>

      <ConfirmModal
        open={confirmRemove}
        title="Remover target"
        message={
          <>
            Tem certeza que deseja remover o target <strong>{machine?.agent?.name}</strong> deste deployment group?
          </>
        }
        confirmLabel="Remover"
        danger
        pending={removeTarget.isPending}
        error={removeTarget.error}
        onConfirm={() => removeTarget.mutate()}
        onClose={() => setConfirmRemove(false)}
      />
    </>
  )
}
