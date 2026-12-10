// Modal "Criar feed": nome, visibilidade, fontes públicas e escopo.
import { useState } from 'react'
import { Button, Field, Input, Modal, Select } from '@/components/ui'
import { errMsg, useCreateFeed, type FeedVisibility } from './api'

export function CreateFeedModal({
  open,
  onClose,
  org,
  project,
  onCreated
}: {
  open: boolean
  onClose: () => void
  org: string
  project: string
  onCreated: (feedId: string) => void
}) {
  const create = useCreateFeed(org)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [visibility, setVisibility] = useState<FeedVisibility>('organization')
  const [includePublic, setIncludePublic] = useState(true)
  const [scope, setScope] = useState<'project' | 'org'>(project ? 'project' : 'org')
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const valid = /^[^@~;{}'+=,<>|/\\?:&$*"#[\]]+$/.test(name.trim()) && !/^[._]|[.]$/.test(name.trim()) && name.trim().length > 0

  const submit = () => {
    setError(null)
    create.mutate(
      { name, description, visibility, includePublic, project: scope === 'project' ? project : '' },
      {
        onSuccess: (r) => {
          if (r.visibilityError) {
            setNotice('Feed criado, mas não foi possível definir a visibilidade: ' + r.visibilityError)
            onCreated(r.feed.id)
            return
          }
          setName('')
          setDescription('')
          onCreated(r.feed.id)
          onClose()
        },
        onError: (e) => setError(errMsg(e))
      }
    )
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Criar feed"
      footer={
        <>
          <Button onClick={onClose}>{notice ? 'Fechar' : 'Cancelar'}</Button>
          {!notice && (
            <Button variant="primary" disabled={!valid} loading={create.isPending} onClick={submit}>
              Criar
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Nome" hint="Não use espaços nem caracteres especiais como @ ~ ; { } ' + = , < > | / \ ? : & $ * &quot; # [ ].">
          <Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome do feed" />
        </Field>
        <Field label="Descrição (opcional)">
          <Input value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Field label="Visibilidade" hint="Define quem pode ver os pacotes do feed (visão padrão @Local).">
          <Select value={visibility} onChange={(e) => setVisibility(e.target.value as FeedVisibility)} className="w-full">
            <option value="organization">Membros da organização {org}</option>
            <option value="private">Pessoas específicas</option>
          </Select>
        </Field>
        <label className="flex items-start gap-2">
          <input type="checkbox" className="mt-1" checked={includePublic} onChange={(e) => setIncludePublic(e.target.checked)} />
          <span>
            <span className="font-medium">Incluir pacotes de fontes públicas</span>
            <span className="block text-[12px] text-muted">Adiciona upstreams do npmjs, NuGet Gallery, PyPI, Maven Central, Google Maven, Gradle Plugins, JitPack e crates.io.</span>
          </span>
        </label>
        <Field label="Escopo">
          <div className="flex flex-col gap-1">
            <label className="flex items-center gap-2">
              <input type="radio" name="feed-scope" checked={scope === 'project'} disabled={!project} onChange={() => setScope('project')} />
              Projeto{project ? ' (' + project + ')' : ''}
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="feed-scope" checked={scope === 'org'} onChange={() => setScope('org')} />
              Organização
            </label>
          </div>
        </Field>
        {notice && <p className="text-[12px] text-fail-ink">{notice}</p>}
        {error && <p className="text-[12px] break-words text-fail-ink">{error}</p>}
      </div>
    </Modal>
  )
}
