// Assistente "Novo pipeline" em passos, como no portal: 1 Conectar, 2 Selecionar, 3 Configurar, 4 Revisar.
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Button, ErrorBox, Field, Input, Loading, Modal, Select, cx } from '@/components/ui'
import { CodeEditor } from '@/components/CodeEditor'
import { ado, openExternal, seg, webUrl } from '@/lib/api'
import { useScope } from '@/lib/context'
import { errorText } from '../../errors'
import { ZERO_SHA, pipelinesBase, shortRef } from '../../lib'
import type { GitRef } from '../../types'
import { useBuildFolders, useGitRepos, useHeadRefs, useRepoText, useYamlFiles } from './queries'

const STARTER_PATH = 'azure-pipelines.yml'
const STARTER_YAML = `trigger:
- main

pool:
  vmImage: ubuntu-latest

steps:
- script: echo Olá, Azure Pipelines!
  displayName: 'Executar um script simples'
`

const STEPS = ['Conectar', 'Selecionar', 'Configurar', 'Revisar'] as const

/** Origens de código: só o Azure Repos Git é configurado aqui; as demais abrem o portal. */
const SOURCES = [
  { key: 'azure', label: 'Azure Repos Git', hint: 'Repositórios Git do próprio projeto' },
  { key: 'github', label: 'GitHub', hint: 'Abre o portal para conectar' },
  { key: 'bitbucket', label: 'Bitbucket', hint: 'Abre o portal para conectar' },
  { key: 'other', label: 'Outra origem (Subversion, Git externo etc.)', hint: 'Abre o portal para conectar' }
] as const

type Config = 'existing' | 'starter'

