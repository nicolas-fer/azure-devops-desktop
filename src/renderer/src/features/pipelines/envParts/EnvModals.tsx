// Modais de Environments: novo, editar, excluir, adicionar recurso; e o menu "…" do environment.
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { KeyRound } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
import { Button, ErrorBox, Field, Input, Modal, Select, Textarea } from '@/components/ui'
import { ado, adoList, openExternal, seg } from '@/lib/api'
import { ConfirmModal } from '../common'
import { errorText } from '../errors'
import type { Environment } from '../types'
import { KebabMenu, type MenuItem } from './KebabMenu'
import { SecurityModal } from './SecurityModal'
import { portalEnvUrl } from './labels'

const AV = '7.1-preview.1'
const envsPath = (project: string) => `${seg(project)}/_apis/distributedtask/environments`

export function useInvalidateEnvs(org: string, project: string) {
  const qc = useQueryClient()
  return () => {
    qc.invalidateQueries({ queryKey: [org, project, 'pipelines', 'environments'] })
    qc.invalidateQueries({ queryKey: [org, project, 'pipelines', 'environment'] })
  }
}

export type ResourceKind = 'none' | 'kubernetes' | 'vm'

interface ResourceDraft {
  kind: ResourceKind
  name: string
  namespace: string
  cluster: string
  endpointId: string
}
const emptyDraft = (kind: ResourceKind = 'none'): ResourceDraft => ({ kind, name: '', namespace: 'default', cluster: '', endpointId: '' })

function validateResource(d: ResourceDraft): string | null {
  if (d.kind !== 'kubernetes') return null
  if (!d.endpointId) return 'Escolha a conexão de serviço do Kubernetes.'
  if (!d.namespace.trim()) return 'Informe o namespace.'
  if (!d.name.trim()) return 'Informe o nome do recurso.'
  return null
}

async function createResource(org: string, project: string, envId: number, d: ResourceDraft) {
  if (d.kind !== 'kubernetes') return
  await ado({
    org,
    path: `${envsPath(project)}/${envId}/providers/kubernetes`,
    method: 'POST',
    body: { name: d.name.trim(), namespace: d.namespace.trim(), clusterName: d.cluster.trim() || undefined, serviceEndpointId: d.endpointId },
    apiVersion: AV
  })
}

