// Diálogos da aba Todos: Nova pasta, Renomear ou mover e Excluir pipeline.
import { useEffect, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button, Field, Input, Modal, Select } from '@/components/ui'
import { ado, seg } from '@/lib/api'
import { useScope } from '@/lib/context'
import { ConfirmModal } from '../../common'
import { errorText } from '../../errors'
import type { BuildDefinition } from '../../types'
import { useBuildFolders } from './queries'

/** Nova pasta: POST build/folders. Pasta vazia também aparece na lista (GET build/folders). */
export function NewFolderModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const { org, project } = useScope()
  const qc = useQueryClient()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const m = useMutation({
    mutationFn: () => {
      const path = `\\${name.trim()}`
      return ado({ org, path: `${seg(project)}/_apis/build/folders`, method: 'POST', query: { path }, body: { path, description } })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [org, project, 'pipelines'] })
      setName('')
      setDescription('')
      onCreated()
    }
  })
  useEffect(() => {
    if (open) m.reset()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nova pasta"
      width={440}
      footer={
        <>
          <Button onClick={onClose} disabled={m.isPending}>
            Cancelar
          </Button>
          <Button variant="primary" disabled={!name.trim() || name.includes('\\')} loading={m.isPending} onClick={() => m.mutate()}>
            Criar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Nome">
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Portal" />
        </Field>
        <Field label="Descrição">
          <Input value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        {m.isError && <p className="text-sm text-zone-fail">{errorText(m.error)}</p>}
      </div>
    </Modal>
  )
}

/** Renomear ou mover: GET da definição completa e PUT com name/path alterados. */
export function RenameMoveModal({ def, onClose }: { def: BuildDefinition | null; onClose: () => void }) {
  const { org, project } = useScope()
  const qc = useQueryClient()
  const folders = useBuildFolders(org, project)
  const [name, setName] = useState('')
  const [folder, setFolder] = useState('\\')

  useEffect(() => {
    if (def) {
      setName(def.name)
      setFolder(def.path || '\\')
    }
  }, [def])

  const folderOptions = Array.from(new Set(['\\', folder, ...(folders.data ?? []).map((f) => f.path)])).sort()

  const m = useMutation({
    mutationFn: async () => {
      const current = await ado<BuildDefinition>({ org, path: `${seg(project)}/_apis/build/definitions/${def!.id}` })
      return ado({
        org,
        path: `${seg(project)}/_apis/build/definitions/${def!.id}`,
        method: 'PUT',
        body: { ...current, name: name.trim(), path: folder }
      })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [org, project, 'pipelines'] })
      onClose()
    }
  })

  return (
    <Modal
      open={!!def}
      onClose={onClose}
      title="Renomear ou mover"
      width={440}
      footer={
        <>
          <Button onClick={onClose} disabled={m.isPending}>
            Cancelar
          </Button>
          <Button variant="primary" disabled={!name.trim()} loading={m.isPending} onClick={() => m.mutate()}>
            Salvar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
          <Field label="Nome do pipeline">
            <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Pasta">
            <Select value={folder} onChange={(e) => setFolder(e.target.value)} className="w-full">
              {folderOptions.map((p) => (
                <option key={p} value={p}>
                  {p === '\\' ? '\\ (raiz)' : p}
                </option>
              ))}
            </Select>
          </Field>
          {m.isError && <p className="text-sm text-zone-fail">{errorText(m.error)}</p>}
      </div>
    </Modal>
  )
}

/** Excluir: confirmação e DELETE build/definitions/{id}. */
export function DeleteDefinitionModal({ def, onClose, onDeleted }: { def: BuildDefinition | null; onClose: () => void; onDeleted: () => void }) {
  const { org, project } = useScope()
  const qc = useQueryClient()
  const m = useMutation({
    mutationFn: () => ado({ org, path: `${seg(project)}/_apis/build/definitions/${def!.id}`, method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [org, project, 'pipelines'] })
      onDeleted()
    }
  })
  useEffect(() => {
    if (!def) m.reset()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [def])
  return (
    <ConfirmModal
      open={!!def}
      title="Excluir pipeline"
      message={def ? <>Excluir o pipeline <b>{def.name}</b>? As execuções já feitas continuam no histórico do projeto, mas o pipeline deixa de existir.</> : null}
      confirmLabel="Excluir"
      danger
      pending={m.isPending}
      error={m.error}
      onConfirm={() => m.mutate()}
      onClose={onClose}
    />
  )
}
