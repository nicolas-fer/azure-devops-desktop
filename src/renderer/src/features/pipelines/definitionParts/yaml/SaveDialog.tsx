// Diálogo "Salvar": commit direto na branch atual ou nova branch, com opção de abrir pull request.
import { useEffect, useState } from 'react'
import { Button, ErrorBox, Field, Input, Modal, Textarea } from '@/components/ui'

export interface SaveOptions {
  message: string
  newBranch: string | null
  openPr: boolean
  prTitle: string
  prDescription: string
}

export function SaveDialog({
  open,
  onClose,
  branch,
  defaultMessage,
  pending,
  error,
  onSave
}: {
  open: boolean
  onClose: () => void
  branch: string
  defaultMessage: string
  pending: boolean
  error: unknown
  onSave: (opts: SaveOptions) => void
}) {
  const [message, setMessage] = useState(defaultMessage)
  const [mode, setMode] = useState<'direct' | 'branch'>('direct')
  const [newBranch, setNewBranch] = useState('')
  const [openPr, setOpenPr] = useState(false)
  const [prTitle, setPrTitle] = useState('')
  const [prDescription, setPrDescription] = useState('')

  useEffect(() => {
    if (open) setMessage(defaultMessage)
  }, [open, defaultMessage])

  const canSave = !!message.trim() && (mode === 'direct' || (!!newBranch.trim() && newBranch.trim() !== branch))

  const submit = () =>
    onSave({
      message: message.trim(),
      newBranch: mode === 'branch' ? newBranch.trim() : null,
      openPr: mode === 'branch' && openPr,
      prTitle: prTitle.trim() || message.trim(),
      prDescription: prDescription.trim()
    })

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Salvar pipeline YAML"
      width={520}
      footer={
        <>
          <Button onClick={onClose} disabled={pending}>
            Cancelar
          </Button>
          <Button variant="primary" loading={pending} disabled={!canSave} onClick={submit}>
            Salvar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 text-[13px]">
        <Field label="Mensagem do commit">
          <Input value={message} onChange={(e) => setMessage(e.target.value)} />
        </Field>
        <fieldset className="flex flex-col gap-2">
          <label className="flex items-center gap-2">
            <input type="radio" name="save-mode" className="size-4" checked={mode === 'direct'} onChange={() => setMode('direct')} />
            Fazer commit direto na branch <span className="font-semibold">{branch}</span>
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="save-mode" className="size-4" checked={mode === 'branch'} onChange={() => setMode('branch')} />
            Criar uma nova branch para este commit
          </label>
        </fieldset>
        {mode === 'branch' && (
          <div className="flex flex-col gap-3 border-l-2 border-border pl-3">
            <Field label="Nome da nova branch">
              <Input placeholder="feature/ajuste-yaml" value={newBranch} onChange={(e) => setNewBranch(e.target.value)} />
            </Field>
            <label className="flex items-center gap-2">
              <input type="checkbox" className="size-4" checked={openPr} onChange={(e) => setOpenPr(e.target.checked)} />
              Iniciar um pull request
            </label>
            {openPr && (
              <>
                <Field label="Título do pull request">
                  <Input placeholder={message.trim()} value={prTitle} onChange={(e) => setPrTitle(e.target.value)} />
                </Field>
                <Field label="Descrição">
                  <Textarea rows={3} value={prDescription} onChange={(e) => setPrDescription(e.target.value)} />
                </Field>
              </>
            )}
          </div>
        )}
        {error ? <ErrorBox error={error} /> : null}
      </div>
    </Modal>
  )
}
