// Criação de pull request, como no portal: origem e destino com busca e inversão, avisos (PR ativa para o par,
// sem diferenças), título e descrição pré-preenchidos (commits e template do repositório), revisores
// obrigatórios/opcionais, work items, tags, botão dividido Criar / Criar como rascunho e abas Arquivos e Commits.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeftRight, ChevronDown, ListPlus } from 'lucide-react'
import { Button, Empty, ErrorBox, ExternalButton, Field, IconButton, Input, Loading, PageHeader, Section, cx } from '@/components/ui'
import { seg, webUrl } from '@/lib/api'
import { useScope } from '@/lib/context'
import { RepoGate, RepoSwitcher, useRefs, useReposBase } from './repoParts'
import { firstLine, shortRef, useRepoMutation, type GitCommit, type GitRepo } from './repoApi'
import { BranchCombo } from './prListParts/BranchCombo'
import { CreateTabs } from './prListParts/CreateTabs'
import { DESCRIPTION_MAX, MarkdownEditor } from './prListParts/MarkdownEditor'
import { PeoplePicker, type PickedReviewer } from './prListParts/PeoplePicker'
import { TagsInput } from './prListParts/TagsInput'
import { WorkItemPicker, type PickedWorkItem } from './prListParts/WorkItemPicker'
import { createPullRequest, useActivePrForPair, usePrPreview, usePrTemplate } from './prListParts/prCreateQueries'

export function PrCreateScreen() {
  return <RepoGate>{(repo) => <PrCreateView repo={repo} />}</RepoGate>
}

const titleFromBranch = (b: string) => {
  const t = (b.split('/').pop() ?? b).replace(/[-_]+/g, ' ').trim()
  return t ? t[0]!.toUpperCase() + t.slice(1) : b
}

const bullets = (commits: GitCommit[]) =>
  [...commits]
    .reverse()
    .map((c) => `- ${firstLine(c.comment)}`)
    .join('\n')