function ResourceFields({ org, project, draft, onChange, allowNone }: { org: string; project: string; draft: ResourceDraft; onChange: (d: ResourceDraft) => void; allowNone: boolean }) {
  const endpoints = useQuery({
    queryKey: [org, project, 'env-k8s-endpoints'],
    enabled: draft.kind === 'kubernetes',
    queryFn: () => adoList<{ id: string; name: string }>({ org, path: `${seg(project)}/_apis/serviceendpoint/endpoints`, query: { type: 'kubernetes' }, apiVersion: '7.1' })
  })
  const kinds: [ResourceKind, string][] = [...(allowNone ? ([['none', 'Nenhum']] as [ResourceKind, string][]) : []), ['kubernetes', 'Kubernetes'], ['vm', 'Máquinas virtuais']]
  return (
    <div className="flex flex-col gap-3">
      <Field label="Recurso">
        <div className="flex gap-4">
          {kinds.map(([k, l]) => (
            <label key={k} className="flex items-center gap-1.5 text-sm">
              <input type="radio" name="env-resource" checked={draft.kind === k} onChange={() => onChange({ ...draft, kind: k })} />
              {l}
            </label>
          ))}
        </div>
      </Field>
      {draft.kind === 'kubernetes' && (
        <>
          <Field label="Conexão de serviço do Kubernetes">
            <Select className="w-full" value={draft.endpointId} onChange={(e) => onChange({ ...draft, endpointId: e.target.value })}>
              <option value="">{endpoints.isLoading ? 'Carregando…' : 'Escolha uma conexão'}</option>
              {(endpoints.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          {endpoints.isError && <ErrorBox className="mx-0" error={endpoints.error} />}
          <Field label="Cluster">
            <Input value={draft.cluster} onChange={(e) => onChange({ ...draft, cluster: e.target.value })} />
          </Field>
          <Field label="Namespace">
            <Input value={draft.namespace} onChange={(e) => onChange({ ...draft, namespace: e.target.value })} />
          </Field>
          <Field label="Nome do recurso">
            <Input value={draft.name} onChange={(e) => onChange({ ...draft, name: e.target.value })} />
          </Field>
        </>
      )}
      {draft.kind === 'vm' && (
        <div className="text-[12px] text-muted">
          O cadastro de máquinas virtuais gera um script de registro do agente que só o portal oferece. Crie o environment e use o botão "Abrir no portal" em Recursos para copiar o script.
        </div>
      )}
    </div>
  )
}

export function NewEnvironmentModal({ org, project, onClose, onCreated }: { org: string; project: string; onClose: () => void; onCreated: (env: Environment, kind: ResourceKind) => void }) {
  const invalidate = useInvalidateEnvs(org, project)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [draft, setDraft] = useState<ResourceDraft>(emptyDraft())
  const [err, setErr] = useState<string | null>(null)
  const create = useMutation({
    mutationFn: async () => {
      const env = await ado<Environment>({ org, path: envsPath(project), method: 'POST', body: { name: name.trim(), description: description.trim() }, apiVersion: AV })
      try {
        await createResource(org, project, env.id, draft)
      } catch (e) {
        throw new Error(`O environment foi criado, mas o recurso falhou: ${errorText(e)}`)
      }
      return env
    },
    onSuccess: (env) => {
      invalidate()
      onCreated(env, draft.kind)
    },
    onError: (e) => {
      invalidate()
      setErr(errorText(e))
    }
  })
  const submit = () => {
    if (!name.trim()) return setErr('Informe o nome do environment.')
    const v = validateResource(draft)
    if (v) return setErr(v)
    setErr(null)
    create.mutate()
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Novo environment"
      footer={
        <>
          <Button onClick={onClose} disabled={create.isPending}>
            Cancelar
          </Button>
          <Button variant="primary" loading={create.isPending} onClick={submit}>
            Criar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Nome">
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Descrição">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <ResourceFields org={org} project={project} draft={draft} onChange={setDraft} allowNone />
        {err && <ErrorBox className="mx-0" error={err} />}
      </div>
    </Modal>
  )
}

export function AddResourceModal({ org, project, env, initialKind = 'kubernetes', onClose }: { org: string; project: string; env: Environment; initialKind?: ResourceKind; onClose: () => void }) {
  const invalidate = useInvalidateEnvs(org, project)
  const [draft, setDraft] = useState<ResourceDraft>(emptyDraft(initialKind === 'none' ? 'kubernetes' : initialKind))
  const [err, setErr] = useState<string | null>(null)
  const add = useMutation({
    mutationFn: () => createResource(org, project, env.id, draft),
    onSuccess: () => {
      invalidate()
      onClose()
    },
    onError: (e) => setErr(errorText(e))
  })
  const isVm = draft.kind === 'vm'
  return (
    <Modal
      open
      onClose={onClose}
      title="Adicionar recurso"
      footer={
        <>
          <Button onClick={onClose} disabled={add.isPending}>
            Cancelar
          </Button>
          {isVm ? (
            <Button variant="primary" icon={<AdoIcon name="NavigateExternalInline" size={14} />} onClick={() => openExternal(portalEnvUrl(org, project, env.id))}>
              Abrir no portal
            </Button>
          ) : (
            <Button
              variant="primary"
              loading={add.isPending}
              onClick={() => {
                const v = validateResource(draft)
                if (v) return setErr(v)
                setErr(null)
                add.mutate()
              }}
            >
              Adicionar
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <ResourceFields org={org} project={project} draft={draft} onChange={setDraft} allowNone={false} />
        {err && <ErrorBox className="mx-0" error={err} />}
      </div>
    </Modal>
  )
}

function EditEnvironmentModal({ org, project, env, onClose }: { org: string; project: string; env: Environment; onClose: () => void }) {
  const invalidate = useInvalidateEnvs(org, project)
  const [name, setName] = useState(env.name)
  const [description, setDescription] = useState(env.description ?? '')
  const save = useMutation({
    mutationFn: () => ado({ org, path: `${envsPath(project)}/${env.id}`, method: 'PATCH', body: { name: name.trim(), description: description.trim() }, apiVersion: AV }),
    onSuccess: () => {
      invalidate()
      onClose()
    }
  })
  return (
    <Modal
      open
      onClose={onClose}
      title="Editar environment"
      footer={
        <>
          <Button onClick={onClose} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button variant="primary" loading={save.isPending} disabled={!name.trim()} onClick={() => save.mutate()}>
            Salvar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Nome">
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Descrição">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        {save.isError && <ErrorBox className="mx-0" error={save.error} />}
      </div>
    </Modal>
  )
}

/** Menu "…" do environment: Editar, Excluir e Segurança (mais atalhos opcionais para as abas do detalhe). */
export function EnvMenu({ org, project, env, onDeleted, extra = [] }: { org: string; project: string; env: Environment; onDeleted?: () => void; extra?: MenuItem[] }) {
  const invalidate = useInvalidateEnvs(org, project)
  const [mode, setMode] = useState<'edit' | 'delete' | 'security' | null>(null)
  const remove = useMutation({
    mutationFn: () => ado({ org, path: `${envsPath(project)}/${env.id}`, method: 'DELETE', apiVersion: AV }),
    onSuccess: () => {
      setMode(null)
      invalidate()
      onDeleted?.()
    }
  })
  const items: MenuItem[] = [
    { label: 'Editar', icon: <AdoIcon name="Edit" size={14} />, onClick: () => setMode('edit') },
    ...extra,
    { label: 'Segurança', icon: <AdoIcon name="Lock" size={14} />, onClick: () => setMode('security') },
    { label: 'Excluir', icon: <AdoIcon name="Delete" size={14} />, danger: true, separator: true, onClick: () => setMode('delete') }
  ]
  return (
    <>
      <KebabMenu items={items} title={`Mais ações de ${env.name}`} />
      {mode === 'edit' && <EditEnvironmentModal org={org} project={project} env={env} onClose={() => setMode(null)} />}
      {mode === 'security' && <SecurityModal org={org} project={project} resourceType="environment" resourceId={env.id} title={env.name} onClose={() => setMode(null)} />}
      <ConfirmModal
        open={mode === 'delete'}
        title="Excluir environment"
        message={`Excluir "${env.name}"? O histórico de implantações e os recursos vinculados serão removidos.`}
        confirmLabel="Excluir"
        danger
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() => remove.mutate()}
        onClose={() => setMode(null)}
      />
    </>
  )
}

export const ENV_EXTRA_ICONS = { checks: <AdoIcon name="Shield" size={14} />, perms: <KeyRound className="size-3.5" /> }
