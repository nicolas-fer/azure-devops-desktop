// Abas Variáveis, Histórico, Deployments, Commits e Work items da release.
import { useMemo } from 'react'
import { AdoIcon } from '@/components/AdoIcon'
import { Button, Empty, ErrorBox, Loading, Person, Section, StateLabel, StatusIcon, Table, TimeAgo, formatDate, formatDuration, type Column } from '@/components/ui'
import { openExternal } from '@/lib/api'
import { workItemZone } from '@/lib/zones'
import { useBuildChanges, useBuildWorkItems, type BuildChangeRow, type WorkItemRow } from './hooks'
import { APPROVAL_LABEL, MASK, artifactInfo, portalRelease, portalWorkItem, stageLabel, stageZone, type RDeployStep, type RRelease } from './model'

// ---------------------------------------------------------------- Variáveis

type VarRow = { key: string; scope: string; name: string; value: string }

export function DetailVariables({ rel }: { rel: RRelease }) {
  const rows = useMemo<VarRow[]>(() => {
    const out: VarRow[] = []
    const add = (scope: string, vars?: Record<string, { value?: string | null; isSecret?: boolean }>) =>
      Object.entries(vars ?? {}).forEach(([name, v]) => out.push({ key: `${scope}:${name}`, scope, name, value: v.isSecret ? MASK : (v.value ?? '') }))
    add('Release', rel.variables)
    ;(rel.variableGroups ?? []).forEach((g) => add(`Grupo: ${g.name}`, g.variables))
    ;(rel.environments ?? []).forEach((e) => add(`Stage: ${e.name}`, e.variables))
    return out
  }, [rel])
  const cols: Column<VarRow>[] = [
    { key: 'name', header: 'Nome', width: '30%', render: (r) => <span className="truncate font-semibold">{r.name}</span> },
    { key: 'value', header: 'Valor', render: (r) => <span className="truncate font-mono text-[12px]">{r.value}</span> },
    { key: 'scope', header: 'Escopo', width: '28%', render: (r) => <span className="truncate text-muted">{r.scope}</span> }
  ]
  if (!rows.length) return <Empty title="Esta release não tem variáveis" />
  return <Table persistKey="pipelines.releases.vars" rows={rows} rowKey={(r) => r.key} columns={cols} />
}

// ---------------------------------------------------------------- Histórico

type Ev = { key: string; when?: string; text: string; who?: string }

export function DetailHistory({ rel }: { rel: RRelease }) {
  const events = useMemo<Ev[]>(() => {
    const out: Ev[] = [{ key: 'created', when: rel.createdOn, text: `Release criada${rel.description ? ` — ${rel.description}` : ''}`, who: rel.createdBy?.displayName }]
    if (rel.status === 'abandoned') out.push({ key: 'abandoned', when: rel.modifiedOn, text: 'Release abandonada', who: rel.modifiedBy?.displayName })
    for (const e of rel.environments ?? []) {
      for (const s of e.deploySteps ?? []) {
        out.push({ key: `step:${s.id}`, when: s.queuedOn, text: `${e.name}: implantação (tentativa ${s.attempt}) — ${stageLabel(s.status)}`, who: (s.requestedFor ?? s.requestedBy)?.displayName })
      }
      for (const [kind, list] of [['pré', e.preDeployApprovals], ['pós', e.postDeployApprovals]] as const) {
        for (const a of list ?? []) {
          if (a.status === 'pending') continue
          out.push({ key: `ap:${a.id}`, when: a.modifiedOn ?? a.createdOn, text: `${e.name}: aprovação ${kind}-implantação ${(APPROVAL_LABEL[a.status] ?? a.status).toLowerCase()}${a.comments ? ` — “${a.comments}”` : ''}`, who: a.isAutomated ? 'Automática' : (a.approvedBy ?? a.approver)?.displayName })
        }
      }
    }
    return out.sort((a, b) => new Date(b.when ?? 0).getTime() - new Date(a.when ?? 0).getTime())
  }, [rel])
  const cols: Column<Ev>[] = [
    { key: 'when', header: 'Quando', width: 170, render: (r) => <span className="text-[12px] whitespace-nowrap text-muted">{formatDate(r.when)}</span> },
    { key: 'who', header: 'Por', width: 220, render: (r) => <span className="truncate">{r.who ?? '—'}</span> },
    { key: 'text', header: 'Evento', render: (r) => <span className="truncate" title={r.text}>{r.text}</span> }
  ]
  return <Table persistKey="pipelines.releases.history" rows={events} rowKey={(r) => r.key} columns={cols} />
}

