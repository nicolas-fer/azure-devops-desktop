// Editar YAML (rota edit/:definitionId): carrega o arquivo do repositório, prévia com a API e salva por commit (push) ou nova branch com pull request.
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button, Empty, ErrorBox, Field, Input, Loading, PageHeader, Section, Select, Toolbar, ToolbarGroup } from '@/components/ui'
import { CodeEditor } from '@/components/CodeEditor'
import { ado, adoList, openExternal, seg, webUrl } from '@/lib/api'
import { useScope } from '@/lib/context'
import { ConfirmModal, InlineNote } from './common'
import { errorText } from './errors'
import { ZERO_SHA, folderLabel, pipelinesBase, shortRef } from './lib'
import { useDefinition, useRepoFile, useRepoRefs } from './queries'
import { RunPipelineModal } from './RunPipelineModal'
import type { GitRef } from './types'
import { MoreMenu, type MenuItem } from './definitionParts/yaml/MoreMenu'
import { SaveDialog, type SaveOptions } from './definitionParts/yaml/SaveDialog'
import { TaskAssistant } from './definitionParts/yaml/TaskAssistant'
import { TriggersDialog } from './definitionParts/yaml/TriggersDialog'
import { VariablesDialog } from './definitionParts/yaml/VariablesDialog'
import { YamlEditor } from './definitionParts/yaml/YamlEditor'
import { downloadText, insertSnippet, type YamlEditorRef } from './definitionParts/yaml/model'
import { AdoIcon } from '@/components/AdoIcon'

