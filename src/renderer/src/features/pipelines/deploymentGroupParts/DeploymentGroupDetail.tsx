import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AdoIcon } from '@/components/AdoIcon'
import {
  Badge,
  Button,
  Empty,
  ErrorBox,
  ExternalButton,
  Field,
  Input,
  Loading,
  PageHeader,
  Section,
  Select,
  StateLabel,
  Table,
  Tabs,
  Textarea,
  TimeAgo,
  Toolbar,
  ToolbarGroup,
  ToolbarSearch,
  formatDate,
  type Column
} from '@/components/ui'
import { ado, seg } from '@/lib/api'
import { useScope } from '@/lib/context'
import { ConfirmModal, InlineNote, errorText } from '../common'
import { pipelinesBase } from '../lib'
import {
  deploymentGroupsWebUrl,
  jobResultLabel,
  jobResultZone,
  useDeploymentGroup,
  useDeploymentTargets
} from './queries'
import { TargetDetailPanel } from './TargetDetailPanel'
import type { DeploymentGroup, DeploymentMachine } from './types'

type DgTab = 'details' | 'targets'
type TargetOs = 'windows' | 'linux'

function buildRegistrationScript(org: string, project: string, groupName: string, os: TargetOs, usePat: boolean): string {
  const url = `https://dev.azure.com/${org}/`
  const patArgs = usePat ? ' --auth PAT --token <SEU_PAT>' : ''
  if (os === 'windows') {
    return [
      '$ErrorActionPreference = "Stop"',
      'if (-not ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { throw "Execute no PowerShell como Administrador" }',
      '$agentDir = "$env:SystemDrive\\azagent"',
      'New-Item -ItemType Directory -Force -Path $agentDir | Out-Null',
      'Set-Location $agentDir',
      '$zip = "$env:TEMP\\vsts-agent-win-x64.zip"',
      'Invoke-WebRequest -Uri "https://vstsagentpackage.azureedge.net/agent/3.248.0/vsts-agent-win-x64-3.248.0.zip" -OutFile $zip',
      'Expand-Archive -Path $zip -DestinationPath $agentDir -Force',
      `.\\config.cmd --deploymentgroup --deploymentgroupname "${groupName}" --agent $env:COMPUTERNAME --runasservice --work "_work" --url "${url}" --projectname "${project}"${patArgs}`,
      'Remove-Item $zip -Force'
    ].join('\n')
  }
  return [
    'mkdir -p ~/azagent && cd ~/azagent',
    'curl -fkSL -o vstsagent.tar.gz https://vstsagentpackage.azureedge.net/agent/3.248.0/vsts-agent-linux-x64-3.248.0.tar.gz',
    'tar -zxvf vstsagent.tar.gz',
    `./config.sh --deploymentgroup --deploymentgroupname "${groupName}" --agent "$(hostname)" --runasservice --work "_work" --url "${url}" --projectname "${project}"${patArgs}`
  ].join('\n')
}

