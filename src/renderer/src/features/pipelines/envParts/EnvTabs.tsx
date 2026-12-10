// Abas do detalhe de environment: Recursos e Deployments.
import { useMemo, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { Badge, Button, Empty, ErrorBox, IconButton, Loading, Person, Select, StateLabel, StatusIcon, Table, Toolbar, ToolbarGroup, ToolbarSearch, formatDate, type Column, type Zone } from '@/components/ui'
import { ado, seg } from '@/lib/api'
import { ConfirmModal } from '../common'
import { formatMs, runDurationMs } from '../lib'
import { useEnvRecords } from '../queries'
import type { EnvDeploymentRecord, Environment } from '../types'
import { AddResourceModal, useInvalidateEnvs, type ResourceKind } from './EnvModals'
import { ENV_LABEL, ZONE_ORDER, recZone } from './labels'

type Res = NonNullable<Environment['resources']>[number]

const RES_LABEL: Record<string, string> = { kubernetes: 'Kubernetes', virtualMachine: 'Máquina virtual', generic: 'Genérico' }

export function ResourcesTab({ org, project, env, openAdd }: { org: string; project: string; env: Environment; openAdd?: ResourceKind | null }) {
  const invalidate = useInvalidateEnvs(org, project)
  const [adding, setAdding] = useState<ResourceKind | null>(openAdd ?? null)
  const [removing, setRemoving] = useState<Res | null>(null)
  const resources = env.resources ?? []
  const remove = useMutation({
    mutationFn: (r: Res) =>
      ado({
        org,
        path: `${seg(project)}/_apis/distributedtask/environments/${env.id}/providers/${r.type === 'kubernetes' ? 'kubernetes' : 'virtualmachines'}/${r.id}`,
        method: 'DELETE',
        apiVersion: '7.1-preview.1'
      }),
    onSuccess: () => {
      setRemoving(null)
      invalidate()
    }
  })
  const cols: Column<Res>[] = [
    { key: 'name', header: 'Nome', render: (r) => <span className="truncate font-medium">{r.name}</span> },
    { key: 'type', header: 'Tipo', width: 180, render: (r) => <Badge>{RES_LABEL[r.type] ?? r.type}</Badge> },
    { key: 'tags', header: 'Tags', width: 220, render: (r) => <span className="truncate text-[12px] text-muted">{(r.tags ?? []).join(', ') || '—'}</span> },
    {
      key: 'act',
      header: '',
      width: 44,
      render: (r) => (
        <IconButton title="Remover recurso" onClick={() => setRemoving(r)}>
          <AdoIcon name="Delete" size={14} />
        </IconButton>
      )
    }
  ]
  return (
    <>
      {resources.length === 0 ? (
        <Empty title="Nenhum recurso neste environment" icon={<AdoIcon name="Server" size={24} />}>
          Adicione um recurso Kubernetes ou máquinas virtuais para implantar neste environment.
          <div className="mt-3">
            <Button variant="primary" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={() => setAdding('kubernetes')}>
              Adicionar recurso
            </Button>
          </div>
        </Empty>
      ) : (
        <>
          <Toolbar variant="command">
            <Button variant="primary" icon={<AdoIcon name="CalculatorAddition" size={14} />} onClick={() => setAdding('kubernetes')}>
              Adicionar recurso
            </Button>
            <span className="ml-auto text-sm whitespace-nowrap text-muted">{resources.length} recurso(s)</span>
          </Toolbar>
          <Table persistKey="pipelines.environments.resources" rows={resources} columns={cols} rowKey={(r) => r.id} />
        </>
      )}
      {adding && <AddResourceModal org={org} project={project} env={env} initialKind={adding} onClose={() => setAdding(null)} />}
      <ConfirmModal
        open={!!removing}
        title="Remover recurso"
        message={`Remover "${removing?.name ?? ''}" deste environment?`}
        confirmLabel="Remover"
        danger
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() => removing && remove.mutate(removing)}
        onClose={() => setRemoving(null)}
      />
    </>
  )
}

export function DeploymentsTab({ org, project, envId }: { org: string; project: string; envId: number }) {
  const records = useEnvRecords(org, project, envId, 100)
  const [search, setSearch] = useState('')
  const [zone, setZone] = useState<Zone | ''>('')
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (records.data ?? []).filter((r) => {
      if (zone && recZone(r) !== zone) return false
      if (!q) return true
      return [r.definition?.name, r.stageName, r.jobName, r.owner?.displayName].some((v) => (v ?? '').toLowerCase().includes(q))
    })
  }, [records.data, search, zone])

  return (
    <>
      {records.data && records.data.length > 0 && (
        <Toolbar>
          <ToolbarSearch placeholder="Filtrar por pipeline, stage ou responsável" aria-label="Filtrar deployments" value={search} onChange={(e) => setSearch(e.target.value)} />
          <ToolbarGroup end>
            <Select aria-label="Status" value={zone} onChange={(e) => setZone(e.target.value as Zone | '')}>
              <option value="">Todos os status</option>
              {ZONE_ORDER.map((z) => (
                <option key={z} value={z}>
                  {ENV_LABEL[z]}
                </option>
              ))}
            </Select>
          </ToolbarGroup>
        </Toolbar>
      )}
      {records.isLoading && <Loading label="Carregando implantações…" />}
      {records.isError && <ErrorBox error={records.error} onRetry={() => records.refetch()} />}
      {records.data && records.data.length === 0 && <Empty title="Nenhuma implantação registrada" />}
      {records.data && records.data.length > 0 && (shown.length === 0 ? <Empty title="Nenhuma implantação corresponde ao filtro" /> : <DeployTable records={shown} />)}
    </>
  )
}

export function DeployTable({ records }: { records: EnvDeploymentRecord[] }) {
  const cols: Column<EnvDeploymentRecord>[] = [
    { key: 'pipeline', header: 'Pipeline', render: (r) => <span className="truncate">{r.definition?.name ?? '—'}</span> },
    {
      key: 'stage',
      header: 'Stage / job',
      render: (r) => <span className="truncate text-muted">{[r.stageName, r.jobName].filter(Boolean).join(' · ') || '—'}</span>
    },
    { key: 'status', header: 'Status', width: 140, render: (r) => <StateLabel zone={recZone(r)} icon={<StatusIcon zone={recZone(r)} />}>{ENV_LABEL[recZone(r)]}</StateLabel> },
    {
      key: 'dur',
      header: 'Duração',
      width: 90,
      align: 'right',
      render: (r) => <span className="narrow font-medium">{formatMs(runDurationMs({ startTime: r.startTime ?? undefined, finishTime: r.finishTime ?? undefined }))}</span>
    },
    {
      key: 'when',
      header: 'Quando',
      width: 130,
      render: (r) => <span className="text-[12px] whitespace-nowrap text-muted">{formatDate(r.finishTime ?? r.startTime, 'dd/MM HH:mm')}</span>
    },
    {
      key: 'owner',
      header: 'Responsável',
      width: 170,
      render: (r) => (r.owner?.displayName ? <Person identity={{ id: '', displayName: r.owner.displayName }} size={18} /> : <span className="text-muted">—</span>)
    }
  ]
  return <Table persistKey="pipelines.environments.deployments" rows={records} columns={cols} rowKey={(r) => r.id} />
}
