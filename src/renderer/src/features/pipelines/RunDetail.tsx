// Detalhe de uma execução de pipeline: cabeçalho, abas Resumo, Testes, Cobertura de código e Environments, e a visão de logs por job.
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ScrollText } from 'lucide-react'
import { Badge, Button, Empty, ErrorBox, Loading, PageHeader, Tabs } from '@/components/ui'
import { ado, openExternal, saveBase64, seg } from '@/lib/api'
import { useScope } from '@/lib/context'
import { ConfirmModal, InlineNote } from './common'
import { errorText } from './errors'
import { buildWebUrl, commitMessage, folderLabel, isRunning, pipelinesBase } from './lib'
import { RunPipelineModal } from './RunPipelineModal'
import { useBuild, useDefinition, usePipelineApprovals, useTimeline } from './queries'
import { CoverageTab } from './runParts/CoverageTab'
import { RetentionsModal, YamlModal } from './runParts/Dialogs'
import { EnvironmentsTab } from './runParts/EnvironmentsTab'
import { LogsView, type LogsTarget } from './runParts/LogsView'
import { MoreMenu } from './runParts/MoreMenu'
import { RelatedPanel, type PanelKind } from './runParts/Related'
import { SummaryTab } from './runParts/SummaryTab'
import { TestsTab } from './runParts/TestsTab'
import { approvalBelongsTo, useTree, type MainTab, type Notice } from './runParts/util'
import { AdoIcon } from '@/components/AdoIcon'

