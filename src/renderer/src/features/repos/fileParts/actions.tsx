import { FilePlus, FolderPlus, History, FileArchive } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
// Ações de pasta e arquivo (menu "…" da árvore e da lista): novo arquivo/pasta, enviar, zip, baixar,
// renomear, excluir e histórico. Cada escrita vira um commit pela API de pushes (CommitDialog).
import { useState, type ReactNode } from 'react'
import { Code, Field, Input } from '@/components/ui'
import { saveBase64 } from '@/lib/api'
import type { GitItem, GitRepo, Version } from '../repoApi'
import { CommitDialog, type CommitDone } from './CommitDialog'
import { fetchBase64, fetchZip, type FileChange } from './gitApi'
import { childrenOf } from './Tree'
import type { MenuEntry } from './menu'
import { baseName, errMsg, fileToBase64, formatBytes, joinPath, normPath, parentOf } from './util'

export interface ActionCtx {
  org: string
  project: string
  repo: GitRepo
  version: Version
  /** Abre um caminho (pasta ou arquivo). */
  onOpen: (path: string) => void
  /** Abre o histórico de um caminho. */
  onHistory: (path: string) => void
  /** Caminhos existentes por pasta, para detectar sobrescrita no upload (opcional). */
  existing?: (folder: string) => string[]
}

type Dialog =
  | { kind: 'newFile'; folder: string }
  | { kind: 'newFolder'; folder: string }
  | { kind: 'upload'; folder: string }
  | { kind: 'rename'; item: { path: string; isFolder: boolean } }
  | { kind: 'delete'; item: { path: string; isFolder: boolean } }

type Target = Pick<GitItem, 'path'> & { isFolder?: boolean }

export function useItemActions(ctx: ActionCtx) {
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { org, project, repo, version } = ctx

  const zip = async (path: string) => {
    setError(null)
    setBusy('zip')
    try {
      const b64 = await fetchZip(org, project, repo.name, version, path)
      saveBase64(b64, (path === '/' ? repo.name : baseName(path)) + '.zip', 'application/zip')
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setBusy(null)
    }
  }
  const download = async (path: string) => {
    setError(null)
    setBusy('download')
    try {
      const b64 = await fetchBase64(org, project, repo.name, version, path)
      saveBase64(b64, baseName(path), 'application/octet-stream')
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setBusy(null)
    }
  }

  /** Itens do menu "…". */
  const menuFor = (item: Target): MenuEntry[] => {
    const isFolder = !!item.isFolder
    const entries: MenuEntry[] = []
    if (isFolder) {
      entries.push(
        { key: 'newFile', label: 'Novo › Arquivo', icon: <FilePlus className="size-3.5" />, onSelect: () => setDialog({ kind: 'newFile', folder: item.path }) },
        { key: 'newFolder', label: 'Novo › Pasta', icon: <FolderPlus className="size-3.5" />, onSelect: () => setDialog({ kind: 'newFolder', folder: item.path }) },
        { key: 'upload', label: 'Enviar arquivo(s)', icon: <AdoIcon name="Upload" className="size-3.5" />, onSelect: () => setDialog({ kind: 'upload', folder: item.path }) },
        { key: 'zip', label: 'Baixar como Zip', icon: <FileArchive className="size-3.5" />, onSelect: () => void zip(item.path) }
      )
    } else {
      entries.push({ key: 'download', label: 'Baixar', icon: <AdoIcon name="Download" className="size-3.5" />, onSelect: () => void download(item.path) })
    }
    entries.push(
      { key: 'rename', label: 'Renomear', icon: <AdoIcon name="Edit" className="size-3.5" />, sep: true, onSelect: () => setDialog({ kind: 'rename', item: { path: item.path, isFolder } }) },
      { key: 'delete', label: 'Excluir', icon: <AdoIcon name="Delete" className="size-3.5" />, danger: true, onSelect: () => setDialog({ kind: 'delete', item: { path: item.path, isFolder } }) },
      { key: 'history', label: 'Ver histórico', icon: <History className="size-3.5" />, sep: true, onSelect: () => ctx.onHistory(item.path) }
    )
    return entries
  }

  const close = () => setDialog(null)
  const common = { org, project, repo, version, onClose: close }

  let dialogs: ReactNode = null
  if (dialog?.kind === 'newFile') dialogs = <NewFileDialog {...common} folder={dialog.folder} onDone={(p) => { close(); ctx.onOpen(p) }} />
  if (dialog?.kind === 'newFolder') dialogs = <NewFolderDialog {...common} folder={dialog.folder} onDone={(p) => { close(); ctx.onOpen(p) }} />
  if (dialog?.kind === 'upload')
    dialogs = <UploadDialog {...common} folder={dialog.folder} existing={ctx.existing?.(dialog.folder) ?? []} onDone={() => { close(); ctx.onOpen(dialog.folder) }} />
  if (dialog?.kind === 'rename') dialogs = <RenameDialog {...common} item={dialog.item} onDone={(p) => { close(); ctx.onOpen(p) }} />
  if (dialog?.kind === 'delete') dialogs = <DeleteDialog {...common} item={dialog.item} onDone={() => { close(); ctx.onOpen(parentOf(dialog.item.path)) }} />

  return { menuFor, dialogs, busy, error, clearError: () => setError(null), zip, download, openNewFile: (folder: string) => setDialog({ kind: 'newFile', folder }), openNewFolder: (folder: string) => setDialog({ kind: 'newFolder', folder }), openUpload: (folder: string) => setDialog({ kind: 'upload', folder }), openRename: (item: Target) => setDialog({ kind: 'rename', item: { path: item.path, isFolder: !!item.isFolder } }), openDelete: (item: Target) => setDialog({ kind: 'delete', item: { path: item.path, isFolder: !!item.isFolder } }) }
}