export function EditYaml() {
  const { definitionId } = useParams()
  const id = Number(definitionId)
  const { org, project } = useScope()
  const base = pipelinesBase(org, project)
  const navigate = useNavigate()
  const qc = useQueryClient()

  const def = useDefinition(org, project, id)
  const repoId = def.data?.repository?.id
  const repoName = def.data?.repository?.name
  const yamlFile = def.data?.process?.yamlFilename
  const heads = useRepoRefs(org, project, repoId, 'heads')

  const [branch, setBranch] = useState<string>('')
  const [path, setPath] = useState<string>('')
  const [text, setText] = useState('')
  const [original, setOriginal] = useState('')
  const [preview, setPreview] = useState<string | null>(null)
  const [note, setNote] = useState<{ kind: 'ok' | 'err'; text: string; link?: string } | null>(null)
  const [assistantOpen, setAssistantOpen] = useState(false)
  const [varsOpen, setVarsOpen] = useState(false)
  const [triggersOpen, setTriggersOpen] = useState(false)
  const [saveOpen, setSaveOpen] = useState(false)
  const [runOpen, setRunOpen] = useState(false)
  const [confirmRunOpen, setConfirmRunOpen] = useState(false)
  const editorRef = useRef<YamlEditorRef | null>(null)

  useEffect(() => {
    if (!branch && def.data) setBranch(shortRef(def.data.repository?.defaultBranch) || 'main')
  }, [def.data, branch])

  useEffect(() => {
    if (yamlFile) setPath(yamlFile)
  }, [yamlFile])

  const filePath = path.trim()
  const file = useRepoFile(org, project, repoId, branch || undefined, filePath || undefined)
  useEffect(() => {
    if (file.data !== undefined) {
      setText(file.data)
      setOriginal(file.data)
      setPreview(null)
    }
  }, [file.data])

  const dirty = text !== original

  const runPreview = useMutation({
    mutationFn: () =>
      ado<{ finalYaml?: string }>({
        org,
        path: `${seg(project)}/_apis/pipelines/${id}/preview`,
        method: 'POST',
        body: { previewRun: true, yamlOverride: text, resources: { repositories: { self: { refName: `refs/heads/${branch}` } } } },
        apiVersion: '7.1-preview.1'
      }),
    onSuccess: (r) => setPreview(r.finalYaml ?? '')
  })

  const save = useMutation({
    mutationFn: async (opts: SaveOptions) => {
      const repo = repoId!
      let target = branch
      if (opts.newBranch) {
        const src = (heads.data ?? []).find((r) => r.name === `refs/heads/${branch}`)
        if (!src) throw new Error(`Branch de origem ${branch} não encontrada`)
        // Cria a branch nova apontando para o commit atual da origem.
        await ado({
          org,
          path: `${seg(project)}/_apis/git/repositories/${repo}/refs`,
          method: 'POST',
          body: [{ name: `refs/heads/${opts.newBranch}`, oldObjectId: ZERO_SHA, newObjectId: src.objectId }]
        })
        target = opts.newBranch
      }
      const found = await adoList<GitRef>({
        org,
        path: `${seg(project)}/_apis/git/repositories/${repo}/refs`,
        query: { filter: `heads/${target}` }
      })
      const ref = found.find((r) => r.name === `refs/heads/${target}`)
      if (!ref) throw new Error(`Branch ${target} não encontrada`)
      await ado({
        org,
        path: `${seg(project)}/_apis/git/repositories/${repo}/pushes`,
        method: 'POST',
        body: {
          refUpdates: [{ name: `refs/heads/${target}`, oldObjectId: ref.objectId }],
          commits: [
            {
              comment: opts.message || 'Atualiza pipeline YAML',
              changes: [{ changeType: 'edit', item: { path: `/${filePath}` }, newContent: { content: text, contentType: 'rawtext' } }]
            }
          ]
        }
      })
      let prUrl: string | undefined
      if (opts.openPr && target !== branch && repoName) {
        const pr = await ado<{ pullRequestId: number }>({
          org,
          path: `${seg(project)}/_apis/git/repositories/${repo}/pullrequests`,
          method: 'POST',
          body: { sourceRefName: `refs/heads/${target}`, targetRefName: `refs/heads/${branch}`, title: opts.prTitle, description: opts.prDescription }
        })
        prUrl = webUrl(org, `${project}/_git/${repoName}/pullrequest/${pr.pullRequestId}`)
      }
      return { target, prUrl }
    },
    onSuccess: ({ target, prUrl }) => {
      setSaveOpen(false)
      setNote({
        kind: 'ok',
        text: prUrl ? `Commit feito na branch ${target} e pull request criada.` : `Commit feito na branch ${target}.`,
        link: prUrl
      })
      if (target !== branch) setBranch(target)
      setOriginal(text)
      qc.invalidateQueries({ queryKey: [org, project, 'pipelines', 'file'] })
      qc.invalidateQueries({ queryKey: [org, project, 'pipelines', 'refs'] })
    }
  })

  if (def.isLoading) return <Loading label="Carregando pipeline…" />
  if (def.isError) return <ErrorBox error={def.error} onRetry={() => def.refetch()} />
  if (def.data && !yamlFile) {
    return (
      <>
        <PageHeader title="Editar YAML" breadcrumb={<Link to={base}>Pipelines</Link>} />
        <Empty title="Este pipeline é clássico e não tem arquivo YAML">
          Edite-o pelo portal do Azure DevOps, ou crie um pipeline YAML para usar esta tela.
        </Empty>
      </>
    )
  }

  const branchOptions = (heads.data ?? []).map((r: GitRef) => shortRef(r.name))
  const fileName = filePath.split('/').pop() || 'pipeline.yml'

  const validate = () =>
    runPreview.mutate(undefined, { onSuccess: () => setNote({ kind: 'ok', text: 'YAML válido. Prévia atualizada.' }) })

  const download = () => runPreview.mutate(undefined, { onSuccess: (r) => downloadText(r.finalYaml ?? text, fileName) })

  const menuItems: MenuItem[] = [
    { key: 'triggers', label: 'Triggers', icon: <AdoIcon name="LightningBolt" size={14} />, onSelect: () => setTriggersOpen(true) },
    { key: 'validate', label: 'Validar', icon: <AdoIcon name="EyeShow" size={14} />, onSelect: validate },
    { key: 'download', label: 'Baixar YAML completo', icon: <AdoIcon name="Download" size={14} />, onSelect: download }
  ]

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        title="Editar YAML"
        subtitle={filePath || yamlFile}
        breadcrumb={
          <>
            <Link className="hover:text-fg" to={base}>Pipelines</Link>
            {folderLabel(def.data?.path) && (
              <>
                <span>/</span>
                <span>{folderLabel(def.data?.path)}</span>
              </>
            )}
            <span>/</span>
            <Link className="hover:text-fg" to={`${base}/list/${id}`}>{def.data?.name}</Link>
          </>
        }
        actions={
          <>
            <Button icon={<AdoIcon name="EyeShow" size={14} />} loading={runPreview.isPending} disabled={!file.data && !text} onClick={() => runPreview.mutate()}>
              Prévia
            </Button>
            <Button variant="ghost" icon={<AdoIcon name="Undo" size={14} />} disabled={!dirty} onClick={() => setText(original)}>
              Descartar
            </Button>
            <Button variant="primary" icon={<AdoIcon name="Save" className="size-3.5" />} disabled={!dirty || !repoId} onClick={() => setSaveOpen(true)}>
              Salvar
            </Button>
            <Button icon={<AdoIcon name="Play" className="size-3.5" />} disabled={!def.data} onClick={() => (dirty ? setConfirmRunOpen(true) : setRunOpen(true))}>
              Executar
            </Button>
          </>
        }
      />

      <Toolbar variant="command">
        <ToolbarGroup className="mr-2 gap-3">
        <Field label="Branch">
          <Select className="w-48" value={branch} onChange={(e) => setBranch(e.target.value)} disabled={heads.isLoading}>
            {!branchOptions.includes(branch) && branch && <option value={branch}>{branch}</option>}
            {branchOptions.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Caminho do arquivo">
          <Input className="w-64" placeholder={yamlFile} value={path} onChange={(e) => setPath(e.target.value)} />
        </Field>
        </ToolbarGroup>
        <Button icon={<AdoIcon name="Variable" size={14} />} onClick={() => setVarsOpen(true)}>
          Variáveis
        </Button>
        <Button icon={<AdoIcon name="Blocks" size={14} />} variant={assistantOpen ? 'primary' : 'default'} onClick={() => setAssistantOpen((o) => !o)}>
          {assistantOpen ? 'Ocultar assistente' : 'Mostrar assistente'}
        </Button>
        <ToolbarGroup end className="gap-3">
          {dirty && <span className="text-[12px] font-semibold whitespace-nowrap text-progress-ink">Alterações não salvas</span>}
          <MoreMenu items={menuItems} title="Mais ações" />
        </ToolbarGroup>
      </Toolbar>

      {note && (
        <div className="px-6 pt-3">
          <InlineNote kind={note.kind}>
            {note.text}
            {note.link && (
              <Button size="sm" variant="ghost" icon={<AdoIcon name="NavigateExternalInline" size={14} />} onClick={() => openExternal(note.link ?? '')}>
                Abrir pull request
              </Button>
            )}
          </InlineNote>
        </div>
      )}
      {runPreview.isError && (
        <div className="px-6 pt-3">
          <ErrorBox error={runPreview.error} />
        </div>
      )}

      <div className="flex min-h-[480px] flex-1 gap-0">
        <div className="min-w-0 flex-1 border-r border-border">
          {file.isLoading && <Loading label={`Carregando ${filePath}…`} />}
          {file.isError && (
            <div className="p-6">
              <ErrorBox error={`Não foi possível ler ${filePath} na branch ${branch}: ${errorText(file.error)}`} onRetry={() => file.refetch()} />
            </div>
          )}
          {file.data !== undefined && (
            <div className="h-full min-h-[480px]">
              <YamlEditor value={text} onChange={setText} editorRef={editorRef} />
            </div>
          )}
        </div>
        {assistantOpen && (
          <TaskAssistant
            onClose={() => setAssistantOpen(false)}
            onInsert={(snippet) => {
              if (editorRef.current) insertSnippet(editorRef.current, snippet)
              else setText((t) => `${t}\n${snippet}\n`)
            }}
          />
        )}
        {preview !== null && (
          <aside className="flex w-[420px] shrink-0 flex-col bg-surface">
            <Section title="YAML final (prévia)" className="m-3 flex-1 border-0" actions={<Button size="sm" variant="ghost" onClick={() => setPreview(null)}>Fechar</Button>}>
              <div className="h-[calc(100%-32px)] min-h-[440px]">
                <CodeEditor value={preview} readOnly language="yaml" height="100%" />
              </div>
            </Section>
          </aside>
        )}
      </div>

      <VariablesDialog open={varsOpen} onClose={() => setVarsOpen(false)} id={id} def={def.data} />
      <TriggersDialog open={triggersOpen} onClose={() => setTriggersOpen(false)} id={id} def={def.data} />
      <SaveDialog
        open={saveOpen}
        onClose={() => setSaveOpen(false)}
        branch={branch}
        defaultMessage="Atualiza pipeline YAML pelo DevOps Desktop"
        pending={save.isPending}
        error={save.isError ? save.error : null}
        onSave={(opts) => save.mutate(opts)}
      />
      <ConfirmModal
        open={confirmRunOpen}
        title="Executar pipeline"
        message={`Há alterações não salvas. A execução usa o arquivo salvo na branch ${branch}. Executar mesmo assim?`}
        confirmLabel="Executar mesmo assim"
        onClose={() => setConfirmRunOpen(false)}
        onConfirm={() => {
          setConfirmRunOpen(false)
          setRunOpen(true)
        }}
      />
      <RunPipelineModal
        open={runOpen}
        definitionId={id}
        definitionName={def.data?.name ?? ''}
        onClose={() => setRunOpen(false)}
        onStarted={(buildId) => {
          setRunOpen(false)
          navigate(`${base}/run/${buildId}`)
        }}
      />
    </div>
  )
}