// ---------------------------------------------------------------- Deployments

type DepRow = { key: string; env: string; envId: number; step: RDeployStep }

export function DetailDeployments({ rel, onOpenLogs }: { rel: RRelease; onOpenLogs: (envId: number) => void }) {
  const rows = useMemo<DepRow[]>(
    () =>
      (rel.environments ?? [])
        .flatMap((e) => (e.deploySteps ?? []).map((s) => ({ key: `${e.id}:${s.id}`, env: e.name, envId: e.id, step: s })))
        .sort((a, b) => new Date(b.step.queuedOn ?? 0).getTime() - new Date(a.step.queuedOn ?? 0).getTime()),
    [rel]
  )
  const cols: Column<DepRow>[] = [
    { key: 'env', header: 'Stage', width: '22%', render: (r) => <span className="truncate font-semibold">{r.env}</span> },
    { key: 'attempt', header: 'Tentativa', width: 90, render: (r) => <span className="narrow">{r.step.attempt}</span> },
    { key: 'status', header: 'Estado', width: 160, render: (r) => <StateLabel zone={stageZone(r.step.status)} icon={<StatusIcon zone={stageZone(r.step.status)} />}>{stageLabel(r.step.status)}</StateLabel> },
    { key: 'by', header: 'Solicitada por', width: 220, render: (r) => <Person identity={r.step.requestedFor ?? r.step.requestedBy ?? null} size={18} /> },
    { key: 'when', header: 'Na fila', width: 130, render: (r) => <span className="text-[12px] whitespace-nowrap text-muted"><TimeAgo date={r.step.queuedOn} /></span> },
    { key: 'dur', header: 'Duração', width: 100, render: (r) => <span className="narrow text-[12px] text-muted">{formatDuration(r.step.queuedOn, r.step.status === 'inProgress' ? null : r.step.lastModifiedOn)}</span> },
    { key: 'reason', header: 'Motivo', render: (r) => <span className="truncate text-muted">{r.step.reason ?? ''}</span> }
  ]
  if (!rows.length) return <Empty title="Nenhuma implantação nesta release" />
  return <Table persistKey="pipelines.releases.detaildeps" rows={rows} rowKey={(r) => r.key} zone={(r) => stageZone(r.step.status)} onRowClick={(r) => onOpenLogs(r.envId)} columns={cols} />
}

// ---------------------------------------------------------------- Commits e Work items (via builds dos artefatos)

function buildArtifacts(rel: RRelease) {
  return (rel.artifacts ?? []).filter((a) => a.type === 'Build').map((a) => ({ a, i: artifactInfo(a) })).filter((x) => /^\d+$/.test(x.i.versionId))
}

function NoBuild({ org, project, rel }: { org: string; project: string; rel: RRelease }) {
  return (
    <Empty title="Esta release não tem artefato de build">
      A API pública só expõe commits e work items por artefatos do tipo Build.
      <div className="mt-3">
        <Button size="sm" icon={<AdoIcon name="NavigateExternalInline" size={14} />} onClick={() => openExternal(portalRelease(org, project, rel.id))}>Abrir no portal</Button>
      </div>
    </Empty>
  )
}

