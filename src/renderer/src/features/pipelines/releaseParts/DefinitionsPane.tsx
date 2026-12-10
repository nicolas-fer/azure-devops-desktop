// Painel esquerdo: busca, favoritos, pastas e botão Novo (novo pipeline no portal, nova pasta, importar).
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { Button, ErrorBox, Field, Input, Loading, Modal, cx } from '@/components/ui'
import { ado, openExternal } from '@/lib/api'
import { ConfirmModal } from '../common'
import type { ReleaseDefinition } from '../types'
import { useFolders } from './hooks'
import { Menu } from './Menu'
import { loadFavs, pathParts, portalNewDefinition, saveFavs, vsrmPath } from './model'

interface Node {
  name: string
  full: string
  children: Map<string, Node>
  defs: ReleaseDefinition[]
}

function buildTree(defs: ReleaseDefinition[], folders: string[]): Node {
  const root: Node = { name: '', full: '\\', children: new Map(), defs: [] }
  const ensure = (parts: string[]) => {
    let n = root
    parts.forEach((p, i) => {
      let c = n.children.get(p)
      if (!c) {
        c = { name: p, full: '\\' + parts.slice(0, i + 1).join('\\'), children: new Map(), defs: [] }
        n.children.set(p, c)
      }
      n = c
    })
    return n
  }
  folders.forEach((f) => ensure(pathParts(f)))
  defs.forEach((d) => ensure(pathParts(d.path)).defs.push(d))
  return root
}