export function RunDetail() {
  const { buildId } = useParams()
  const id = Number(buildId)
  const { org, project } = useScope()
  const base = pipelinesBase(org, project)
  const navigate = useNavigate()
  const qc = useQueryClient()

  const build = useBuild(org, project, id)
  const b = build.data
  const running = isRunning(b)
  const def = useDefinition(org, project, b?.definition?.id)
  const timeline = useTimeline(org, project, id, running)
  const approvals = usePipelineApprovals(org, project)
  const myApprovals = (approvals.data ?? []).filter((a) => approvalBelongsTo(a, id))

  const records = timeline.data?.records ?? []
  const tree = useTree(records)
  const failedStages = tree.stages.filter((s) => s.result === 'failed' && s.identifier)

  const [tab, setTab] = useState<MainTab>('summary')
  const [logs, setLogs] = useState<LogsTarget | null>(null)
  const [panel, setPanel] = useState<PanelKind | null>(null)
  const [confirm, setConfirm] = useState<null | 'cancel' | 'rerun' | 'delete'>(null)
  const [note, setNote] = useState<Notice | null>(null)
  const [runNew, setRunNew] = useState(false)
  const [retentions, setRetentions] = useState(false)
  const [yaml, setYaml] = useState(false)

  // Ao trocar de execução (ex.: após Executar novamente), volta ao Resumo.
  useEffect(() => {
    setTab('summary')
    setLogs(null)
    setPanel(null)
    setNote(null)
  }, [id])

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: [org, project, 'pipelines', 'build', id] })
    qc.invalidateQueries({ queryKey: [org, project, 'pipelines', 'timeline', id] })
    qc.invalidateQueries({ queryKey: [org, project, 'pipelines', 'approvals'] })
  }

  const cancel = useMutation({
    mutationFn: () => ado({ org, path: `${seg(project)}/_apis/build/builds/${id}`, method: 'PATCH', body: { status: 'cancelling' } }),
    onSuccess: () => {
      setConfirm(null)
      setNote({ kind: 'ok', text: 'Cancelamento solicitado.' })
      invalidate()
    }
  })

  const retryFailed = useMutation({
    mutationFn: async () => {
      for (const s of failedStages) {
        await ado({
          org,
          path: `${seg(project)}/_apis/build/builds/${id}/stages/${encodeURIComponent(s.identifier!)}`,
          method: 'PATCH',
          body: { state: 'retry' },
          apiVersion: '7.1-preview.1'
        })
      }
      return failedStages.length
    },
    onSuccess: (n) => {
      setNote({ kind: 'ok', text: `${n} stage(s) reexecutado(s).` })
      invalidate()
    }
  })

  const rerun = useMutation({
    mutationFn: async () => {
      const r = await ado<{ id: number }>({
        org,
        path: `${seg(project)}/_apis/build/builds`,
        method: 'POST',
        body: { definition: { id: b!.definition!.id }, sourceBranch: b!.sourceBranch, sourceVersion: b!.sourceVersion, parameters: b!.parameters }
      })
      return r.id
    },
    onSuccess: (newId) => {
      setConfirm(null)
      qc.invalidateQueries({ queryKey: [org, project, 'pipelines'] })
      navigate(`${base}/run/${newId}`)
    }
  })

  const retain = useMutation({
    mutationFn: () => ado({ org, path: `${seg(project)}/_apis/build/builds/${id}`, method: 'PATCH', body: { keepForever: !b?.keepForever } }),
    onSuccess: () => {
      setNote({ kind: 'ok', text: b?.keepForever ? 'Retenção removida.' : 'Execução retida.' })
      invalidate()
    }
  })

  const remove = useMutation({
    mutationFn: () => ado({ org, path: `${seg(project)}/_apis/build/builds/${id}`, method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [org, project, 'pipelines'] })
      navigate(b?.definition ? `${base}/list/${b.definition.id}` : `${base}/list`)
    }
  })

  const zipLogs = useMutation({
    mutationFn: () =>
      ado<string>({
        org,
        path: `${seg(project)}/_apis/build/builds/${id}/logs`,
        responseType: 'base64',
        headers: { Accept: 'application/zip' }
      }),
    onSuccess: (data) => saveBase64(data, `build-${b?.buildNumber ?? id}-logs.zip`, 'application/zip'),
    onError: (e) => setNote({ kind: 'err', text: `Falha ao baixar logs: ${errorText(e)}` })
  })

  if (build.isLoading) return <Loading label="Carregando execução…" />
  if (build.isError) return <ErrorBox error={build.error} onRetry={() => build.refetch()} />
  if (!b) return <Empty title="Execução não encontrada" />

  const finished = !running
  const msg = commitMessage(b)
  const issueCount = records.reduce((n, r) => n + (r.type === 'Task' || r.type === 'Job' ? (r.issues?.length ?? 0) : 0), 0)
  const defId = b.definition?.id

  return (
    <>
      <PageHeader
        title={
          <span className="flex min-w-0 items-baseline gap-2">
            <span className="narrow text-muted font-normal">#{b.buildNumber}</span>
            {msg && (
              <>
                <span className="text-muted">•</span>
                <span className="min-w-0 truncate" title={msg}>
                  {msg}
                </span>
              </>
            )}
          </span>
        }
        subtitle={
          <span className="flex items-center gap-2">
            {b.definition?.name}
            {b.keepForever && (
              <Badge>
                <AdoIcon name="Lock" size={12} className="mr-1 inline" />
                Retida
              </Badge>
            )}
          </span>
        }
        breadcrumb={
          <>
            <Link className="hover:text-fg" to={base}>
              Pipelines
            </Link>
            {folderLabel(def.data?.path) && (
              <>
                <span>/</span>
                <span>{folderLabel(def.data?.path)}</span>
              </>
            )}
            {b.definition && (
              <>
                <span>/</span>
                <Link className="hover:text-fg" to={`${base}/list/${b.definition.id}`}>
                  {b.definition.name}
                </Link>
              </>
            )}
          </>
        }
        actions={
          <>
            {running ? (
              <Button variant="danger" icon={<AdoIcon name="Blocked" size={14} />} onClick={() => setConfirm('cancel')}>
                Cancelar
              </Button>
            ) : (
              <Button
                disabled={failedStages.length === 0}
                loading={retryFailed.isPending}
                icon={<AdoIcon name="Refresh" size={14} />}
                title={failedStages.length === 0 ? 'Nenhum job falhou' : undefined}
                onClick={() => retryFailed.mutate()}
              >
                Reexecutar jobs com falha
              </Button>
            )}
            <Button variant="primary" icon={<AdoIcon name="Play" size={14} />} disabled={!defId} onClick={() => setRunNew(true)}>
              Executar novo
            </Button>
            <MoreMenu
              items={[
                {
                  key: 'retain',
                  label: b.keepForever ? 'Liberar retenção' : 'Reter',
                  icon: b.keepForever ? <AdoIcon name="Unlock" size={14} /> : <AdoIcon name="Lock" size={14} />,
                  onSelect: () => retain.mutate()
                },
                { key: 'leases', label: 'Ver retenções', icon: <ScrollText className="size-3.5" />, onSelect: () => setRetentions(true) },
                { key: 'logs', label: 'Baixar logs', icon: <AdoIcon name="Download" size={14} />, onSelect: () => zipLogs.mutate() },
                { key: 'edit', label: 'Editar pipeline', icon: <AdoIcon name="Edit" size={14} />, disabled: !defId, onSelect: () => navigate(`${base}/edit/${defId}`) },
                { key: 'yaml', label: 'Ver o YAML completo da execução', icon: <AdoIcon name="FileCode" size={14} />, disabled: !defId, onSelect: () => setYaml(true) },
                { key: 'again', label: 'Executar novamente com os mesmos parâmetros', icon: <AdoIcon name="Refresh" size={14} />, disabled: !defId || running, onSelect: () => setConfirm('rerun') },
                { key: 'web', label: 'Abrir no navegador', icon: <AdoIcon name="NavigateExternalInline" size={14} />, onSelect: () => openExternal(buildWebUrl(org, project, id)) },
                { key: 'delete', label: 'Excluir', icon: <AdoIcon name="Delete" size={14} />, danger: true, separatorBefore: true, disabled: !finished, onSelect: () => setConfirm('delete') }
              ]}
            />
          </>
        }
      >
        <Tabs
          tabs={[
            { key: 'summary', label: 'Resumo', count: issueCount || undefined },
            { key: 'tests', label: 'Testes' },
            { key: 'coverage', label: 'Cobertura de código' },
            { key: 'environments', label: 'Environments' }
          ]}
          value={tab}
          onChange={(k) => {
            setTab(k)
            setLogs(null)
          }}
        />
      </PageHeader>

      {note && (
        <div className="px-6 pt-3">
          <InlineNote kind={note.kind}>{note.text}</InlineNote>
        </div>
      )}
      {(retryFailed.isError || rerun.isError || cancel.isError || retain.isError || remove.isError) && (
        <div className="px-6 pt-3">
          <ErrorBox error={retryFailed.error ?? rerun.error ?? cancel.error ?? retain.error ?? remove.error} />
        </div>
      )}

      {tab === 'summary' && logs ? (
        <LogsView
          org={org}
          project={project}
          buildId={id}
          buildNumber={b.buildNumber}
          running={running}
          tree={tree}
          target={logs}
          onTarget={setLogs}
          onBack={() => setLogs(null)}
        />
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-auto">
          {tab === 'summary' && (
            <SummaryTab
              org={org}
              project={project}
              build={b}
              records={records}
              tree={tree}
              timelineLoading={timeline.isLoading}
              timelineError={timeline.isError ? timeline.error : undefined}
              approvals={myApprovals}
              onOpenLogs={setLogs}
              onPanel={setPanel}
              onTab={setTab}
              onNote={setNote}
              onChanged={invalidate}
            />
          )}
          {tab === 'tests' && <TestsTab org={org} project={project} buildId={id} onNote={setNote} />}
          {tab === 'coverage' && <CoverageTab org={org} project={project} buildId={id} onNote={setNote} />}
          {tab === 'environments' && <EnvironmentsTab org={org} project={project} buildId={id} />}
        </div>
      )}

      <RelatedPanel kind={panel} onClose={() => setPanel(null)} org={org} project={project} build={b} onNote={setNote} />
      <RetentionsModal open={retentions} onClose={() => setRetentions(false)} org={org} project={project} build={b} />
      <YamlModal open={yaml} onClose={() => setYaml(false)} org={org} project={project} build={b} />
      {defId && (
        <RunPipelineModal
          open={runNew}
          definitionId={defId}
          definitionName={b.definition?.name ?? ''}
          onClose={() => setRunNew(false)}
          onStarted={(newId) => {
            setRunNew(false)
            navigate(`${base}/run/${newId}`)
          }}
        />
      )}

      <ConfirmModal
        open={confirm === 'cancel'}
        title="Cancelar execução"
        message="Cancelar esta execução? Os jobs em andamento serão interrompidos."
        confirmLabel="Cancelar execução"
        danger
        pending={cancel.isPending}
        error={cancel.error}
        onConfirm={() => cancel.mutate()}
        onClose={() => setConfirm(null)}
      />
      <ConfirmModal
        open={confirm === 'rerun'}
        title="Executar novamente"
        message="Criar uma nova execução com a mesma branch, commit e parâmetros?"
        confirmLabel="Executar"
        pending={rerun.isPending}
        error={rerun.error}
        onConfirm={() => rerun.mutate()}
        onClose={() => setConfirm(null)}
      />
      <ConfirmModal
        open={confirm === 'delete'}
        title="Excluir execução"
        message="Excluir esta execução e seus logs? Esta ação não pode ser desfeita."
        confirmLabel="Excluir"
        danger
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() => remove.mutate()}
        onClose={() => setConfirm(null)}
      />
    </>
  )
}