function ChangesOf({ org, project, alias, buildId }: { org: string; project: string; alias: string; buildId: number }) {
  const q = useBuildChanges(org, project, buildId)
  const cols: Column<BuildChangeRow>[] = [
    { key: 'id', header: 'Commit', width: 100, render: (c) => <span className="font-mono text-[12px]">{c.id.slice(0, 7)}</span> },
    { key: 'msg', header: 'Mensagem', render: (c) => <span className="truncate" title={c.message}>{(c.message ?? '').split('\n')[0]}</span> },
    { key: 'by', header: 'Autor', width: 220, render: (c) => <span className="truncate">{c.author?.displayName ?? '—'}</span> },
    { key: 'when', header: 'Quando', width: 140, render: (c) => <span className="text-[12px] text-muted"><TimeAgo date={c.timestamp} /></span> }
  ]
  return (
    <Section title={`Commits · ${alias} (build ${buildId})`} className="mb-4">
      {q.isLoading && <Loading label="Carregando commits…" />}
      {q.isError && <ErrorBox error={q.error} onRetry={() => q.refetch()} />}
      {q.data && q.data.length === 0 && <div className="px-3 py-3 text-[12px] text-muted">Nenhum commit neste build.</div>}
      {q.data && q.data.length > 0 && <Table persistKey="pipelines.releases.commits" rows={q.data} rowKey={(c) => c.id} columns={cols} />}
    </Section>
  )
}

export function DetailCommits({ org, project, rel }: { org: string; project: string; rel: RRelease }) {
  const arts = buildArtifacts(rel)
  if (!arts.length) return <NoBuild org={org} project={project} rel={rel} />
  return (
    <div className="p-6">
      {arts.map(({ a, i }) => <ChangesOf key={a.alias} org={org} project={project} alias={a.alias} buildId={Number(i.versionId)} />)}
    </div>
  )
}

function WorkItemsOf({ org, project, alias, buildId }: { org: string; project: string; alias: string; buildId: number }) {
  const q = useBuildWorkItems(org, project, buildId)
  const cols: Column<WorkItemRow>[] = [
    { key: 'id', header: 'ID', width: 90, render: (w) => <span className="narrow font-semibold">#{w.id}</span> },
    { key: 'type', header: 'Tipo', width: 140, render: (w) => <span className="truncate">{String(w.fields['System.WorkItemType'] ?? '')}</span> },
    { key: 'title', header: 'Título', render: (w) => <span className="truncate">{String(w.fields['System.Title'] ?? '')}</span> },
    { key: 'state', header: 'Estado', width: 150, render: (w) => <StateLabel zone={workItemZone(undefined, String(w.fields['System.State'] ?? ''))}>{String(w.fields['System.State'] ?? '')}</StateLabel> }
  ]
  return (
    <Section title={`Work items · ${alias} (build ${buildId})`} className="mb-4">
      {q.isLoading && <Loading label="Carregando work items…" />}
      {q.isError && <ErrorBox error={q.error} onRetry={() => q.refetch()} />}
      {q.data && q.data.length === 0 && <div className="px-3 py-3 text-[12px] text-muted">Nenhum work item associado a este build.</div>}
      {q.data && q.data.length > 0 && (
        <Table persistKey="pipelines.releases.workitems" rows={q.data} rowKey={(w) => w.id} columns={cols} onRowClick={(w) => openExternal(portalWorkItem(org, project, w.id))} />
      )}
    </Section>
  )
}

export function DetailWorkItems({ org, project, rel }: { org: string; project: string; rel: RRelease }) {
  const arts = buildArtifacts(rel)
  if (!arts.length) return <NoBuild org={org} project={project} rel={rel} />
  return (
    <div className="p-6">
      {arts.map(({ a, i }) => <WorkItemsOf key={a.alias} org={org} project={project} alias={a.alias} buildId={Number(i.versionId)} />)}
    </div>
  )
}

