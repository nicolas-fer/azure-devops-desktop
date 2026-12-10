import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ado, adoList, seg } from '@/lib/api'
import { useScope } from '@/lib/context'
import { Badge, Button, Empty, ErrorBox, Field, Input, Loading, Modal, PageHeader, Section, Select, StateLabel, Table, Tabs } from '@/components/ui'
import { FIELD_TYPES, STATE_CATEGORIES, WIT_COLORS, type LayoutControl, type LayoutGroup, type LayoutPage, type WitLayout, type WitRule, type WitState, type WorkProcess } from './types'
import { isSystem } from './types'

const witPath = (processId: string, witRef: string, rest = '') =>
  `_apis/work/processes/${seg(processId)}/workitemtypes/${seg(witRef)}${rest}`

export function WitScreen({ processId, witRef }: { processId: string; witRef: string }) {
  const { org } = useScope()
  const qc = useQueryClient()
  const [tab, setTab] = useState<'layout' | 'states' | 'rules'>('layout')
  const [error, setError] = useState<string | null>(null)
  const [pageOpen, setPageOpen] = useState(false)
  const [groupOpen, setGroupOpen] = useState<LayoutPage | null>(null)
  const [fieldOpen, setFieldOpen] = useState<LayoutGroup | null>(null)
  const [stateOpen, setStateOpen] = useState(false)
  const [ruleOpen, setRuleOpen] = useState(false)
  const [pageName, setPageName] = useState('')
  const [groupName, setGroupName] = useState('')
  const [fieldForm, setFieldForm] = useState({ name: '', type: 'string' })
  const [stateForm, setStateForm] = useState({ name: '', color: '009CCC', stateCategory: 'InProgress' })
  const [ruleForm, setRuleForm] = useState({ name: '', field: 'System.State', value: '', action: 'makeRequired', target: 'System.Title', actionValue: '' })

  const proc = useQuery({
    queryKey: ['os', org, 'process', processId],
    enabled: !!org,
    queryFn: () => ado<WorkProcess>({ org, path: `_apis/work/processes/${seg(processId)}` })
  })
  const locked = isSystem(proc.data)
  const layout = useQuery({
    queryKey: ['os', org, 'wit-layout', processId, witRef],
    enabled: !!org && tab === 'layout',
    queryFn: () => ado<WitLayout>({ org, path: witPath(processId, witRef, '/layout') })
  })
  const states = useQuery({
    queryKey: ['os', org, 'wit-states', processId, witRef],
    enabled: !!org && tab === 'states',
    queryFn: () => adoList<WitState>({ org, path: witPath(processId, witRef, '/states') })
  })
  const rules = useQuery({
    queryKey: ['os', org, 'wit-rules', processId, witRef],
    enabled: !!org && tab === 'rules',
    queryFn: () => adoList<WitRule>({ org, path: witPath(processId, witRef, '/rules') })
  })

  const fail = (e: Error) => setError(e.message)
  const refreshLayout = () => qc.invalidateQueries({ queryKey: ['os', org, 'wit-layout', processId, witRef] })

  const addPage = useMutation({
    mutationFn: () =>
      ado({
        org,
        method: 'POST',
        path: witPath(processId, witRef, '/layout/pages'),
        body: { id: pageName.trim().toLowerCase().replace(/\s+/g, ''), label: pageName.trim(), pageType: 'custom', visible: true, sections: [{ id: 'Section1', groups: [] }] }
      }),
    onSuccess: () => {
      setPageOpen(false)
      setPageName('')
      refreshLayout()
    },
    onError: fail
  })

  const addGroup = useMutation({
    mutationFn: () =>
      ado({
        org,
        method: 'POST',
        path: witPath(processId, witRef, '/layout/groups'),
        body: { id: groupName.trim().toLowerCase().replace(/\s+/g, ''), label: groupName.trim(), visible: true, controls: [] },
        query: groupOpen ? { pageId: groupOpen.id } : undefined
      }),
    onSuccess: () => {
      setGroupOpen(null)
      setGroupName('')
      refreshLayout()
    },
    onError: fail
  })

  const addField = useMutation({
    mutationFn: async () => {
      const referenceName = `Custom.${fieldForm.name.trim().replace(/\s+/g, '')}`
      await ado({
        org,
        method: 'POST',
        path: witPath(processId, witRef, '/fields'),
        body: { referenceName, name: fieldForm.name.trim(), type: fieldForm.type }
      })
      if (!fieldOpen) return
      await ado({
        org,
        method: 'POST',
        path: witPath(processId, witRef, `/layout/groups/${seg(fieldOpen.id)}/controls`),
        body: { id: referenceName, label: fieldForm.name.trim(), controlType: 'FieldControl', visible: true, readOnly: false }
      })
    },
    onSuccess: () => {
      setFieldOpen(null)
      setFieldForm({ name: '', type: 'string' })
      refreshLayout()
    },
    onError: fail
  })

  const patchControl = useMutation({
    mutationFn: (c: { groupId: string; control: LayoutControl; body: Partial<LayoutControl> }) =>
      ado({
        org,
        method: 'PATCH',
        contentType: 'application/json',
        path: witPath(processId, witRef, `/layout/groups/${seg(c.groupId)}/controls/${seg(c.control.id)}`),
        body: { ...c.control, ...c.body }
      }),
    onSuccess: refreshLayout,
    onError: fail
  })

  const addState = useMutation({
    mutationFn: () =>
      ado({
        org,
        method: 'POST',
        path: witPath(processId, witRef, '/states'),
        body: { name: stateForm.name.trim(), color: stateForm.color, stateCategory: stateForm.stateCategory }
      }),
    onSuccess: () => {
      setStateOpen(false)
      qc.invalidateQueries({ queryKey: ['os', org, 'wit-states', processId, witRef] })
    },
    onError: fail
  })

  const hideState = useMutation({
    mutationFn: (s: WitState) =>
      ado({
        org,
        method: 'PATCH',
        contentType: 'application/json',
        path: witPath(processId, witRef, `/states/${seg(s.id ?? s.name)}`),
        body: { ...s, hidden: !s.hidden }
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['os', org, 'wit-states', processId, witRef] }),
    onError: fail
  })

  const addRule = useMutation({
    mutationFn: () =>
      ado({
        org,
        method: 'POST',
        path: witPath(processId, witRef, '/rules'),
        body: {
          name: ruleForm.name.trim(),
          conditions: [{ conditionType: 'when', field: ruleForm.field.trim(), value: ruleForm.value }],
          actions: [{ actionType: ruleForm.action, targetField: ruleForm.target.trim(), value: ruleForm.actionValue || undefined }]
        }
      }),
    onSuccess: () => {
      setRuleOpen(false)
      qc.invalidateQueries({ queryKey: ['os', org, 'wit-rules', processId, witRef] })
    },
    onError: fail
  })

  const pages = layout.data?.pages ?? []

  return (
    <>
      <PageHeader
        variant="entity"
        title={witRef}
        breadcrumb={
          <span className="flex gap-2">
            <Link to="../..">Processos</Link>
            <span>/</span>
            <Link to="..">{proc.data?.name ?? 'Processo'}</Link>
          </span>
        }
        actions={
          locked ? undefined : tab === 'layout' ? (
            <Button variant="primary" onClick={() => setPageOpen(true)}>
              Nova página
            </Button>
          ) : tab === 'states' ? (
            <Button variant="primary" onClick={() => setStateOpen(true)}>
              Novo estado
            </Button>
          ) : (
            <Button variant="primary" onClick={() => setRuleOpen(true)}>
              Nova regra
            </Button>
          )
        }
      >
        <Tabs
          tabs={[
            { key: 'layout', label: 'Layout' },
            { key: 'states', label: 'Estados' },
            { key: 'rules', label: 'Regras' }
          ]}
          value={tab}
          onChange={setTab}
        />
      </PageHeader>
      <div className="flex flex-col gap-4 p-6">
        {error && <ErrorBox error={error} />}
        {locked && <p className="text-[12px] text-muted">Processo do sistema: somente leitura.</p>}
        {tab === 'layout' && (
          <>
            {layout.isLoading && <Loading />}
            {layout.isError && <ErrorBox error={layout.error} onRetry={() => layout.refetch()} />}
            {pages.map((page) => (
              <Section
                key={page.id}
                title={`${page.label ?? page.id}${page.visible === false ? ' (oculta)' : ''}`}
                actions={
                  locked ? undefined : (
                    <Button size="sm" onClick={() => setGroupOpen(page)}>
                      Novo grupo
                    </Button>
                  )
                }
              >
                <div className="flex flex-col gap-3 p-3">
                  {(page.sections ?? []).flatMap((s) => s.groups ?? []).map((group) => (
                    <div key={group.id} className="rounded-sm border border-border">
                      <div className="flex items-center gap-2 border-b border-border px-3 py-1.5">
                        <span className="flex-1 text-sm font-semibold">{group.label ?? group.id}</span>
                        {!locked && (
                          <Button size="sm" onClick={() => setFieldOpen(group)}>
                            Novo campo
                          </Button>
                        )}
                      </div>
                      {(group.controls ?? []).length === 0 ? (
                        <p className="px-3 py-2 text-[12px] text-muted">Nenhum campo neste grupo.</p>
                      ) : (
                        <ul>
                          {(group.controls ?? []).map((control, index, arr) => (
                            <li key={control.id} className="flex items-center gap-2 border-t border-border px-3 py-1.5 text-sm">
                              <span className="flex-1">
                                {control.label ?? control.id}
                                {control.visible === false && <Badge className="ml-2">Oculto</Badge>}
                              </span>
                              {!locked && (
                                <>
                                  <Button size="sm" onClick={() => patchControl.mutate({ groupId: group.id, control, body: { visible: control.visible === false } })}>
                                    {control.visible === false ? 'Mostrar' : 'Ocultar'}
                                  </Button>
                                  <Button
                                    size="sm"
                                    disabled={index === 0}
                                    onClick={() => patchControl.mutate({ groupId: group.id, control, body: { order: (arr[index - 1]?.order ?? index) - 1 } })}
                                  >
                                    Mover
                                  </Button>
                                </>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              </Section>
            ))}
            {layout.data && pages.length === 0 && <Empty title="Nenhuma página no layout" />}
          </>
        )}
        {tab === 'states' && (
          <>
            {states.isLoading && <Loading />}
            {states.isError && <ErrorBox error={states.error} onRetry={() => states.refetch()} />}
            {states.data && (
              <Section title="Estados">
                <Table
                  persistKey="orgSettings.process.states"
                  rows={states.data}
                  rowKey={(s) => s.id ?? s.name}
                  columns={[
                    { key: 'name', header: 'Nome', render: (s) => <span className="font-semibold">{s.name}</span>, sortValue: (s) => s.name },
                    { key: 'cat', header: 'Categoria', render: (s) => <Badge>{STATE_CATEGORIES.find((c) => c.value === s.stateCategory)?.label ?? s.stateCategory}</Badge> },
                    {
                      key: 'color',
                      header: 'Cor',
                      render: (s) => (
                        <span className="inline-flex items-center gap-2">
                          <span className="inline-block size-2.5 rounded-sm" style={{ background: `#${(s.color ?? '888').replace('#', '')}` }} />
                          {s.color ?? '—'}
                        </span>
                      )
                    },
                    {
                      key: 'hidden',
                      header: 'Situação',
                      render: (s) => (s.hidden ? <StateLabel zone="idle">Oculto</StateLabel> : <StateLabel zone="done">Visível</StateLabel>)
                    },
                    {
                      key: 'act',
                      header: '',
                      width: 110,
                      render: (s) =>
                        locked ? null : (
                          <Button size="sm" onClick={() => hideState.mutate(s)}>
                            {s.hidden ? 'Mostrar' : 'Ocultar'}
                          </Button>
                        )
                    }
                  ]}
                />
              </Section>
            )}
          </>
        )}
        {tab === 'rules' && (
          <>
            {rules.isLoading && <Loading />}
            {rules.isError && <ErrorBox error={rules.error} onRetry={() => rules.refetch()} />}
            {rules.data &&
              (rules.data.length === 0 ? (
                <Empty title="Nenhuma regra" />
              ) : (
                <Section title="Regras">
                  <Table
                    persistKey="orgSettings.process.rules"
                    rows={rules.data}
                    rowKey={(r) => r.id ?? r.name ?? 'rule'}
                    columns={[
                      { key: 'name', header: 'Nome', render: (r) => <span className="font-semibold">{r.name ?? 'Regra'}</span> },
                      {
                        key: 'cond',
                        header: 'Condições',
                        render: (r) => <span className="text-muted">{(r.conditions ?? []).map((c) => `${c.conditionType ?? 'quando'} ${c.field ?? ''} ${c.value ?? ''}`).join('; ') || '—'}</span>
                      },
                      {
                        key: 'act',
                        header: 'Ações',
                        render: (r) => <span className="text-muted">{(r.actions ?? []).map((a) => `${a.actionType ?? ''} ${a.targetField ?? ''} ${a.value ?? ''}`).join('; ') || '—'}</span>
                      }
                    ]}
                  />
                </Section>
              ))}
          </>
        )}
      </div>
      <Modal open={pageOpen} onClose={() => setPageOpen(false)} title="Nova página" footer={<><Button onClick={() => setPageOpen(false)}>Cancelar</Button><Button variant="primary" loading={addPage.isPending} disabled={!pageName.trim()} onClick={() => addPage.mutate()}>Criar</Button></>}>
        <Field label="Nome"><Input value={pageName} onChange={(e) => setPageName(e.target.value)} /></Field>
      </Modal>
      <Modal open={!!groupOpen} onClose={() => setGroupOpen(null)} title="Novo grupo" footer={<><Button onClick={() => setGroupOpen(null)}>Cancelar</Button><Button variant="primary" loading={addGroup.isPending} disabled={!groupName.trim()} onClick={() => addGroup.mutate()}>Criar</Button></>}>
        <Field label="Nome"><Input value={groupName} onChange={(e) => setGroupName(e.target.value)} /></Field>
      </Modal>
      <Modal open={!!fieldOpen} onClose={() => setFieldOpen(null)} title="Novo campo" footer={<><Button onClick={() => setFieldOpen(null)}>Cancelar</Button><Button variant="primary" loading={addField.isPending} disabled={!fieldForm.name.trim()} onClick={() => addField.mutate()}>Adicionar ao layout</Button></>}>
        <div className="flex flex-col gap-3">
          <Field label="Nome"><Input value={fieldForm.name} onChange={(e) => setFieldForm({ ...fieldForm, name: e.target.value })} /></Field>
          <Field label="Tipo">
            <Select value={fieldForm.type} onChange={(e) => setFieldForm({ ...fieldForm, type: e.target.value })}>
              {FIELD_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </Select>
          </Field>
        </div>
      </Modal>
      <Modal open={stateOpen} onClose={() => setStateOpen(false)} title="Novo estado" footer={<><Button onClick={() => setStateOpen(false)}>Cancelar</Button><Button variant="primary" loading={addState.isPending} disabled={!stateForm.name.trim()} onClick={() => addState.mutate()}>Criar</Button></>}>
        <div className="flex flex-col gap-3">
          <Field label="Nome"><Input value={stateForm.name} onChange={(e) => setStateForm({ ...stateForm, name: e.target.value })} /></Field>
          <Field label="Categoria">
            <Select value={stateForm.stateCategory} onChange={(e) => setStateForm({ ...stateForm, stateCategory: e.target.value })}>
              {STATE_CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </Select>
          </Field>
          <Field label="Cor">
            <Select value={stateForm.color} onChange={(e) => setStateForm({ ...stateForm, color: e.target.value })}>
              {WIT_COLORS.map((c) => <option key={c} value={c}>#{c}</option>)}
            </Select>
          </Field>
        </div>
      </Modal>
      <Modal open={ruleOpen} onClose={() => setRuleOpen(false)} title="Nova regra" footer={<><Button onClick={() => setRuleOpen(false)}>Cancelar</Button><Button variant="primary" loading={addRule.isPending} disabled={!ruleForm.name.trim()} onClick={() => addRule.mutate()}>Criar</Button></>}>
        <div className="flex flex-col gap-3">
          <Field label="Nome"><Input value={ruleForm.name} onChange={(e) => setRuleForm({ ...ruleForm, name: e.target.value })} /></Field>
          <Field label="Condição: campo"><Input value={ruleForm.field} onChange={(e) => setRuleForm({ ...ruleForm, field: e.target.value })} /></Field>
          <Field label="Condição: valor"><Input value={ruleForm.value} onChange={(e) => setRuleForm({ ...ruleForm, value: e.target.value })} /></Field>
          <Field label="Ação">
            <Select value={ruleForm.action} onChange={(e) => setRuleForm({ ...ruleForm, action: e.target.value })}>
              <option value="makeRequired">Tornar obrigatório</option>
              <option value="makeReadOnly">Tornar somente leitura</option>
              <option value="setValue">Definir valor</option>
              <option value="hideField">Ocultar campo</option>
            </Select>
          </Field>
          <Field label="Campo alvo"><Input value={ruleForm.target} onChange={(e) => setRuleForm({ ...ruleForm, target: e.target.value })} /></Field>
          <Field label="Valor da ação"><Input value={ruleForm.actionValue} onChange={(e) => setRuleForm({ ...ruleForm, actionValue: e.target.value })} /></Field>
        </div>
      </Modal>
    </>
  )
}
