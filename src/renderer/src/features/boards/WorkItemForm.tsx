// Formulário de work item: usado na rota workitems/:id e no SidePanel de qualquer lista/quadro.
// As peças (layout do processo, discussão, links, anexos, menus) ficam em ./formParts.
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AdoIcon } from '@/components/AdoIcon'
import { Bell, BellOff, UserCheck } from 'lucide-react'
import { useMe, isMe, useProject } from '@/lib/context'
import { useTabActive } from '@/tabs/context'
import { ado, openExternal, seg } from '@/lib/api'
import { Button, ExternalButton, IconButton, QueryView, Select, StateLabel, Tabs, TimeAgo, cx } from '@/components/ui'
import { asIdentity, fieldOps, isBlocked, patchWorkItem, typeIcon, useClassification, useStateZones, webItemUrl, wiKey, type Fields, type WorkItem } from './lib'
import { errMsg, fieldFromError, HEADER_FIELDS, isRevisionConflict, useFieldDefs, useProcessLayout, useTypeMeta } from './formParts/meta'
import { DropMenu, SplitButton, type MenuItem } from './formParts/Menu'
import { PeoplePicker } from './formParts/people'
import { TagsEditor, TreePicker } from './formParts/pickers'
import { FallbackDetails, LayoutPageView, type FormCtx } from './formParts/fields'
import { Attachments, History, LinksTab } from './formParts/tabs'
import { CreateBranchDialog } from './formParts/development'
import { NewLinkedItemDialog } from './formParts/related'
import { ChangeTypeDialog, CopyDialog, MoveProjectDialog, TemplatesDialog, followItem, unfollowItem, useFollow } from './formParts/actions'

const PAGE_LABEL: Record<string, string> = { history: 'Histórico', links: 'Links', attachments: 'Anexos' }
const FALLBACK_TABS = [
  { key: 'detalhes', label: 'Detalhes', kind: 'details' },
  { key: 'historico', label: 'Histórico', kind: 'history' },
  { key: 'links', label: 'Links', kind: 'links' },
  { key: 'anexos', label: 'Anexos', kind: 'attachments' }
] as const

type Dlg = 'type' | 'move' | 'copy' | 'templates' | 'branch' | 'linked' | null

/** Busca o item completo (com relações) e monta o editor. */
export function WorkItemForm({
  org,
  project,
  id,
  onOpen,
  onDeleted,
  onClose
}: {
  org: string
  project: string
  id: number
  onOpen?: (id: number) => void
  onDeleted?: () => void
  /** Fecha o formulário depois de "Salvar e fechar"; sem ele usa onDeleted (que nas telas também fecha o painel). */
  onClose?: () => void
}) {
  const q = useQuery({
    queryKey: [...wiKey(org, project), 'item', id],
    enabled: !!id,
    queryFn: () => ado<WorkItem>({ org, path: seg(project) + '/_apis/wit/workitems/' + id, query: { $expand: 'relations' } })
  })
  return (
    <QueryView query={q} emptyTitle="Work item não encontrado">
      {(wi) => <Editor key={wi.rev} org={org} project={project} wi={wi} onOpen={onOpen} onDeleted={onDeleted} onClose={onClose} onRefresh={() => void q.refetch()} />}
    </QueryView>
  )
}