export function DefinitionsPane({
  org,
  project,
  defs,
  loading,
  error,
  onRetry,
  selectedId,
  onSelect
}: {
  org: string
  project: string
  defs: ReleaseDefinition[]
  loading: boolean
  error: unknown
  onRetry: () => void
  selectedId: number | undefined
  onSelect: (id: number) => void
}) {
  const qc = useQueryClient()
  const folders = useFolders(org, project)
  const [q, setQ] = useState('')
  const [favs, setFavs] = useState<number[]>(() => loadFavs(org, project))
  const [closed, setClosed] = useState<Set<string>>(new Set())
  const [folderOpen, setFolderOpen] = useState(false)
  const [folderPath, setFolderPath] = useState('')
  const [folderDesc, setFolderDesc] = useState('')
  const fileRef = useRef<HTMLInputElement | null>(null)
  const [imp, setImp] = useState<{ name: string; body: Record<string, unknown> } | null>(null)
  const [impErr, setImpErr] = useState<string | null>(null)

  const toggleFav = (id: number) => {
    const next = favs.includes(id) ? favs.filter((x) => x !== id) : [...favs, id]
    setFavs(next)
    saveFavs(org, project, next)
  }

  const term = q.trim().toLowerCase()
  const shown = useMemo(() => (term ? defs.filter((d) => d.name.toLowerCase().includes(term) || (d.path ?? '').toLowerCase().includes(term)) : defs), [defs, term])
  const tree = useMemo(() => buildTree(shown, term ? [] : (folders.data ?? []).map((f) => f.path)), [shown, folders.data, term])
  const favDefs = defs.filter((d) => favs.includes(d.id) && (!term || shown.includes(d)))

  const createFolder = useMutation({
    mutationFn: () => {
      const parts = pathParts(folderPath)
      return ado({
        org,
        host: 'vsrm',
        path: vsrmPath(project, `folders/${parts.map(encodeURIComponent).join('/')}`),
        method: 'POST',
        body: { path: '\\' + parts.join('\\'), description: folderDesc }
      })
    },
    onSuccess: () => {
      setFolderOpen(false)
      setFolderPath('')
      setFolderDesc('')
      qc.invalidateQueries({ queryKey: [org, project, 'releases', 'folders'] })
    }
  })

  const importDef = useMutation({
    mutationFn: async () => {
      if (!imp) return null
      const body = { ...imp.body }
      for (const k of ['id', 'revision', 'url', '_links', 'createdOn', 'createdBy', 'modifiedOn', 'modifiedBy', 'lastRelease']) delete body[k]
      return ado<{ id: number }>({ org, host: 'vsrm', path: vsrmPath(project, 'definitions'), method: 'POST', body })
    },
    onSuccess: (r) => {
      setImp(null)
      qc.invalidateQueries({ queryKey: [org, project, 'releases'] })
      if (r?.id) onSelect(r.id)
    }
  })

  const onFile = async (f: File | undefined) => {
    setImpErr(null)
    if (!f) return
    try {
      const body = JSON.parse(await f.text()) as Record<string, unknown>
      if (!body || typeof body !== 'object' || typeof body.name !== 'string' || !Array.isArray(body.environments)) throw new Error('O arquivo não é um release pipeline exportado (faltam "name" e "environments").')
      setImp({ name: body.name, body })
    } catch (e) {
      setImpErr(e instanceof Error ? e.message : String(e))
    }
  }

  const renderDef = (d: ReleaseDefinition, depth: number) => (
    <li key={d.id} className="group flex items-center" style={{ paddingLeft: 8 + depth * 14 }}>
      <button
        type="button"
        onClick={() => onSelect(d.id)}
        className={cx('flex min-w-0 flex-1 items-center py-1.5 pr-1 text-left hover:bg-fill', d.id === selectedId && 'bg-row-selected font-semibold')}
      >
        <span className="truncate">{d.name}</span>
      </button>
      <button
        type="button"
        title={favs.includes(d.id) ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
        aria-label={favs.includes(d.id) ? 'Remover dos favoritos' : 'Adicionar aos favoritos'}
        onClick={() => toggleFav(d.id)}
        className={cx('mr-1 inline-flex size-6 items-center justify-center text-muted hover:text-fg', !favs.includes(d.id) && 'opacity-0 group-hover:opacity-100 focus:opacity-100')}
      >
        <AdoIcon name="FavoriteStar" size={14} className={cx('', favs.includes(d.id) && 'fill-current text-fg')} />
      </button>
    </li>
  )

  const renderNode = (n: Node, depth: number): ReactNode => {
    const kids = [...n.children.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
    return (
      <>
        {n.defs.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')).map((d) => renderDef(d, depth))}
        {kids.map((k) => {
          const isClosed = closed.has(k.full) && !term
          return (
            <li key={k.full}>
              <button
                type="button"
                onClick={() =>
                  setClosed((s) => {
                    const c = new Set(s)
                    if (c.has(k.full)) c.delete(k.full)
                    else c.add(k.full)
                    return c
                  })
                }
                className="flex w-full items-center gap-1 py-1.5 pr-2 text-left text-muted hover:bg-fill hover:text-fg"
                style={{ paddingLeft: 4 + depth * 14 }}
              >
                {isClosed ? <AdoIcon name="ChevronRight" size={14} className=" shrink-0" /> : <AdoIcon name="ChevronDown" size={14} className=" shrink-0" />}
                <AdoIcon name="Folder" size={14} className=" shrink-0" />
                <span className="truncate">{k.name}</span>
              </button>
              {!isClosed && <ul>{renderNode(k, depth + 1)}</ul>}
            </li>
          )
        })}
      </>
    )
  }

  return (
    <aside className="flex w-72 shrink-0 flex-col overflow-hidden border-r border-border bg-surface">
      <div className="flex items-center gap-2 border-b border-border px-3 py-2">
        <span className="text-[12px] font-semibold text-muted flex-1">Release pipelines</span>
        <Menu
          label="Novo"
          icon={<AdoIcon name="CalculatorAddition" size={14} />}
          title="Novo"
          items={[
            { key: 'new', label: 'Novo release pipeline (abre no portal)', icon: <AdoIcon name="NavigateExternalInline" size={14} />, onClick: () => openExternal(portalNewDefinition(org, project)) },
            { key: 'folder', label: 'Nova pasta', icon: <AdoIcon name="FabricNewFolder" size={14} />, onClick: () => setFolderOpen(true) },
            { key: 'import', label: 'Importar release pipeline', icon: <AdoIcon name="Upload" size={14} />, onClick: () => fileRef.current?.click(), divider: true }
          ]}
        />
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = '' }} />
      </div>
      <div className="border-b border-border p-2">
        <div className="relative">
          <AdoIcon name="Search" size={14} className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-muted" />
          <Input aria-label="Buscar release pipelines" placeholder="Buscar release pipelines" value={q} onChange={(e) => setQ(e.target.value)} className="pl-7" />
        </div>
        {impErr && <div className="mt-2 text-[12px] text-fail-ink">{impErr}</div>}
      </div>
      <div className="min-h-0 flex-1 overflow-auto text-sm">
        {loading && <Loading label="Carregando definições…" />}
        {!!error && <ErrorBox error={error} onRetry={onRetry} />}
        {!loading && !error && defs.length === 0 && <div className="px-3 py-4 text-[12px] text-muted">Nenhuma definição de release.</div>}
        {!loading && !error && defs.length > 0 && shown.length === 0 && <div className="px-3 py-4 text-[12px] text-muted">Nada encontrado para a busca.</div>}
        {favDefs.length > 0 && (
          <>
            <div className="text-[12px] font-semibold text-muted border-b border-border px-3 py-1.5">Favoritos</div>
            <ul>{favDefs.map((d) => renderDef(d, 0))}</ul>
          </>
        )}
        <div className="text-[12px] font-semibold text-muted border-b border-border px-3 py-1.5">Todos</div>
        <ul>{renderNode(tree, 0)}</ul>
      </div>

      <Modal
        open={folderOpen}
        onClose={() => setFolderOpen(false)}
        title="Nova pasta"
        width={440}
        footer={
          <>
            <Button onClick={() => setFolderOpen(false)} disabled={createFolder.isPending}>Cancelar</Button>
            <Button variant="primary" loading={createFolder.isPending} disabled={!pathParts(folderPath).length} onClick={() => createFolder.mutate()}>Criar pasta</Button>
          </>
        }
      >
        <div className="flex flex-col gap-3 text-sm">
          <Field label="Caminho da pasta" hint="Use a barra invertida para subpastas, por exemplo Portal\Api.">
            <Input autoFocus value={folderPath} onChange={(e) => setFolderPath(e.target.value)} />
          </Field>
          <Field label="Descrição (opcional)">
            <Input value={folderDesc} onChange={(e) => setFolderDesc(e.target.value)} />
          </Field>
          {createFolder.isError && <ErrorBox className="mx-0" error={createFolder.error} />}
        </div>
      </Modal>

      <ConfirmModal
        open={!!imp}
        title="Importar release pipeline"
        message={<>Criar uma nova definição de release a partir de <b>{imp?.name}</b>? Ela será gravada na organização atual.</>}
        confirmLabel="Importar"
        pending={importDef.isPending}
        error={importDef.error}
        onConfirm={() => importDef.mutate()}
        onClose={() => setImp(null)}
      />
    </aside>
  )
}