interface DialogBase {
  org: string
  project: string
  repo: GitRepo
  version: Version
  onClose: () => void
}

function NewFileDialog({ folder, onDone, ...b }: DialogBase & { folder: string; onDone: (path: string) => void }) {
  const [name, setName] = useState('')
  const path = name.trim() ? joinPath(folder, name) : ''
  return (
    <CommitDialog
      open
      {...b}
      title="Novo arquivo"
      confirmLabel="Criar e commitar"
      defaultMessage="Adiciona arquivo"
      build={() => {
        if (!name.trim()) throw new Error('Informe o nome do arquivo.')
        return [{ changeType: 'add', path, content: '' }]
      }}
      onDone={() => onDone(path)}
    >
      <Field label="Nome do arquivo" hint={'Pasta: ' + normPath(folder) + '. Use "/" para criar subpastas.'}>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="exemplo.txt" autoFocus />
      </Field>
    </CommitDialog>
  )
}

function NewFolderDialog({ folder, onDone, ...b }: DialogBase & { folder: string; onDone: (path: string) => void }) {
  const [name, setName] = useState('')
  const [first, setFirst] = useState('README.md')
  const dir = name.trim() ? joinPath(folder, name) : ''
  return (
    <CommitDialog
      open
      {...b}
      title="Nova pasta"
      confirmLabel="Criar e commitar"
      defaultMessage="Adiciona pasta"
      build={() => {
        if (!name.trim() || !first.trim()) throw new Error('Informe o nome da pasta e do primeiro arquivo.')
        return [{ changeType: 'add', path: joinPath(dir, first), content: '' }]
      }}
      onDone={() => onDone(dir)}
    >
      <Field label="Nome da pasta" hint={'Dentro de ' + normPath(folder)}>
        <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </Field>
      <Field label="Primeiro arquivo" hint="O Git não guarda pasta vazia: a pasta nasce com este arquivo.">
        <Input value={first} onChange={(e) => setFirst(e.target.value)} />
      </Field>
    </CommitDialog>
  )
}

function UploadDialog({ folder, existing, onDone, ...b }: DialogBase & { folder: string; existing: string[]; onDone: () => void }) {
  const [files, setFiles] = useState<File[]>([])
  return (
    <CommitDialog
      open
      {...b}
      title="Enviar arquivo(s)"
      confirmLabel="Enviar e commitar"
      defaultMessage="Adiciona arquivos"
      build={async () => {
        if (files.length === 0) throw new Error('Escolha ao menos um arquivo.')
        const changes: FileChange[] = []
        const present = new Set([...existing, ...(await childrenOf(b.org, b.project, b.repo.name, b.version, folder).catch(() => [])).map((c) => normPath(c.path))])
        for (const f of files) {
          const path = joinPath(folder, f.name)
          changes.push({ changeType: present.has(normPath(path)) ? 'edit' : 'add', path, content: await fileToBase64(f), base64: true })
        }
        return changes
      }}
      onDone={() => onDone()}
    >
      <Field label="Arquivos" hint={'Destino: ' + normPath(folder)}>
        <input type="file" multiple className="text-sm" onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
      </Field>
      {files.length > 0 && (
        <ul className="text-[12px] text-muted">
          {files.map((f) => (
            <li key={f.name}>
              {f.name} · {formatBytes(f.size)}
            </li>
          ))}
        </ul>
      )}
    </CommitDialog>
  )
}

function RenameDialog({ item, onDone, ...b }: DialogBase & { item: { path: string; isFolder: boolean }; onDone: (path: string) => void }) {
  const [name, setName] = useState(baseName(item.path))
  const target = joinPath(parentOf(item.path), name || 'x')
  return (
    <CommitDialog
      open
      {...b}
      title={item.isFolder ? 'Renomear pasta' : 'Renomear arquivo'}
      confirmLabel="Renomear e commitar"
      defaultMessage={'Renomeia ' + baseName(item.path)}
      build={() => {
        if (!name.trim() || target === normPath(item.path)) throw new Error('Informe um nome diferente.')
        return [{ changeType: 'rename', from: item.path, path: target }]
      }}
      onDone={() => onDone(target)}
    >
      <Field label="Novo nome" hint={'Atual: ' + item.path}>
        <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
      </Field>
    </CommitDialog>
  )
}

function DeleteDialog({ item, onDone, ...b }: DialogBase & { item: { path: string; isFolder: boolean }; onDone: () => void }) {
  return (
    <CommitDialog
      open
      {...b}
      danger
      title={item.isFolder ? 'Excluir pasta' : 'Excluir arquivo'}
      confirmLabel="Excluir e commitar"
      defaultMessage={'Remove ' + baseName(item.path)}
      build={() => [{ changeType: 'delete', path: item.path }]}
      onDone={() => onDone()}
    >
      <p>
        {item.isFolder ? 'A pasta ' : 'O arquivo '}
        <Code>{item.path}</Code> será removid{item.isFolder ? 'a' : 'o'} em um novo commit.
      </p>
    </CommitDialog>
  )
}

export type { CommitDone }
