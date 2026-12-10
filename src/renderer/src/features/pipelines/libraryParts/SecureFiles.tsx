// Secure files: lista, upload, página do arquivo (propriedades, permissões de pipeline, segurança) e exclusão.
import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FileKey, KeyRound } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
import { Button, Empty, ErrorBox, Field, Input, Loading, Modal, PageHeader, Person, Section, Table, TimeAgo, formatDate, type Column } from '@/components/ui'
import { ado, seg } from '@/lib/api'
import { ConfirmModal, InlineNote } from '../common'
import { errorText } from '../errors'
import { ChecksPanel } from '../envParts/ChecksPanel'
import { PipelinePermissions } from '../envParts/PipelinePermissions'
import { SecurityModal } from '../envParts/SecurityModal'
import { useSecureFiles } from '../queries'
import type { SecureFile } from '../types'

const AV = '7.1-preview.1'
const filesPath = (project: string) => `${seg(project)}/_apis/distributedtask/securefiles`

export function SecureFilesList({ org, project, search, onOpen }: { org: string; project: string; search: string; onOpen: (id: string) => void }) {
  const files = useSecureFiles(org, project)
  const q = search.trim().toLowerCase()
  const shown = (files.data ?? []).filter((f) => !q || f.name.toLowerCase().includes(q))
  const cols: Column<SecureFile>[] = [
    { key: 'name', header: 'Nome', width: '40%', sortValue: (f) => f.name.toLowerCase(), render: (f) => <span className="block truncate font-medium">{f.name}</span> },
    {
      key: 'modified',
      header: 'Data de modificação',
      width: 190,
      sortValue: (f) => f.modifiedOn ?? f.createdOn ?? '',
      render: (f) => (
        <span className="text-[12px] whitespace-nowrap text-muted" title={formatDate(f.modifiedOn ?? f.createdOn)}>
          <TimeAgo date={f.modifiedOn ?? f.createdOn} />
        </span>
      )
    },
    {
      key: 'by',
      header: 'Modificado por',
      render: (f) => ((f as SecureFile & { modifiedBy?: SecureFile['createdBy'] }).modifiedBy ?? f.createdBy ? <Person identity={(f as SecureFile & { modifiedBy?: SecureFile['createdBy'] }).modifiedBy ?? f.createdBy} size={18} /> : <span className="text-muted">—</span>)
    }
  ]
  return (
    <>
      {files.isLoading && <Loading label="Carregando secure files…" />}
      {files.isError && <ErrorBox error={files.error} onRetry={() => files.refetch()} />}
      {files.data && files.data.length === 0 && <Empty title="Nenhum secure file" icon={<FileKey className="size-6" />}>Envie certificados, perfis e outros arquivos sensíveis para usar nos pipelines.</Empty>}
      {files.data && files.data.length > 0 && (shown.length === 0 ? <Empty title="Nenhum arquivo corresponde à busca" /> : <Table persistKey="pipelines.library.securefiles" rows={shown} columns={cols} rowKey={(f) => f.id} onRowClick={(f) => onOpen(f.id)} />)}
    </>
  )
}

function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onerror = () => reject(new Error('Não foi possível ler o arquivo.'))
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '')
    r.readAsDataURL(file)
  })
}

export function UploadSecureFileModal({ org, project, onClose, onDone }: { org: string; project: string; onClose: () => void; onDone: (f: SecureFile) => void }) {
  const qc = useQueryClient()
  const input = useRef<HTMLInputElement | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [name, setName] = useState('')
  const upload = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('Escolha um arquivo.')
      const body = await readBase64(file)
      return ado<SecureFile>({
        org,
        path: filesPath(project),
        method: 'POST',
        query: { name: name.trim() || file.name },
        body,
        bodyEncoding: 'base64',
        contentType: 'application/octet-stream',
        apiVersion: AV
      })
    },
    onSuccess: (f) => {
      qc.invalidateQueries({ queryKey: [org, project, 'library', 'securefiles'] })
      onDone(f)
    }
  })
  return (
    <Modal
      open
      onClose={onClose}
      title="Novo secure file"
      footer={
        <>
          <Button onClick={onClose} disabled={upload.isPending}>
            Cancelar
          </Button>
          <Button variant="primary" icon={<AdoIcon name="Upload" size={14} />} loading={upload.isPending} disabled={!file} onClick={() => upload.mutate()}>
            Enviar
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Field label="Arquivo">
          <input
            ref={input}
            type="file"
            className="text-sm"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null
              setFile(f)
              if (f && !name) setName(f.name)
            }}
          />
        </Field>
        <Field label="Nome">
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        {upload.isError && <ErrorBox className="mx-0" error={upload.error} />}
      </div>
    </Modal>
  )
}

