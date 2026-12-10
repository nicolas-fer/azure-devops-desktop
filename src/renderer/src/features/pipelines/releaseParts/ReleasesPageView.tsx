// Hub Pipelines > Releases: painel de definições à esquerda; à direita a definição com abas Releases, Deployments e Analytics.
import { useState } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Copy, Download, Pencil, Rocket, Shield, Trash2 } from 'lucide-react'
import { Button, Empty, ErrorBox, Field, Input, Modal, PageHeader, Tabs } from '@/components/ui'
import { ado, openExternal, saveBase64 } from '@/lib/api'
import { useScope } from '@/lib/context'
import { ConfirmModal, InlineNote } from '../common'
import { errorText } from '../errors'
import { folderLabel, pipelinesBase } from '../lib'
import { useReleaseDefinitions } from '../queries'
import { CreateRelease } from './CreateRelease'
import { DefinitionDeployments, DefinitionAnalytics } from './DefinitionTabs'
import { DefinitionEditor } from './DefinitionEditor'
import { DefinitionsPane } from './DefinitionsPane'
import { Menu } from './Menu'
import { downloadText, portalDefinition, vsrmPath, type RDef } from './model'
import { ReleasesTable } from './ReleasesTable'

type TabKey = 'releases' | 'deployments' | 'analytics'
const TABS: { key: TabKey; label: string }[] = [
  { key: 'releases', label: 'Releases' },
  { key: 'deployments', label: 'Deployments' },
  { key: 'analytics', label: 'Analytics' }
]
const isTab = (v: string | null): v is TabKey => v === 'releases' || v === 'deployments' || v === 'analytics'