export function DeploymentGroupDetail() {
  const { groupId } = useParams()
  const id = Number(groupId)
  const { org, project } = useScope()
  const base = pipelinesBase(org, project)
  const navigate = useNavigate()
  const qc = useQueryClient()

  const groupQuery = useDeploymentGroup(org, project, id)
  const targetsQuery = useDeploymentTargets(org, project, id)

  const [tab, setTab] = useState<DgTab>('details')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [note, setNote] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const [targetOs, setTargetOs] = useState<TargetOs>('windows')
  const [usePat, setUsePat] = useState(true)
  const [copied, setCopied] = useState(false)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'online' | 'offline'>('all')
  const [tagFilter, setTagFilter] = useState('')
  const [selectedTarget, setSelectedTarget] = useState<DeploymentMachine | null>(null)

  useEffect(() => {
    if (!groupQuery.data) return
    setName(groupQuery.data.name ?? '')
    setDescription(groupQuery.data.description ?? '')
  }, [groupQuery.data])

  const dirty = groupQuery.data
    ? name !== (groupQuery.data.name ?? '') || description !== (groupQuery.data.description ?? '')
    : false

  const saveMut = useMutation({
    mutationFn: () =>
      ado<DeploymentGroup>({
        org,
        path: `${seg(project)}/_apis/distributedtask/deploymentgroups/${id}`,
        method: 'PATCH',
        body: { name: name.trim(), description }
      }),
    onSuccess: () => {
      setNote({ kind: 'ok', text: 'Deployment group atualizado.' })
      qc.invalidateQueries({ queryKey: [org, project, 'pipelines', 'deploymentgroup', id] })
      qc.invalidateQueries({ queryKey: [org, project, 'pipelines', 'deploymentgroups'] })
    },
    onError: (e) => setNote({ kind: 'err', text: errorText(e) })
  })

  const deleteMut = useMutation({
    mutationFn: () =>
      ado({
        org,
        path: `${seg(project)}/_apis/distributedtask/deploymentgroups/${id}`,
        method: 'DELETE'
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [org, project, 'pipelines', 'deploymentgroups'] })
      navigate(`${base}/deploymentgroups`, { replace: true })
    }
  })

  const targets = targetsQuery.data ?? groupQuery.data?.machines ?? []

  const allTags = useMemo(() => {
    const s = new Set<string>()
    for (const t of targets) {
      for (const tag of t.tags ?? []) s.add(tag)
    }
    return [...s].sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }))
  }, [targets])

  const filteredTargets = useMemo(() => {
    const q = search.trim().toLowerCase()
    return targets.filter((t) => {
      if (statusFilter === 'online' && t.agent?.status !== 'online') return false
      if (statusFilter === 'offline' && t.agent?.status === 'online') return false
      if (tagFilter && !(t.tags ?? []).includes(tagFilter)) return false
      if (q && !(t.agent?.name ?? '').toLowerCase().includes(q)) return false
      return true
    })
  }, [targets, search, statusFilter, tagFilter])

  if (groupQuery.isLoading) return <Loading label="Carregando deployment group…" />
  if (groupQuery.isError) return <ErrorBox error={groupQuery.error} onRetry={() => groupQuery.refetch()} />
  if (!groupQuery.data) return <Empty title="Deployment group não encontrado" />

  const dg = groupQuery.data
  const script = buildRegistrationScript(org, project, dg.name, targetOs, usePat)

  const copyScript = async () => {
    await navigator.clipboard.writeText(script)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  const targetCols: Column<DeploymentMachine>[] = [
    {
      key: 'name',
      header: 'Nome',
      width: '28%',
      flex: true,
      sortValue: (r) => r.agent?.name ?? '',
      render: (r) => (
        <div className="min-w-0">
          <div className="truncate font-medium">{r.agent?.name ?? `Target #${r.id}`}</div>
          {r.agent?.osDescription && <div className="truncate text-[12px] text-muted">{r.agent.osDescription}</div>}
        </div>
      )
    },
    {
      key: 'status',
      header: 'Estado',
      width: 120,
      sortValue: (r) => (r.agent?.status === 'online' ? 0 : 1),
      render: (r) => {
        const online = r.agent?.status === 'online'
        return <StateLabel zone={online ? 'done' : 'idle'}>{online ? 'Online' : 'Offline'}</StateLabel>
      }
    },
    {
      key: 'tags',
      header: 'Tags',
      render: (r) =>
        (r.tags?.length ?? 0) === 0 ? (
          <span className="text-muted">—</span>
        ) : (
          <div className="flex flex-wrap gap-1">
            {r.tags!.map((tag) => (
              <Badge key={tag}>{tag}</Badge>
            ))}
          </div>
        )
    },
    {
      key: 'lastDeploy',
      header: 'Última implantação',
      width: 240,
      render: (r) => {
        const job = r.lastJob
        if (!job) return <span className="text-muted">—</span>
        const when = job.finishTime ?? job.receiveTime ?? job.queueTime
        return (
          <div className="flex items-center gap-2">
            <StateLabel zone={jobResultZone(job)}>{jobResultLabel(job)}</StateLabel>
            {when && (
              <span className="text-[12px] text-muted" title={formatDate(when)}>
                <TimeAgo date={when} />
              </span>
            )}
          </div>
        )
      }
    }
  ]

  return (
    <>
      <PageHeader
        variant="entity"
        title={dg.name}
        subtitle={`${targets.length} target(s)`}
        breadcrumb={
          <>
            <Link className="hover:text-fg" to={base}>
              Pipelines
            </Link>
            <span>/</span>
            <Link className="hover:text-fg" to={`${base}/deploymentgroups`}>
              Deployment groups
            </Link>
          </>
        }
        actions={
          <>
            <ExternalButton url={deploymentGroupsWebUrl(org, project, dg.id)} label="Compartilhar" />
            <ExternalButton url={deploymentGroupsWebUrl(org, project, dg.id)} label="Segurança" />
            <Button variant="danger" size="sm" icon={<AdoIcon name="Delete" size={14} />} onClick={() => setConfirmDelete(true)}>
              Excluir
            </Button>
          </>
        }
      >
        <Tabs
          tabs={[
            { key: 'details', label: 'Detalhes' },
            { key: 'targets', label: 'Targets', count: targets.length }
          ]}
          value={tab}
          onChange={setTab}
        />
      </PageHeader>

      {tab === 'details' && (
        <div className="grid gap-4 p-6 xl:grid-cols-[380px_1fr]">
          <Section
            title="Propriedades"
            actions={
              <Button
                variant="primary"
                size="sm"
                icon={<AdoIcon name="Save" size={14} />}
                disabled={!dirty || !name.trim()}
                loading={saveMut.isPending}
                onClick={() => saveMut.mutate()}
              >
                Salvar
              </Button>
            }
          >
            <div className="flex flex-col gap-3 p-3">
              {note && <InlineNote kind={note.kind}>{note.text}</InlineNote>}
              <Field label="Nome">
                <Input value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
              <Field label="Descrição">
                <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Descrição do deployment group" />
              </Field>
              {dg.pool && (
                <div className="border-t border-border pt-2 text-[12px] text-muted">
                  Pool vinculado: <span className="font-medium text-fg">{dg.pool.name}</span>
                </div>
              )}
            </div>
          </Section>

          <Section
            title="Registrar um target"
            actions={
              <Button size="sm" icon={copied ? <AdoIcon name="Completed" size={14} /> : <AdoIcon name="Copy" size={14} />} onClick={copyScript}>
                {copied ? 'Copiado' : 'Copiar script'}
              </Button>
            }
          >
            <div className="flex flex-col gap-3 p-4">
              <div className="flex flex-wrap items-center gap-4">
                <Field label="Tipo de alvo">
                  <Select value={targetOs} onChange={(e) => setTargetOs(e.target.value as TargetOs)}>
                    <option value="windows">Windows</option>
                    <option value="linux">Linux</option>
                  </Select>
                </Field>
                <label className="mt-4 inline-flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={usePat} onChange={(e) => setUsePat(e.target.checked)} />
                  Usar um personal access token no script para autenticação
                </label>
              </div>
              <pre className="overflow-auto rounded-md bg-surface-2 p-3 font-mono text-[12px] leading-5 whitespace-pre-wrap">
                {script}
              </pre>
            </div>
          </Section>
        </div>
      )}

      {tab === 'targets' && (
        <>
          {targets.length > 0 && (
            <Toolbar>
              <ToolbarSearch placeholder="Buscar target por nome" aria-label="Buscar target por nome" value={search} onChange={(e) => setSearch(e.target.value)} />
              <ToolbarGroup end>
                <Select aria-label="Filtrar por estado" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as 'all' | 'online' | 'offline')}>
                  <option value="all">Todos os estados</option>
                  <option value="online">Online</option>
                  <option value="offline">Offline</option>
                </Select>
                <Select className="max-w-48" aria-label="Filtrar por tag" value={tagFilter} onChange={(e) => setTagFilter(e.target.value)}>
                  <option value="">Todas as tags</option>
                  {allTags.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </Select>
                <span className="text-[12px] whitespace-nowrap text-muted">{filteredTargets.length} target(s)</span>
              </ToolbarGroup>
            </Toolbar>
          )}

          {targetsQuery.isLoading && targets.length === 0 ? (
            <Loading label="Carregando targets…" />
          ) : targetsQuery.isError && targets.length === 0 ? (
            <ErrorBox error={targetsQuery.error} onRetry={() => targetsQuery.refetch()} />
          ) : targets.length === 0 ? (
            <Empty title="Nenhum target registrado neste grupo" />
          ) : filteredTargets.length === 0 ? (
            <Empty title="Nenhum target corresponde aos filtros" />
          ) : (
            <Table
              persistKey="pipelines.deploymentgroups.targets"
              rows={filteredTargets}
              columns={targetCols}
              rowKey={(r) => r.id}
              onRowClick={(r) => setSelectedTarget(r)}
            />
          )}
        </>
      )}

      <TargetDetailPanel
        org={org}
        project={project}
        groupId={id}
        poolId={dg.pool?.id}
        target={selectedTarget}
        onClose={() => setSelectedTarget(null)}
      />

      <ConfirmModal
        open={confirmDelete}
        title="Excluir deployment group"
        message={
          <>
            Tem certeza que deseja excluir o deployment group <strong>{dg.name}</strong>?
          </>
        }
        confirmLabel="Excluir"
        danger
        pending={deleteMut.isPending}
        error={deleteMut.error}
        onConfirm={() => deleteMut.mutate()}
        onClose={() => setConfirmDelete(false)}
      />
    </>
  )
}