export function NewPipelineWizard({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { org, project } = useScope()
  const base = pipelinesBase(org, project)
  const navigate = useNavigate()
  const qc = useQueryClient()

  const [step, setStep] = useState(0)
  const [source, setSource] = useState<string>('azure')
  const [repoId, setRepoId] = useState<string>('')
  const [repoFilter, setRepoFilter] = useState('')
  const [config, setConfig] = useState<Config>('existing')
  const [branch, setBranch] = useState('')
  const [yamlPath, setYamlPath] = useState('')
  const [name, setName] = useState('')
  const [folder, setFolder] = useState('\\')
  const [yaml, setYaml] = useState(STARTER_YAML)
  const [error, setError] = useState<unknown>(null)

  const repos = useGitRepos(org, project)
  const folders = useBuildFolders(org, project)
  const repo = (repos.data ?? []).find((r) => r.id === repoId)
  const heads = useHeadRefs(org, project, repoId || undefined)
  const files = useYamlFiles(org, project, config === 'existing' ? repoId || undefined : undefined, branch || undefined)
  const text = useRepoText(org, project, config === 'existing' ? repoId || undefined : undefined, branch || undefined, yamlPath || undefined)

  // Padrão ao escolher o repositório: branch padrão e nome do pipeline.
  useEffect(() => {
    if (!repo) return
    setBranch(shortRef(repo.defaultBranch) || 'main')
    setName(repo.name)
  }, [repo?.id])

  // Config existente: carrega o conteúdo do YAML escolhido para revisão.
  useEffect(() => {
    if (config === 'existing' && text.data !== undefined) setYaml(text.data)
  }, [config, text.data])

  useEffect(() => {
    if (config === 'starter') setYaml(STARTER_YAML)
  }, [config])

  const visibleRepos = useMemo(() => {
    const q = repoFilter.trim().toLowerCase()
    return (repos.data ?? []).filter((r) => !q || r.name.toLowerCase().includes(q))
  }, [repos.data, repoFilter])

  const canNext =
    step === 0
      ? source === 'azure'
      : step === 1
        ? !!repoId
        : step === 2
          ? !!branch && (config === 'starter' || !!yamlPath)
          : !!name.trim() && !!yaml.trim()

  const reset = () => {
    setStep(0)
    setSource('azure')
    setRepoId('')
    setRepoFilter('')
    setConfig('existing')
    setBranch('')
    setYamlPath('')
    setName('')
    setFolder('\\')
    setYaml(STARTER_YAML)
    setError(null)
  }

  const close = () => {
    reset()
    onClose()
  }

  /** Starter: envia azure-pipelines.yml para a branch escolhida antes de criar o pipeline. */
  const pushStarter = async () => {
    const refs = await ado<{ value: GitRef[] }>({
      org,
      path: `${seg(project)}/_apis/git/repositories/${repoId}/refs`,
      query: { filter: `heads/${branch}` }
    })
    const current = (refs?.value ?? []).find((r) => r.name === `refs/heads/${branch}`)
    await ado({
      org,
      path: `${seg(project)}/_apis/git/repositories/${repoId}/pushes`,
      method: 'POST',
      body: {
        refUpdates: [{ name: `refs/heads/${branch}`, oldObjectId: current?.objectId ?? ZERO_SHA }],
        commits: [
          {
            comment: 'Adiciona azure-pipelines.yml pelo DevOps Desktop',
            changes: [{ changeType: 'add', item: { path: `/${STARTER_PATH}` }, newContent: { content: yaml, contentType: 'rawtext' } }]
          }
        ]
      }
    })
  }

  const save = useMutation({
    mutationFn: async (run: boolean) => {
      if (config === 'starter') await pushStarter()
      const created = await ado<{ id: number }>({
        org,
        path: `${seg(project)}/_apis/pipelines`,
        method: 'POST',
        apiVersion: '7.1',
        body: {
          name: name.trim(),
          folder,
          configuration: {
            type: 'yaml',
            path: config === 'starter' ? `/${STARTER_PATH}` : `/${yamlPath}`,
            repository: { id: repoId, type: 'azureReposGit' }
          }
        }
      })
      let buildId: number | undefined
      if (run) {
        const r = await ado<{ id: number }>({
          org,
          path: `${seg(project)}/_apis/pipelines/${created.id}/runs`,
          method: 'POST',
          apiVersion: '7.1',
          body: {}
        })
        buildId = r.id
      }
      return { id: created.id, buildId }
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: [org, project, 'pipelines'] })
      reset()
      onClose()
      navigate(r.buildId ? `${base}/run/${r.buildId}` : `${base}/list/${r.id}`)
    },
    onError: (e) => setError(e)
  })

  const footer = (
    <>
      <Button onClick={step === 0 ? close : () => setStep((s) => s - 1)} disabled={save.isPending}>
        {step === 0 ? 'Cancelar' : 'Voltar'}
      </Button>
      {step < STEPS.length - 1 ? (
        <Button variant="primary" disabled={!canNext} onClick={() => setStep((s) => s + 1)}>
          Avançar
        </Button>
      ) : (
        <>
          <Button disabled={!canNext} loading={save.isPending && !save.variables} onClick={() => save.mutate(false)}>
            Salvar
          </Button>
          <Button variant="primary" disabled={!canNext} loading={save.isPending && !!save.variables} onClick={() => save.mutate(true)}>
            Salvar e executar
          </Button>
        </>
      )}
    </>
  )

  return (
    <Modal open={open} onClose={close} title="Novo pipeline" width={860} footer={footer}>
      <ol className="mb-4 flex gap-2 text-[12px]" aria-label="Passos">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === step ? 'step' : undefined} className={cx('flex items-center gap-1.5', i === step ? 'font-semibold text-fg' : 'text-muted')}>
            <span className={cx('narrow inline-flex size-5 items-center justify-center rounded-full border', i <= step ? 'border-accent bg-accent text-accent-fg' : 'border-border')}>
              {i + 1}
            </span>
            {s}
            {i < STEPS.length - 1 && <span className="mx-1 text-border">—</span>}
          </li>
        ))}
      </ol>

      {step === 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted">Onde está o seu código?</p>
          {SOURCES.map((s) => (
            <label key={s.key} className={cx('flex cursor-pointer items-center gap-3 rounded-sm border p-3', source === s.key ? 'border-rule-strong bg-surface-2' : 'border-border')}>
              <input type="radio" name="fonte" checked={source === s.key} onChange={() => setSource(s.key)} />
              <span className="flex-1">
                <span className="block font-medium">{s.label}</span>
                <span className="block text-[12px] text-muted">{s.hint}</span>
              </span>
            </label>
          ))}
          {source !== 'azure' && (
            <div>
              <Button variant="ghost" onClick={() => openExternal(webUrl(org, `${seg(project)}/_build`))}>
                Abrir o portal para conectar
              </Button>
            </div>
          )}
        </div>
      )}

      {step === 1 && (
        <div className="flex flex-col gap-3">
          <Input placeholder="Filtrar repositórios" value={repoFilter} onChange={(e) => setRepoFilter(e.target.value)} />
          {repos.isLoading && <Loading label="Carregando repositórios…" />}
          {repos.isError && <ErrorBox error={repos.error} onRetry={() => repos.refetch()} />}
          <ul role="listbox" aria-label="Repositórios" className="max-h-80 divide-y divide-border overflow-auto rounded-sm border border-border">
            {visibleRepos.map((r) => (
              <li key={r.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={r.id === repoId}
                  onClick={() => setRepoId(r.id)}
                  className={cx('flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-surface-2', r.id === repoId && 'bg-surface-2 font-medium')}
                >
                  <span>{r.name}</span>
                  <span className="text-[12px] text-muted">{shortRef(r.defaultBranch)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {step === 2 && (
        <div className="flex flex-col gap-3">
          <label className="flex items-start gap-2 text-sm">
            <input type="radio" name="config" checked={config === 'existing'} onChange={() => setConfig('existing')} className="mt-1" />
            <span>
              <span className="block font-medium">Arquivo YAML do Azure Pipelines existente</span>
              <span className="text-[12px] text-muted">Usa um .yml/.yaml que já está no repositório.</span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="radio" name="config" checked={config === 'starter'} onChange={() => setConfig('starter')} className="mt-1" />
            <span>
              <span className="block font-medium">Starter pipeline</span>
              <span className="text-[12px] text-muted">Cria um azure-pipelines.yml de exemplo na branch escolhida.</span>
            </span>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Branch">
              <Select value={branch} onChange={(e) => setBranch(e.target.value)} className="w-full">
                {!heads.data && <option value={branch}>{branch || 'Carregando…'}</option>}
                {(heads.data ?? []).map((h) => (
                  <option key={h.name} value={shortRef(h.name)}>
                    {shortRef(h.name)}
                  </option>
                ))}
              </Select>
            </Field>
            {config === 'existing' && (
              <Field label="Arquivo YAML">
                {files.isLoading ? (
                  <Loading label="Listando arquivos…" />
                ) : (
                  <Select value={yamlPath} onChange={(e) => setYamlPath(e.target.value)} className="w-full">
                    <option value="">Selecione…</option>
                    {(files.data ?? []).map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            )}
          </div>
          {files.isError && <ErrorBox error={files.error} onRetry={() => files.refetch()} />}
        </div>
      )}

      {step === 3 && (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Nome do pipeline">
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            <Field label="Pasta">
              <Select value={folder} onChange={(e) => setFolder(e.target.value)} className="w-full">
                {['\\', ...(folders.data ?? []).map((f) => f.path)]
                  .filter((p, i, arr) => arr.indexOf(p) === i)
                  .map((p) => (
                    <option key={p} value={p}>
                      {p === '\\' ? '\\ (raiz)' : p}
                    </option>
                  ))}
              </Select>
            </Field>
          </div>
          <p className="text-[12px] text-muted">
            {config === 'starter' ? `O arquivo ${STARTER_PATH} será enviado para a branch ${branch} ao salvar.` : `Arquivo: ${yamlPath} (branch ${branch})`}
          </p>
          {config === 'existing' && text.isLoading ? (
            <Loading label="Carregando YAML…" />
          ) : (
            <div className="h-72 overflow-hidden rounded-sm border border-border">
              <CodeEditor
                value={yaml}
                onChange={config === 'starter' ? setYaml : undefined}
                readOnly={config === 'existing'}
                path={config === 'starter' ? STARTER_PATH : yamlPath}
                height="100%"
              />
            </div>
          )}
          {error ? <ErrorBox error={error} /> : null}
          {save.isError ? <p className="text-sm text-zone-fail">{errorText(save.error)}</p> : null}
        </div>
      )}
    </Modal>
  )
}