export function PrCreateView({ repo }: { repo: GitRepo }) {
  const { org, project } = useScope()
  const base = useReposBase()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const heads = useRefs(org, project, repo.name, 'heads')
  const branches = useMemo(() => (heads.data ?? []).map((r) => shortRef(r.name)).sort((a, b) => a.localeCompare(b)), [heads.data])
  const defaultBranch = repo.defaultBranch ? shortRef(repo.defaultBranch) : ''

  const [source, setSource] = useState(params.get('source') ?? '')
  const [target, setTarget] = useState(params.get('target') ?? defaultBranch)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [titleTouched, setTitleTouched] = useState(false)
  const [descTouched, setDescTouched] = useState(false)
  const [reviewers, setReviewers] = useState<PickedReviewer[]>([])
  const [workItems, setWorkItems] = useState<PickedWorkItem[]>([])
  const [tags, setTags] = useState<string[]>([])
  const [menu, setMenu] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!target && defaultBranch) setTarget(defaultBranch)
  }, [defaultBranch, target])

  const { diff, commits } = usePrPreview(org, project, repo.name, source, target)
  const pair = useActivePrForPair(org, project, repo.name, source, target)
  const template = usePrTemplate(org, project, repo.name, target)
  const commitList = commits.data ?? []
  const changes = diff.data?.changes ?? []
  const same = !!source && source === target
  const noDiff = !!source && !!target && !same && diff.isSuccess && changes.length === 0 && (diff.data?.aheadCount ?? 0) === 0

  // Nova origem/destino: o preenchimento automático volta a valer.
  useEffect(() => {
    setTitleTouched(false)
    setDescTouched(false)
  }, [source, target])

  useEffect(() => {
    if (!source || !target || same || !commits.isSuccess) return
    if (!titleTouched) {
      const first = commitList.length === 1 ? firstLine(commitList[0]!.comment) : ''
      setTitle(first || titleFromBranch(source))
    }
    if (!descTouched && !template.isLoading) {
      if (template.data) setDescription(template.data.text.slice(0, DESCRIPTION_MAX))
      else if (commitList.length === 1) setDescription(commitList[0]!.comment.split('\n').slice(1).join('\n').trim().slice(0, DESCRIPTION_MAX))
      else setDescription(bullets(commitList).slice(0, DESCRIPTION_MAX))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, target, commits.data, template.data, template.isLoading])

  useEffect(() => {
    if (!menu) return
    const close = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenu(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [menu])

  const create = useRepoMutation(org, project, (isDraft: boolean) =>
    createPullRequest(org, project, repo, {
      source,
      target,
      title,
      description,
      isDraft,
      reviewers: reviewers.map((r) => ({ id: r.id, isRequired: r.isRequired })),
      workItems: workItems.map((w) => w.id),
      tags
    })
  )

  const addCommitMessages = () => {
    const lines = bullets(commitList)
    if (!lines) return
    const missing = lines.split('\n').filter((l) => !description.includes(l))
    if (!missing.length) return
    setDescTouched(true)
    setDescription((d) => (d.trim() ? d.replace(/\s+$/, '') + '\n\n' : '') + missing.join('\n'))
  }

  const blocked = !source || !target || same || noDiff || !!pair.data || !title.trim() || create.isPending
  const submit = (draft: boolean) => {
    setMenu(false)
    create.mutate(draft, { onSuccess: (pr) => navigate(`${base}/pullrequest/${seg(repo.name)}/${pr.pullRequestId}`) })
  }

  return (
    <div className="flex h-full min-h-0 flex-col overflow-auto">
      <PageHeader
        title="Nova pull request"
        subtitle={repo.name}
        actions={
          <>
            <RepoSwitcher screen="pullrequests" repo={repo} />
            <ExternalButton url={webUrl(org, `${seg(project)}/_git/${seg(repo.name)}/pullrequestcreate${source ? `?sourceRef=${encodeURIComponent(source)}&targetRef=${encodeURIComponent(target)}` : ''}`)} />
          </>
        }
      />
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-6 py-4">
        {heads.isLoading && <Loading label="Carregando branches…" />}
        {heads.isError && <ErrorBox error={heads.error} onRetry={() => heads.refetch()} />}
        {heads.isSuccess && branches.length === 0 && <Empty title="Repositório sem branches">Envie um commit para criar a primeira branch.</Empty>}

        <div className="flex items-end gap-2">
          <BranchCombo label="Origem" value={source} onChange={setSource} options={branches} placeholder="Escolher branch de origem" />
          <IconButton
            title="Inverter origem e destino"
            className="mb-0.5 border border-border"
            onClick={() => {
              setSource(target)
              setTarget(source)
            }}
          >
            <ArrowLeftRight className="size-4" />
          </IconButton>
          <BranchCombo label="Destino" value={target} onChange={setTarget} options={branches} placeholder="Escolher branch de destino" />
        </div>

        {same && <ErrorBox error={new Error('Origem e destino são a mesma branch.')} copy={{ title: 'Escolha branches diferentes', hint: 'A pull request precisa de uma origem diferente do destino.' }} />}
        {pair.data && (
          <div role="alert" className="flex items-center gap-3 rounded-sm border border-progress-ink/40 bg-surface px-3 py-2 text-sm">
            <span className="min-w-0 flex-1">
              Já existe uma pull request ativa para estas branches: <span className="font-semibold">!{pair.data.pullRequestId} {pair.data.title}</span>
            </span>
            <Button size="sm" onClick={() => navigate(`${base}/pullrequest/${seg(repo.name)}/${pair.data!.pullRequestId}`)}>
              Abrir
            </Button>
          </div>
        )}
        {noDiff && (
          <div role="alert" className="rounded-sm border border-border bg-surface-2 px-3 py-2 text-sm">
            Não há diferenças entre <span className="font-mono">{source}</span> e <span className="font-mono">{target}</span>. Não é possível criar a pull request.
          </div>
        )}

        <Section title="Detalhes">
          <div className="flex flex-col gap-3 p-3">
            <Field label="Título">
              <Input
                maxLength={400}
                placeholder="Título (obrigatório)"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value)
                  setTitleTouched(true)
                }}
              />
            </Field>
            <Field
              label="Descrição"
              hint={template.data && !descTouched ? `Preenchida pelo template do repositório (${template.data.path}).` : undefined}
            >
              <div className="flex flex-col gap-1">
                <MarkdownEditor
                  value={description}
                  onChange={(v) => {
                    setDescription(v)
                    setDescTouched(true)
                  }}
                />
                <div>
                  <Button size="sm" variant="ghost" icon={<ListPlus className="size-3.5" />} disabled={commitList.length === 0} onClick={addCommitMessages}>
                    Adicionar mensagens de commit
                  </Button>
                </div>
              </div>
            </Field>
          </div>
        </Section>

        <div className="grid gap-4 md:grid-cols-3">
          <Section title="Revisores">
            <div className="p-3">
              <PeoplePicker org={org} project={project} value={reviewers} onChange={setReviewers} />
              <p className="mt-2 text-[12px] text-muted">Revisores padrão das políticas da branch são adicionados pelo Azure DevOps ao criar.</p>
            </div>
          </Section>
          <Section title="Work items">
            <div className="p-3">
              <WorkItemPicker org={org} project={project} value={workItems} onChange={setWorkItems} />
            </div>
          </Section>
          <Section title="Tags">
            <div className="p-3">
              <TagsInput value={tags} onChange={setTags} />
            </div>
          </Section>
        </div>

        {create.isError && <ErrorBox error={create.error} className="mx-0 my-0" />}
        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" onClick={() => navigate(`${base}/pullrequests/${seg(repo.name)}`)}>
            Cancelar
          </Button>
          <div ref={menuRef} className="relative inline-flex">
            <Button variant="primary" className="rounded-r-none" disabled={blocked} loading={create.isPending} onClick={() => submit(false)}>
              Criar
            </Button>
            <Button variant="primary" aria-label="Mais opções de criação" aria-haspopup="menu" aria-expanded={menu} className={cx('rounded-l-none border-l-white/30 px-1.5')} disabled={blocked} onClick={() => setMenu((m) => !m)}>
              <ChevronDown className="size-3.5" />
            </Button>
            {menu && (
              <div role="menu" className="absolute right-0 bottom-full z-30 mb-1 min-w-48 rounded-sm border border-border bg-surface p-1 shadow-md">
                <button type="button" role="menuitem" className="block w-full rounded-sm px-2 py-1.5 text-left text-sm hover:bg-surface-2" onClick={() => submit(true)}>
                  Criar como rascunho
                </button>
              </div>
            )}
          </div>
        </div>

        <CreateTabs
          org={org}
          project={project}
          repo={repo.name}
          source={source}
          target={target}
          changes={changes}
          commits={commitList}
          loading={!!source && !same && (diff.isLoading || commits.isLoading)}
        />
        {(diff.isError || commits.isError) && <ErrorBox error={diff.error ?? commits.error} className="mx-0" />}
      </div>
    </div>
  )
}