function Editor({
  org,
  project,
  wi,
  onOpen,
  onDeleted,
  onClose,
  onRefresh
}: {
  org: string
  project: string
  wi: WorkItem
  onOpen?: (id: number) => void
  onDeleted?: () => void
  onClose?: () => void
  onRefresh: () => void
}) {
  const qc = useQueryClient()
  const f = wi.fields
  const type: string = f['System.WorkItemType']
  const ico = typeIcon(type)
  const Icon = ico.icon
  const zones = useStateZones(org, project, [type])
  const areas = useClassification(org, project, 'Areas')
  const iters = useClassification(org, project, 'Iterations')
  const meta = useTypeMeta(org, project, type)
  const layout = useProcessLayout(org, project, type)
  const defs = useFieldDefs(org, project)
  const proj = useProject(org, project)
  const [draft, setDraft] = useState<Fields>({})
  const [err, setErr] = useState<string | null>(null)
  const [fieldErr, setFieldErr] = useState<Record<string, string>>({})
  const [conflict, setConflict] = useState(false)
  const [copied, setCopied] = useState(false)
  const [dlg, setDlg] = useState<Dlg>(null)
  const [tab, setTab] = useState('')

  const val = (k: string) => (k in draft ? draft[k] : f[k])
  const set = (k: string, v: unknown) => {
    setDraft((d) => ({ ...d, [k]: v }))
    setFieldErr((e) => (e[k] ? Object.fromEntries(Object.entries(e).filter(([x]) => x !== k)) : e))
  }
  const dirty = Object.keys(fieldOps(draft, f)).length > 0
  const invalidate = () => qc.invalidateQueries({ queryKey: wiKey(org, project) })
  const typeFields = meta.data?.fields ?? []

  const currentState: string = val('System.State') ?? ''
  const origState: string = f['System.State'] ?? ''
  const stateChanged = currentState !== origState
  const stateOptions = useMemo(() => {
    const all = zones.states(type).map((s) => s.name)
    const next = (meta.data?.transitions?.[origState] ?? []).map((t) => t.to)
    const base = next.length ? [...new Set([origState, ...next])] : all
    if (currentState && !base.includes(currentState)) base.unshift(currentState)
    return base
  }, [zones, type, meta.data, origState, currentState])
  const reasonOptions = typeFields.find((t) => t.referenceName === 'System.Reason')?.allowedValues ?? []
  const currentReason: string = val('System.Reason') ?? ''

  const setState = (v: string) =>
    setDraft((d) => {
      const { ['System.Reason']: _r, ['System.State']: _s, ...rest } = d
      return v === origState ? rest : { ...rest, 'System.State': v }
    })

  /** Regras do tipo antes de salvar: obrigatórios, somente leitura e transições. */
  const validate = (): Record<string, string> => {
    const errs: Record<string, string> = {}
    const merged = (k: string) => (k in draft ? draft[k] : f[k])
    for (const t of typeFields) {
      if (!t.alwaysRequired) continue
      const v = merged(t.referenceName)
      if (v === null || v === undefined || v === '' || (typeof v === 'string' && !v.replace(/<[^>]*>/g, '').trim() && defs.data?.[t.referenceName]?.type === 'html')) errs[t.referenceName] = 'Campo obrigatório.'
    }
    if (!String(merged('System.Title') ?? '').trim()) errs['System.Title'] = 'O título é obrigatório.'
    for (const k of Object.keys(draft)) if (defs.data?.[k]?.readOnly && !(k in errs)) errs[k] = 'Campo somente leitura.'
    if (stateChanged) {
      const trans = meta.data?.transitions?.[origState]
      if (trans?.length && !trans.some((t) => t.to === currentState)) errs['System.State'] = 'Transição de "' + origState + '" para "' + currentState + '" não é permitida neste tipo.'
    }
    return errs
  }

  const save = useMutation({
    mutationFn: async (_closeAfter: boolean) => {
      const ops = fieldOps(draft, f)
      if (!ops.length) return null
      return patchWorkItem(org, project, wi.id, [{ op: 'test', path: '/rev', value: wi.rev }, ...ops])
    },
    onSuccess: (_r, closeAfter) => {
      setDraft({})
      setErr(null)
      setFieldErr({})
      setConflict(false)
      invalidate()
      if (closeAfter) (onClose ?? onDeleted)?.()
    },
    onError: (e) => {
      if (isRevisionConflict(e)) {
        setConflict(true)
        setErr(null)
        return
      }
      const m = errMsg(e)
      const ref = fieldFromError(m, defs.data, typeFields)
      if (ref) setFieldErr((x) => ({ ...x, [ref]: m }))
      setErr(m)
    }
  })
  const trySave = (closeAfter: boolean) => {
    if (save.isPending) return
    if (!dirty) {
      if (closeAfter) (onClose ?? onDeleted)?.()
      return
    }
    const errs = validate()
    setFieldErr(errs)
    if (Object.keys(errs).length) {
      setErr('Corrija os campos destacados antes de salvar.')
      return
    }
    setErr(null)
    save.mutate(closeAfter)
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    trySave(false)
  }

  // Atribuir a mim: grava na hora só o responsável
  const me = useMe(org)
  const assignedToMe = isMe(me.data, asIdentity(f['System.AssignedTo']))
  const assignMe = useMutation({
    mutationFn: () => patchWorkItem(org, project, wi.id, [{ op: 'add', path: '/fields/System.AssignedTo', value: me.data!.uniqueName || me.data!.displayName }]),
    onSuccess: () => {
      setDraft((d) => {
        const { ['System.AssignedTo']: _i, ...resto } = d
        return resto
      })
      setErr(null)
      invalidate()
    },
    onError: (e) => setErr(errMsg(e))
  })
  const canAssignMe = !!me.data && !assignedToMe && !assignMe.isPending

  const tabActive = useTabActive()
  useEffect(() => {
    if (!tabActive) return
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'm' && canAssignMe) {
        e.preventDefault()
        assignMe.mutate()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const remove = useMutation({
    mutationFn: () => ado({ org, path: seg(project) + '/_apis/wit/workitems/' + wi.id, method: 'DELETE' }),
    onSuccess: () => {
      invalidate()
      onDeleted?.()
    },
    onError: (e) => setErr(errMsg(e))
  })

  // Seguir
  const follow = useFollow(org, project, wi, me.data?.id)
  const toggleFollow = useMutation({
    mutationFn: async () => {
      if (!me.data) throw new Error('Usuário atual indisponível.')
      if (follow.data) await unfollowItem(org, follow.data.id)
      else await followItem(org, project, wi, me.data.id, proj.data?.id)
    },
    onSuccess: () => {
      setErr(null)
      void follow.refetch()
    },
    onError: (e) => setErr('Não foi possível alterar o acompanhamento: ' + errMsg(e) + ' Use "Abrir no portal" para seguir por lá.')
  })

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(webItemUrl(org, project, wi.id))
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setErr('Não foi possível copiar o link.')
    }
  }
  const refreshAll = () => {
    setConflict(false)
    invalidate()
    onRefresh()
  }
  const sendEmail = () =>
    openExternal('mailto:?subject=' + encodeURIComponent(type + ' ' + wi.id + ': ' + (f['System.Title'] ?? '')) + '&body=' + encodeURIComponent(webItemUrl(org, project, wi.id)))
  const applyTemplate = (fields: Fields) => setDraft((d) => ({ ...d, ...fields }))

  const menu: MenuItem[] = [
    { key: 'linked', label: 'Novo item vinculado', onClick: () => setDlg('linked') },
    { key: 'type', label: 'Mudar tipo', onClick: () => setDlg('type') },
    { key: 'move', label: 'Mover para outro projeto', onClick: () => setDlg('move') },
    { key: 'copy', label: 'Criar cópia', onClick: () => setDlg('copy') },
    { key: 'email', label: 'Enviar por e-mail', onClick: sendEmail },
    { key: 'templates', label: 'Templates', onClick: () => setDlg('templates') },
    { key: 'branch', label: 'Nova branch', onClick: () => setDlg('branch') },
    {
      key: 'delete',
      label: 'Excluir',
      danger: true,
      separatorBefore: true,
      onClick: () => {
        if (window.confirm('Mover o work item #' + wi.id + ' para a lixeira?')) remove.mutate()
      }
    }
  ]

  // Abas: as páginas do layout do processo (Detalhes, Histórico, Links, Anexos e as personalizadas)
  const pages = (layout.data?.pages ?? []).filter((p) => p.visible !== false)
  const tabs = layout.data && pages.length ? pages.map((p) => ({ key: p.id, label: PAGE_LABEL[p.pageType ?? ''] ?? (p.pageType === 'custom' && /^details$/i.test(p.label) ? 'Detalhes' : p.label), kind: p.pageType === 'custom' || !p.pageType ? 'page' : p.pageType })) : FALLBACK_TABS.map((t) => ({ ...t }))
  const active = tabs.find((t) => t.key === tab) ?? tabs[0]!

  const ctx: FormCtx = {
    org,
    project,
    wi,
    type,
    val,
    set,
    defs: defs.data,
    typeFields,
    errors: fieldErr,
    areas: areas.data,
    iters: iters.data,
    me: me.data,
    onOpen,
    onChanged: invalidate
  }

  const commentCount = Number(f['System.CommentCount'] ?? 0)
  const titleErr = fieldErr['System.Title']
  const strip = 'flex min-w-0 flex-col gap-1'

  return (
    <form
      onSubmit={submit}
      onKeyDown={(e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
          e.preventDefault()
          trySave(false)
        } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault()
          trySave(true)
        }
      }}
      className="flex min-h-full flex-col"
    >
      {/* Cabeçalho */}
      <div className="border-b border-border bg-surface px-5 pt-3 pb-3" style={{ borderTop: '3px solid ' + ico.color }}>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <div className="flex min-w-0 flex-1 basis-80 items-center gap-2">
            <Icon className="size-4 shrink-0" style={{ color: ico.color }} aria-label={type} />
            <span className="narrow shrink-0 text-base text-muted">#{wi.id}</span>
            <input
              value={val('System.Title') ?? ''}
              onChange={(e) => set('System.Title', e.target.value)}
              aria-label="Título"
              aria-invalid={!!titleErr}
              className={cx('min-w-0 flex-1 border-0 bg-transparent p-0 text-xl font-semibold tracking-[-0.02em] outline-none focus:underline', titleErr && 'underline decoration-zone-fail')}
            />
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-1">
            <SplitButton
              label="Salvar"
              icon={<AdoIcon name="Save" className="size-3.5" />}
              onMain={() => trySave(false)}
              loading={save.isPending}
              disabled={!dirty}
              items={[{ key: 'close', label: 'Salvar e fechar', onClick: () => trySave(true) }]}
            />
            <Button size="sm" variant="ghost" loading={toggleFollow.isPending} disabled={!me.data} onClick={() => toggleFollow.mutate()} icon={follow.data ? <BellOff className="size-3.5" /> : <Bell className="size-3.5" />}>
              {follow.data ? 'Seguindo' : 'Seguir'}
            </Button>
            <IconButton title="Atualizar" onClick={refreshAll}>
              <AdoIcon name="Refresh" className="size-3.5" />
            </IconButton>
            <IconButton title="Reverter alterações" disabled={!dirty} onClick={() => (setDraft({}), setErr(null), setFieldErr({}))}>
              <AdoIcon name="Undo" className="size-3.5" />
            </IconButton>
            <DropMenu title="Mais ações" trigger={<AdoIcon name="More" className="size-4" />} items={menu} />
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex w-64 min-w-0 items-center gap-1">
            <PeoplePicker org={org} value={asIdentity(val('System.AssignedTo'))} onPick={(v) => set('System.AssignedTo', v)} me={me.data} className="flex-1" />
            {canAssignMe && (
              <IconButton title="Atribuir a mim (Alt+M)" onClick={() => assignMe.mutate()} disabled={assignMe.isPending}>
                <UserCheck className="size-3.5" />
              </IconButton>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              setTab(tabs[0]!.key)
              setTimeout(() => document.getElementById('wi-discussion')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50)
            }}
            className="inline-flex items-center gap-1 text-[12px] text-muted hover:text-fg"
            title="Ir para a discussão"
          >
            <AdoIcon name="Comment" className="size-3.5" />
            <span className="narrow font-semibold">{commentCount}</span> comentários
          </button>
          <TagsEditor org={org} project={project} value={val('System.Tags') ?? ''} onChange={(v) => set('System.Tags', v)} />
          <span className="flex-1" />
          {isBlocked(f) && <StateLabel zone="fail">Bloqueado</StateLabel>}
          <span className="text-[12px] text-muted">
            {type} · Alterado <TimeAgo date={f['System.ChangedDate']} />
          </span>
        </div>

        {/* Campos principais */}
        <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <label className={strip}>
            <span className="text-sm font-semibold">Estado</span>
            <Select value={currentState} aria-invalid={!!fieldErr['System.State']} onChange={(e) => setState(e.target.value)} className="w-full">
              {stateOptions.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
            {fieldErr['System.State'] && <span role="alert" className="text-[12px] text-fail-ink">{fieldErr['System.State']}</span>}
          </label>
          <label className={strip}>
            <span className="text-sm font-semibold">Motivo</span>
            <Select value={stateChanged && !('System.Reason' in draft) ? '' : currentReason} onChange={(e) => (e.target.value ? set('System.Reason', e.target.value) : setDraft((d) => { const { ['System.Reason']: _r, ...rest } = d; return rest }))} className="w-full">
              {(stateChanged || !currentReason) && <option value="">{stateChanged ? 'Padrão da transição' : '—'}</option>}
              {currentReason && !reasonOptions.includes(currentReason) && <option value={currentReason}>{currentReason}</option>}
              {reasonOptions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </Select>
            {fieldErr['System.Reason'] && <span role="alert" className="text-[12px] text-fail-ink">{fieldErr['System.Reason']}</span>}
          </label>
          <div className={strip}>
            <span className="text-sm font-semibold">Área</span>
            <TreePicker label="Área" nodes={areas.data} value={val('System.AreaPath') ?? ''} onChange={(v) => set('System.AreaPath', v)} invalid={!!fieldErr['System.AreaPath']} />
            {fieldErr['System.AreaPath'] && <span role="alert" className="text-[12px] text-fail-ink">{fieldErr['System.AreaPath']}</span>}
          </div>
          <div className={strip}>
            <span className="text-sm font-semibold">Iteração</span>
            <TreePicker label="Iteração" nodes={iters.data} value={val('System.IterationPath') ?? ''} onChange={(v) => set('System.IterationPath', v)} invalid={!!fieldErr['System.IterationPath']} />
            {fieldErr['System.IterationPath'] && <span role="alert" className="text-[12px] text-fail-ink">{fieldErr['System.IterationPath']}</span>}
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px]">
          <Button size="sm" variant="ghost" onClick={copyLink} icon={<AdoIcon name="Copy" className="size-3.5" />}>
            {copied ? 'Link copiado' : 'Copiar link'}
          </Button>
          <ExternalButton url={webItemUrl(org, project, wi.id)} />
          {dirty && <span className="text-progress-ink">Alterações não salvas. Ctrl+S salva; Ctrl+Enter salva e fecha.</span>}
        </div>
        {titleErr && <div role="alert" className="mt-1 text-[12px] text-fail-ink">{titleErr}</div>}
        {conflict && (
          <div role="alert" className="mt-2 flex items-center gap-2 rounded-md bg-tint px-3 py-2 text-sm text-progress-ink">
            <AdoIcon name="Warning" className="size-4 shrink-0" />
            <span className="flex-1">Este item foi alterado por outra pessoa depois que você o abriu. Atualizar recarrega o item e descarta as alterações não salvas.</span>
            <Button size="sm" variant="primary" onClick={refreshAll} icon={<AdoIcon name="Refresh" className="size-3.5" />}>
              Atualizar
            </Button>
          </div>
        )}
        {err && <div role="alert" className="mt-2 rounded-md bg-danger-bg px-3 py-2 text-sm text-fail-ink">{err}</div>}
        {toggleFollow.isError && (
          <div className="mt-1">
            <ExternalButton url={webItemUrl(org, project, wi.id)} label="Abrir no portal" />
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="px-5 pt-1">
          <Tabs tabs={tabs.map((t) => ({ key: t.key, label: t.label }))} value={active.key} onChange={setTab} />
        </div>
        <div className="px-5 py-4">
          {active.kind === 'page' && layout.data && <LayoutPageView ctx={ctx} page={pages.find((p) => p.id === active.key)!} />}
          {active.kind === 'details' && <FallbackDetails ctx={ctx} />}
          {active.kind === 'history' && <History org={org} project={project} id={wi.id} />}
          {active.kind === 'links' && <LinksTab org={org} project={project} wi={wi} onOpen={onOpen} />}
          {active.kind === 'attachments' && <Attachments org={org} project={project} wi={wi} onChanged={invalidate} />}
          {layout.isLoading && active.kind === 'page' && <div className="text-muted">Carregando layout…</div>}
        </div>
      </div>

      {dlg === 'linked' && <NewLinkedItemDialog org={org} project={project} wi={wi} onClose={() => setDlg(null)} onChanged={invalidate} onOpen={onOpen} />}
      {dlg === 'type' && <ChangeTypeDialog org={org} project={project} wi={wi} onClose={() => setDlg(null)} onChanged={invalidate} />}
      {dlg === 'move' && <MoveProjectDialog org={org} project={project} wi={wi} onClose={() => setDlg(null)} onChanged={invalidate} onMoved={onClose ?? onDeleted} />}
      {dlg === 'copy' && <CopyDialog org={org} project={project} wi={wi} defs={defs.data} onClose={() => setDlg(null)} onChanged={invalidate} onOpen={onOpen} />}
      {dlg === 'templates' && <TemplatesDialog org={org} project={project} type={type} onClose={() => setDlg(null)} onApply={applyTemplate} />}
      {dlg === 'branch' && <CreateBranchDialog open onClose={() => setDlg(null)} org={org} project={project} wi={wi} onChanged={invalidate} />}
    </form>
  )
}