export function ReleasesPageView() {
  const { definitionId } = useParams()
  const { org, project } = useScope()
  const base = pipelinesBase(org, project)
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [sp, setSp] = useSearchParams()
  const defs = useReleaseDefinitions(org, project)
  const id = definitionId ? Number(definitionId) : undefined
  const current = defs.data?.find((d) => d.id === id)
  const rawTab = sp.get('tab')
  const tab: TabKey = isTab(rawTab) ? rawTab : 'releases'
  const editing = sp.get('editar') === '1'
  const [createOpen, setCreateOpen] = useState(false)
  const [cloneOpen, setCloneOpen] = useState(false)
  const [cloneName, setCloneName] = useState('')
  const [delOpen, setDelOpen] = useState(false)
  const [note, setNote] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)

  const setParams = (patch: Record<string, string | null>) => {
    const n = new URLSearchParams(sp)
    for (const [k, v] of Object.entries(patch)) {
      if (v === null) n.delete(k)
      else n.set(k, v)
    }
    setSp(n, { replace: true })
  }

  const fetchFull = () => ado<RDef>({ org, host: 'vsrm', path: vsrmPath(project, `definitions/${id}`) })

  const clone = useMutation({
    mutationFn: async () => {
      const full = await fetchFull()
      const body: Record<string, unknown> = { ...full, name: cloneName.trim() }
      for (const k of ['id', 'revision', 'url', '_links', 'createdOn', 'createdBy', 'modifiedOn', 'modifiedBy', 'lastRelease']) delete body[k]
      return ado<{ id: number }>({ org, host: 'vsrm', path: vsrmPath(project, 'definitions'), method: 'POST', body })
    },
    onSuccess: (r) => {
      setCloneOpen(false)
      qc.invalidateQueries({ queryKey: [org, project, 'releases'] })
      navigate(`${base}/releases/${r.id}`)
    }
  })

  const exp = useMutation({
    mutationFn: async () => {
      const full = await fetchFull()
      const f = downloadText(JSON.stringify(full, null, 2), `${full.name}.json`)
      saveBase64(f.b64, f.filename, f.mime)
    },
    onSuccess: () => setNote({ kind: 'ok', text: 'Definição exportada.' }),
    onError: (e) => setNote({ kind: 'err', text: errorText(e) })
  })

  const del = useMutation({
    mutationFn: () => ado({ org, host: 'vsrm', path: vsrmPath(project, `definitions/${id}`), method: 'DELETE', query: { comment: 'Excluída pelo DevOps Desktop' } }),
    onSuccess: () => {
      setDelOpen(false)
      qc.invalidateQueries({ queryKey: [org, project, 'releases'] })
      navigate(`${base}/releases`)
    }
  })

  if (defs.data && defs.data.length > 0 && !id) return <Navigate to={`${base}/releases/${defs.data[0]!.id}`} replace />

  return (
    <div className="flex min-h-0 flex-1">
      <DefinitionsPane
        org={org}
        project={project}
        defs={defs.data ?? []}
        loading={defs.isLoading}
        error={defs.isError ? defs.error : null}
        onRetry={() => defs.refetch()}
        selectedId={id}
        onSelect={(d) => navigate(`${base}/releases/${d}`)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {id && (
          <PageHeader
            title={current?.name ?? (defs.isLoading ? '…' : 'Releases')}
            breadcrumb={<span>Releases{current && folderLabel(current.path) ? ` / ${folderLabel(current.path)}` : ''}</span>}
            actions={
              <>
                <Button icon={<Pencil className="size-3.5" />} disabled={!current} onClick={() => setParams({ editar: editing ? null : '1' })}>
                  Editar
                </Button>
                <Button variant="primary" icon={<Rocket className="size-3.5" />} disabled={!current} onClick={() => setCreateOpen(true)}>
                  Criar release
                </Button>
                <Menu
                  title="Mais ações da definição"
                  items={[
                    { key: 'edit', label: 'Editar pipeline', icon: <Pencil className="size-3.5" />, disabled: !current, onClick: () => setParams({ editar: '1' }) },
                    { key: 'clone', label: 'Clonar', icon: <Copy className="size-3.5" />, disabled: !current, onClick: () => { setCloneName(`${current?.name ?? ''} - cópia`); setCloneOpen(true) } },
                    { key: 'export', label: 'Exportar', icon: <Download className="size-3.5" />, disabled: !current, onClick: () => exp.mutate() },
                    { key: 'delete', label: 'Excluir', icon: <Trash2 className="size-3.5" />, danger: true, disabled: !current, divider: true, onClick: () => setDelOpen(true) },
                    { key: 'security', label: 'Segurança (abre no portal)', icon: <Shield className="size-3.5" />, disabled: !current, divider: true, onClick: () => openExternal(portalDefinition(org, project, id)) }
                  ]}
                />
              </>
            }
          >
            {!editing && <Tabs tabs={TABS} value={tab} onChange={(t) => setParams({ tab: t === 'releases' ? null : t })} />}
          </PageHeader>
        )}
        {note && <InlineNote kind={note.kind}>{note.text}</InlineNote>}
        {!id && defs.data?.length === 0 && <Empty title="Nenhuma definição de release neste projeto" />}
        {id && !current && defs.data && <Empty title="Definição de release não encontrada" />}
        {id && current && editing && <DefinitionEditor org={org} project={project} definitionId={id} onClose={() => setParams({ editar: null })} />}
        {id && current && !editing && tab === 'releases' && <ReleasesTable org={org} project={project} base={base} definitionId={id} />}
        {id && current && !editing && tab === 'deployments' && <DefinitionDeployments org={org} project={project} base={base} definitionId={id} />}
        {id && current && !editing && tab === 'analytics' && <DefinitionAnalytics org={org} project={project} definitionId={id} />}
      </div>

      {createOpen && current && (
        <CreateRelease
          org={org}
          project={project}
          definitionId={current.id}
          definitionName={current.name}
          onClose={() => setCreateOpen(false)}
          onCreated={(rid) => navigate(`${base}/release/${rid}`)}
        />
      )}

      <Modal
        open={cloneOpen}
        onClose={() => !clone.isPending && setCloneOpen(false)}
        title="Clonar release pipeline"
        width={460}
        footer={
          <>
            <Button onClick={() => setCloneOpen(false)} disabled={clone.isPending}>Cancelar</Button>
            <Button variant="primary" loading={clone.isPending} disabled={!cloneName.trim()} onClick={() => clone.mutate()}>Clonar</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-sm">
          <Field label="Nome do novo release pipeline">
            <Input autoFocus value={cloneName} onChange={(e) => setCloneName(e.target.value)} />
          </Field>
          {clone.isError && <ErrorBox className="mx-0" error={clone.error} />}
        </div>
      </Modal>

      <ConfirmModal
        open={delOpen}
        title="Excluir release pipeline"
        message={<>Excluir <b>{current?.name}</b>? As releases existentes também são removidas e isso não pode ser desfeito.</>}
        confirmLabel="Excluir"
        danger
        pending={del.isPending}
        error={del.error}
        onConfirm={() => del.mutate()}
        onClose={() => setDelOpen(false)}
      />
    </div>
  )
}
