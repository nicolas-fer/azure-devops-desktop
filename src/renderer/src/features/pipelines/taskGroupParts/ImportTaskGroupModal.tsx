import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { Button, ErrorBox, Field, Input, Modal, Select, Textarea } from '@/components/ui'
import { ado, seg } from '@/lib/api'
import type { TaskGroup } from './types'

const CATEGORIES = ['Build', 'Deploy', 'Package', 'Test', 'Utility']

function normalizeImportedPayload(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = Array.isArray((raw as { value?: unknown[] }).value)
    ? (raw as { value: unknown[] }).value[0]
    : raw
  if (!obj || typeof obj !== 'object') return null
  const rec = obj as Record<string, unknown>
  if (!Array.isArray(rec.tasks)) return null
  const {
    id: _id,
    revision: _revision,
    createdBy: _createdBy,
    createdOn: _createdOn,
    modifiedBy: _modifiedBy,
    modifiedOn: _modifiedOn,
    url: _url,
    _links: _links,
    parentDefinitionId: _parent,
    deleted: _deleted,
    ...rest
  } = rec
  return rest
}

export function ImportTaskGroupModal({
  org,
  project,
  initialPayload,
  onClose,
  onImported
}: {
  org: string
  project: string
  initialPayload?: unknown
  onClose: () => void
  onImported: (created: TaskGroup) => void
}) {
  const qc = useQueryClient()
  const [payload, setPayload] = useState<Record<string, unknown> | null>(() => normalizeImportedPayload(initialPayload))
  const [name, setName] = useState(() => (typeof payload?.name === 'string' ? payload.name : ''))
  const [description, setDescription] = useState(() => (typeof payload?.description === 'string' ? payload.description : ''))
  const [category, setCategory] = useState(() => (typeof payload?.category === 'string' && payload.category ? payload.category : 'Build'))
  const [parseError, setParseError] = useState<string | null>(initialPayload && !payload ? 'JSON inválido: esperado um objeto de Task Group com o campo tasks.' : null)

  const handleFile = async (file: File | undefined) => {
    if (!file) return
    setParseError(null)
    try {
      const text = await file.text()
      const parsed = JSON.parse(text) as unknown
      const normalized = normalizeImportedPayload(parsed)
      if (!normalized) {
        setParseError('JSON inválido: o arquivo deve conter um Task Group com a lista "tasks".')
        return
      }
      setPayload(normalized)
      setName(typeof normalized.name === 'string' ? normalized.name : file.name.replace(/\.json$/i, ''))
      setDescription(typeof normalized.description === 'string' ? normalized.description : '')
      setCategory(typeof normalized.category === 'string' && normalized.category ? normalized.category : 'Build')
    } catch (err) {
      setParseError(err instanceof Error ? err.message : 'Não foi possível ler o arquivo JSON.')
    }
  }

  const importMut = useMutation({
    mutationFn: async () => {
      if (!payload) throw new Error('Selecione um arquivo JSON válido.')
      const body = {
        ...payload,
        name: name.trim(),
        friendlyName: name.trim(),
        description: description.trim(),
        category: category || 'Build',
        version: payload.version ?? { major: 1, minor: 0, patch: 0, isTest: false },
        runsOn: Array.isArray(payload.runsOn) && payload.runsOn.length > 0 ? payload.runsOn : ['Agent', 'DeploymentGroup']
      }
      return ado<TaskGroup>({
        org,
        path: `${seg(project)}/_apis/distributedtask/taskgroups`,
        method: 'POST',
        body
      })
    },
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: [org, project, 'pipelines', 'taskgroups'] })
      onImported(created)
    }
  })

  const tasksCount = Array.isArray(payload?.tasks) ? payload.tasks.length : 0
  const inputsCount = Array.isArray(payload?.inputs) ? payload.inputs.length : 0
  const categoryOptions = CATEGORIES.includes(category) ? CATEGORIES : [category, ...CATEGORIES]

  return (
    <Modal
      open
      onClose={onClose}
      title="Importar task group"
      width={520}
      footer={
        <>
          <Button onClick={onClose} disabled={importMut.isPending}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            disabled={!payload || !name.trim()}
            loading={importMut.isPending}
            onClick={() => importMut.mutate()}
          >
            Importar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Arquivo JSON">
          <label className="flex cursor-pointer items-center gap-2 rounded-sm border border-dashed border-border bg-surface-2 px-3 py-2 text-sm hover:border-focus">
            <AdoIcon name="Upload" className=" text-muted" />
            <span className="flex-1 truncate text-muted">
              {payload ? `${tasksCount} task(s), ${inputsCount} parâmetro(s) carregado(s)` : 'Selecionar arquivo .json exportado do Azure DevOps…'}
            </span>
            <input
              type="file"
              accept=".json,application/json"
              className="hidden"
              onChange={(e) => handleFile(e.target.files?.[0])}
            />
          </label>
        </Field>

        {parseError && <ErrorBox className="mx-0 my-0" error={parseError} copy={{ title: 'Arquivo inválido', hint: parseError }} />}

        {payload && (
          <>
            <Field label="Nome">
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome do task group" autoFocus />
            </Field>
            <Field label="Categoria">
              <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-full">
                {categoryOptions.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Descrição">
              <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Descrição opcional" />
            </Field>
          </>
        )}

        {importMut.isError && <ErrorBox className="mx-0 my-0" error={importMut.error} />}
      </div>
    </Modal>
  )
}