export function SecureFilePage({ org, project, fileId, onBack }: { org: string; project: string; fileId: string; onBack: () => void }) {
  const qc = useQueryClient()
  const file = useQuery({
    queryKey: [org, project, 'library', 'securefile', fileId],
    queryFn: () => ado<SecureFile & { properties?: Record<string, string> }>({ org, path: `${filesPath(project)}/${seg(fileId)}`, apiVersion: AV })
  })
  const [name, setName] = useState<string | null>(null)
  const [note, setNote] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [panel, setPanel] = useState<'security' | 'perms' | 'checks' | 'delete' | null>(null)
  const f = file.data
  const current = name ?? f?.name ?? ''
  const refresh = () => qc.invalidateQueries({ queryKey: [org, project, 'library'] })

  const save = useMutation({
    mutationFn: () => ado<SecureFile>({ org, path: `${filesPath(project)}/${seg(fileId)}`, method: 'PATCH', body: { ...f, name: current.trim() }, apiVersion: AV }),
    onSuccess: () => {
      setName(null)
      setNote({ kind: 'ok', text: 'Secure file salvo.' })
      refresh()
    },
    onError: (e) => setNote({ kind: 'err', text: errorText(e) })
  })
  const remove = useMutation({
    mutationFn: () => ado({ org, path: `${filesPath(project)}/${seg(fileId)}`, method: 'DELETE', apiVersion: AV }),
    onSuccess: () => {
      setPanel(null)
      refresh()
      onBack()
    }
  })

  if (file.isLoading) return <Loading label="Carregando secure file…" />
  if (file.isError) return <ErrorBox error={file.error} onRetry={() => file.refetch()} />
  if (!f) return <Empty title="Secure file não encontrado" />

  return (
    <>
      <PageHeader
        variant="entity"
        title={f.name}
        breadcrumb={
          <button type="button" className="inline-flex items-center gap-1 hover:text-fg" onClick={onBack}>
            <AdoIcon name="Back" size={14} /> Library
          </button>
        }
      >
        <div className="flex flex-wrap items-center gap-2 pb-3">
          <Button variant="primary" icon={<AdoIcon name="Save" size={14} />} loading={save.isPending} disabled={!current.trim() || current === f.name} onClick={() => save.mutate()}>
            Salvar
          </Button>
          <Button icon={<AdoIcon name="Lock" size={14} />} onClick={() => setPanel('security')}>
            Segurança
          </Button>
          <Button icon={<KeyRound className="size-3.5" />} onClick={() => setPanel('perms')}>
            Permissões de pipeline
          </Button>
          <Button icon={<AdoIcon name="Shield" size={14} />} onClick={() => setPanel('checks')}>
            Aprovações e checks
          </Button>
          <div className="flex-1" />
          <Button variant="danger" icon={<AdoIcon name="Delete" size={14} />} onClick={() => setPanel('delete')}>
            Excluir
          </Button>
        </div>
      </PageHeader>
      {note && <InlineNote kind={note.kind}>{note.text}</InlineNote>}
      <div className="flex flex-col gap-4 p-6">
        <Section title="Propriedades">
          <div className="flex flex-col gap-3 p-3">
            <Field label="Nome">
              <Input value={current} onChange={(e) => setName(e.target.value)} />
            </Field>
            <div className="grid gap-3 text-sm md:grid-cols-3">
              <Field label="Criado por">{f.createdBy ? <Person identity={f.createdBy} size={18} /> : <span className="text-muted">—</span>}</Field>
              <Field label="Criado em">
                <span>{formatDate(f.createdOn) || '—'}</span>
              </Field>
              <Field label="Modificado em">
                <span>{formatDate(f.modifiedOn) || '—'}</span>
              </Field>
            </div>
          </div>
        </Section>
        <PipelinePermissionsInline org={org} project={project} fileId={fileId} />
      </div>
      {panel === 'security' && <SecurityModal org={org} project={project} resourceType="securefile" resourceId={fileId} title={f.name} onClose={() => setPanel(null)} />}
      {panel === 'perms' && (
        <Modal open onClose={() => setPanel(null)} title="Permissões de pipeline" width={760} footer={<Button onClick={() => setPanel(null)}>Fechar</Button>}>
          <PipelinePermissions org={org} project={project} resourceType="securefile" resourceId={fileId} />
        </Modal>
      )}
      {panel === 'checks' && (
        <Modal open onClose={() => setPanel(null)} title="Aprovações e checks" width={900} footer={<Button onClick={() => setPanel(null)}>Fechar</Button>}>
          <ChecksPanel org={org} project={project} resourceType="securefile" resourceId={fileId} />
        </Modal>
      )}
      <ConfirmModal
        open={panel === 'delete'}
        title="Excluir secure file"
        message={`Excluir "${f.name}"? Pipelines que o usam deixam de funcionar.`}
        confirmLabel="Excluir"
        danger
        pending={remove.isPending}
        error={remove.error}
        onConfirm={() => remove.mutate()}
        onClose={() => setPanel(null)}
      />
    </>
  )
}

function PipelinePermissionsInline({ org, project, fileId }: { org: string; project: string; fileId: string }) {
  return (
    <div className="-m-6">
      <PipelinePermissions org={org} project={project} resourceType="securefile" resourceId={fileId} />
    </div>
  )
}
