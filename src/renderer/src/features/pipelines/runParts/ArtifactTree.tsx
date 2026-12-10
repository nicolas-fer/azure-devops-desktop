// Artefatos: árvore de arquivos por artefato, com tamanho e download do arquivo ou do artefato inteiro.
import { useMemo, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Button, ErrorBox, Loading } from '@/components/ui'
import { ado, adoList, openExternal, saveBase64 } from '@/lib/api'
import { buildWebUrl } from '../lib'
import { errorText } from '../errors'
import type { BuildArtifact } from '../types'
import { formatBytes, type Notice } from './util'
import { AdoIcon } from '@/components/AdoIcon'

interface ContainerItem {
  containerId: number
  path: string
  itemType: 'file' | 'folder'
  fileLength?: number
}

interface Node {
  name: string
  path: string
  folder: boolean
  size?: number
  children: Node[]
}

const CV = '7.1-preview.4'

/** Container de arquivos: resource.data vem como "#/{containerId}/{nome}". */
function containerOf(a: BuildArtifact): { id: number; root: string } | null {
  const m = a.resource.data?.match(/^#\/(\d+)\/(.*)$/)
  return m ? { id: Number(m[1]), root: m[2] || a.name } : null
}

function buildNodes(items: ContainerItem[], root: string): Node[] {
  const top: Node[] = []
  const index = new Map<string, Node>()
  const prefix = root.replace(/\/+$/, '') + '/'
  for (const it of [...items].sort((a, b) => a.path.localeCompare(b.path))) {
    if (it.path === root || !it.path.startsWith(prefix)) continue
    const parts = it.path.slice(prefix.length).split('/')
    let acc = root
    let list = top
    parts.forEach((p, i) => {
      acc += '/' + p
      let n = index.get(acc)
      if (!n) {
        const last = i === parts.length - 1
        n = { name: p, path: acc, folder: !last || it.itemType === 'folder', size: last && it.itemType === 'file' ? it.fileLength : undefined, children: [] }
        index.set(acc, n)
        list.push(n)
      }
      list = n.children
    })
  }
  const sort = (l: Node[]) => {
    l.sort((a, b) => Number(b.folder) - Number(a.folder) || a.name.localeCompare(b.name))
    l.forEach((n) => sort(n.children))
  }
  sort(top)
  return top
}

function sizeOf(n: Node): number {
  return n.folder ? n.children.reduce((s, c) => s + sizeOf(c), 0) : (n.size ?? 0)
}

function Row({ node, depth, onFile }: { node: Node; depth: number; onFile: (n: Node) => void }) {
  const [open, setOpen] = useState(depth < 1)
  return (
    <>
      <li className="flex items-center gap-2 py-1 pr-3 hover:bg-row-hover" style={{ paddingLeft: 12 + depth * 18 }}>
        {node.folder ? (
          <button type="button" className="flex min-w-0 flex-1 items-center gap-1.5 text-left" onClick={() => setOpen((o) => !o)}>
            {open ? <AdoIcon name="ChevronDown" size={14} className="shrink-0" /> : <AdoIcon name="ChevronRight" size={14} className="shrink-0" />}
            <AdoIcon name="FabricFolder" size={14} className="shrink-0 text-muted" />
            <span className="truncate">{node.name}</span>
          </button>
        ) : (
          <span className="flex min-w-0 flex-1 items-center gap-1.5 pl-5">
            <AdoIcon name="TextDocument" size={14} className="shrink-0 text-muted" />
            <span className="truncate" title={node.path}>{node.name}</span>
          </span>
        )}
        <span className="narrow text-[12px] text-muted">{formatBytes(sizeOf(node))}</span>
        {!node.folder ? (
          <button type="button" aria-label={`Baixar ${node.name}`} title="Baixar arquivo" className="text-muted hover:text-fg" onClick={() => onFile(node)}>
            <AdoIcon name="Download" size={14} />
          </button>
        ) : (
          <span className="size-3.5" />
        )}
      </li>
      {node.folder && open && node.children.map((c) => <Row key={c.path} node={c} depth={depth + 1} onFile={onFile} />)}
    </>
  )
}

export function ArtifactTree({ org, project, buildId, artifact, onNote }: { org: string; project: string; buildId: number; artifact: BuildArtifact; onNote: (n: Notice) => void }) {
  const [open, setOpen] = useState(false)
  const c = useMemo(() => containerOf(artifact), [artifact])

  const items = useQuery({
    queryKey: [org, project, 'pipelines', 'artifact-items', buildId, artifact.id],
    enabled: open && !!c,
    queryFn: () =>
      adoList<ContainerItem>({ org, path: `_apis/resources/Containers/${c!.id}`, query: { itemPath: c!.root, isShallow: false }, apiVersion: CV })
  })
  const nodes = useMemo(() => (items.data && c ? buildNodes(items.data, c.root) : []), [items.data, c])

  const whole = useMutation({
    mutationFn: async () => {
      const data = await ado<string>({
        org,
        path: artifact.resource.downloadUrl ?? artifact.resource.url,
        query: artifact.resource.downloadUrl ? undefined : { format: 'zip' },
        responseType: 'base64',
        apiVersion: null
      })
      saveBase64(data, `${artifact.name}.zip`, 'application/zip')
    },
    onError: (e) => onNote({ kind: 'err', text: `Falha ao baixar artefato: ${errorText(e)}` })
  })

  const file = useMutation({
    mutationFn: async (n: Node) => {
      const data = await ado<string>({
        org,
        path: `_apis/resources/Containers/${c!.id}`,
        query: { itemPath: n.path, '$format': 'OctetStream', saveAbsolutePath: false },
        responseType: 'base64',
        apiVersion: CV
      })
      saveBase64(data, n.name)
    },
    onError: (e) => onNote({ kind: 'err', text: `Falha ao baixar arquivo: ${errorText(e)}` })
  })

  return (
    <div className="border-b border-border last:border-b-0">
      <div className="flex items-center gap-2 px-3 py-2">
        <button type="button" className="flex min-w-0 flex-1 items-center gap-1.5 text-left" onClick={() => setOpen((o) => !o)} disabled={!c}>
          {c ? open ? <AdoIcon name="ChevronDown" size={16} /> : <AdoIcon name="ChevronRight" size={16} /> : <span className="size-4" />}
          <span className="font-medium">{artifact.name}</span>
          <span className="text-[12px] text-muted">{artifact.resource.type}</span>
        </button>
        <Button size="sm" icon={<AdoIcon name="Download" size={14} />} loading={whole.isPending} onClick={() => whole.mutate()}>
          Baixar artefato
        </Button>
      </div>
      {!c && (
        <div className="flex items-center gap-2 px-3 pb-2 text-[12px] text-muted">
          A árvore de arquivos não está disponível para este tipo de artefato.
          <Button size="sm" variant="ghost" icon={<AdoIcon name="NavigateExternalInline" size={14} />} onClick={() => openExternal(`${buildWebUrl(org, project, buildId)}&view=artifacts`)}>
            Abrir no portal
          </Button>
        </div>
      )}
      {open && c && (
        <div className="pb-2">
          {items.isLoading && <Loading label="Carregando arquivos…" />}
          {items.isError && <ErrorBox error={items.error} onRetry={() => items.refetch()} />}
          {items.data && nodes.length === 0 && <div className="px-3 py-2 text-muted">Artefato vazio.</div>}
          <ul className="text-sm">
            {nodes.map((n) => (
              <Row key={n.path} node={n} depth={0} onFile={(x) => file.mutate(x)} />
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
