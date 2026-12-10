// Diálogos do menu "…" da página do pipeline: Configurações, Execuções agendadas, Selo de status, Renomear ou mover e Excluir.
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation } from '@tanstack/react-query'
import { Button, Empty, ErrorBox, ExternalButton, Field, Input, Modal, Select } from '@/components/ui'
import { seg, webUrl } from '@/lib/api'
import { ConfirmModal } from '../../common'
import { definitionWebUrl, pipelinesBase } from '../../lib'
import type { BuildDefinition } from '../../types'
import { deleteDefinition, updateDefinition } from './api'
import { useInvalidatePipelines } from './hooks'
import { AdoIcon } from '@/components/AdoIcon'

interface DialogProps {
  org: string
  project: string
  def: BuildDefinition
  onClose: () => void
}

export function SettingsModal({ org, project, def, onClose }: DialogProps) {
  const refresh = useInvalidatePipelines(org, project)
  const yamlPipeline = !!def.process?.yamlFilename
  const [queue, setQueue] = useState(def.queueStatus ?? 'enabled')
  const [yaml, setYaml] = useState(def.process?.yamlFilename ?? '')
  const save = useMutation({
    mutationFn: () =>
      updateDefinition(org, project, def.id, (d) => ({
        ...d,
        queueStatus: queue,
        process: yamlPipeline && yaml.trim() ? { ...d.process, yamlFilename: yaml.trim() } : d.process
      })),
    onSuccess: () => {
      refresh()
      onClose()
    }
  })
  return (
    <Modal
      open
      onClose={onClose}
      title="Configurações"
      width={480}
      footer={
        <>
          <Button onClick={onClose} disabled={save.isPending}>
            Cancelar
          </Button>
          <Button variant="primary" loading={save.isPending} onClick={() => save.mutate()}>
            Salvar
          </Button>
        </>
      }
    >
      <div className="grid gap-4 text-sm">
        <Field label="Estado da fila" hint="Pausado bloqueia novas execuções até ser retomado. Desabilitado impede qualquer execução.">
          <Select value={queue} onChange={(e) => setQueue(e.target.value)}>
            <option value="enabled">Habilitado</option>
            <option value="paused">Pausado</option>
            <option value="disabled">Desabilitado</option>
          </Select>
        </Field>
        {yamlPipeline && (
          <Field label="Caminho do arquivo YAML" hint="Caminho do arquivo no repositório, ex.: azure-pipelines.yml">
            <Input value={yaml} onChange={(e) => setYaml(e.target.value)} />
          </Field>
        )}
        {save.error ? <ErrorBox error={save.error} /> : null}
      </div>
    </Modal>
  )
}

interface ScheduleItem {
  cronExpression?: string
  startHours?: number
  startMinutes?: number
  timeZoneId?: string
  branchFilters?: string[]
}

const pad = (n?: number) => String(n ?? 0).padStart(2, '0')

export function SchedulesModal({ org, project, def, onClose }: DialogProps) {
  const schedules = ((def as BuildDefinition & { triggers?: { schedules?: ScheduleItem[] }[] }).triggers ?? []).flatMap(
    (t) => t.schedules ?? []
  )
  return (
    <Modal
      open
      onClose={onClose}
      title="Execuções agendadas"
      width={560}
      footer={<Button onClick={onClose}>Fechar</Button>}
    >
      {schedules.length === 0 ? (
        <Empty title="Nenhum agendamento retornado pela API">
          <span className="block">
            Agendamentos definidos no YAML (cron) aparecem no portal e não são retornados pela API pública.
          </span>
          <span className="mt-3 block">
            <ExternalButton
              url={webUrl(org, `${seg(project)}/_build?definitionId=${def.id}&_a=triggers`)}
              label="Abrir no portal"
            />
          </span>
        </Empty>
      ) : (
        <ul className="grid gap-2 text-sm">
          {schedules.map((s, i) => (
            <li key={i} className="rounded-sm bg-surface-2 px-3 py-2">
              <span className="narrow font-medium">{s.cronExpression ?? `${pad(s.startHours)}:${pad(s.startMinutes)}`}</span>
              <span className="text-muted"> · {s.timeZoneId ?? 'UTC'}</span>
              <span className="block text-[12px] text-muted">
                Branches: {(s.branchFilters ?? []).join(', ') || 'todas'}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}

export function BadgeModal({ org, project, def, onClose }: DialogProps) {
  const [branch, setBranch] = useState('main')
  const url = `https://dev.azure.com/${org}/${seg(project)}/_apis/build/status/${encodeURIComponent(def.name)}?branchName=${encodeURIComponent(branch.trim() || 'main')}`
  const link = definitionWebUrl(org, project, def.id)
  const markdown = `[![${def.name}](${url})](${link})`
  const copies: { label: string; text: string }[] = [
    { label: 'Markdown', text: markdown },
    { label: 'URL do selo', text: url }
  ]
  return (
    <Modal open onClose={onClose} title="Selo de status" width={640} footer={<Button onClick={onClose}>Fechar</Button>}>
      <div className="grid gap-4 text-sm">
        <Field label="Branch" hint="O selo mostra o status da última execução dessa branch.">
          <Input value={branch} onChange={(e) => setBranch(e.target.value)} />
        </Field>
        {copies.map((c) => (
          <div key={c.label} className="grid gap-1">
            <div className="flex items-center justify-between">
              <span className="text-base font-semibold">{c.label}</span>
              <Button size="sm" variant="ghost" icon={<AdoIcon name="Copy" className="size-3.5" />} onClick={() => navigator.clipboard.writeText(c.text)}>
                Copiar
              </Button>
            </div>
            <pre className="overflow-x-auto rounded-sm bg-surface-2 p-2 text-[12px] whitespace-pre-wrap break-all">
              {c.text}
            </pre>
          </div>
        ))}
      </div>
    </Modal>
  )
}

export function RenameModal({ org, project, def, onClose }: DialogProps) {
  const refresh = useInvalidatePipelines(org, project)
  const [name, setName] = useState(def.name)
  const [path, setPath] = useState(def.path || '\\')
  const save = useMutation({
    mutationFn: () =>
      updateDefinition(org, project, def.id, (d) => ({ ...d, name: name.trim() || d.name, path: path.trim() || '\\' })),
    onSuccess: () => {
      refresh()
      onClose()
    }
  })
  return (
    <Modal
      open
      onClose={onClose}
      title="Renomear ou mover"
      width={480}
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
      <div className="grid gap-4 text-sm">
        <Field label="Nome">
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Pasta" hint="Use \\ para a raiz ou barras invertidas para subpastas, ex.: \\Portal\\Api">
          <Input value={path} onChange={(e) => setPath(e.target.value)} />
        </Field>
        {save.error ? <ErrorBox error={save.error} /> : null}
      </div>
    </Modal>
  )
}

export function DeleteModal({ org, project, def, onClose }: DialogProps) {
  const navigate = useNavigate()
  const refresh = useInvalidatePipelines(org, project)
  const del = useMutation({
    mutationFn: () => deleteDefinition(org, project, def.id),
    onSuccess: () => {
      refresh()
      navigate(pipelinesBase(org, project))
    }
  })
  return (
    <ConfirmModal
      open
      title="Excluir pipeline"
      message={
        <>
          Excluir o pipeline <b>{def.name}</b>? As execuções também serão removidas. Esta ação não pode ser desfeita.
        </>
      }
      confirmLabel="Excluir"
      danger
      pending={del.isPending}
      error={del.error}
      onConfirm={() => del.mutate()}
      onClose={onClose}
    />
  )
}
