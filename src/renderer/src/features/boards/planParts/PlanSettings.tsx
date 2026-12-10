import { useEffect, useState } from 'react'
import { useNavigate, useParams, Link } from 'react-router-dom'
import { Save } from 'lucide-react'
import { AdoIcon } from '@/components/AdoIcon'
import { useScope, useTeams } from '@/lib/context'
import { Button, ErrorBox, Field, IconButton, Input, Loading, PageHeader, Select, Textarea } from '@/components/ui'
import {
  DEFAULT_CARD_FIELDS,
  PLAN_FIELD_OPTIONS,
  useDeliveryPlan,
  useUpdatePlan,
  type CardStyleRule,
  type DeliveryPlan,
  type PlanCardFields,
  type PlanFilterClause,
  type PlanMarker,
  type TagStyleRule,
  type TeamBacklogMapping
} from './plansApi'
import { CriteriaListEditor, TeamBacklogListEditor } from './PlanModals'

type SectionKey = 'geral' | 'times' | 'criterios' | 'marcadores' | 'campos' | 'estilos' | 'tags'

const SECTIONS: { key: SectionKey; label: string }[] = [
  { key: 'geral', label: 'Visão geral' },
  { key: 'times', label: 'Times' },
  { key: 'criterios', label: 'Critérios de campo' },
  { key: 'marcadores', label: 'Marcadores' },
  { key: 'campos', label: 'Campos dos cartões' },
  { key: 'estilos', label: 'Estilos' },
  { key: 'tags', label: 'Cores de tag' }
]

export function PlanSettingsView() {
  const { org, project } = useScope()
  const { planId } = useParams()
  const navigate = useNavigate()
  const teams = useTeams(org, project)
  const planQ = useDeliveryPlan(org, project, planId)
  const update = useUpdatePlan(org, project)

  const [section, setSection] = useState<SectionKey>('geral')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [mappings, setMappings] = useState<TeamBacklogMapping[]>([])
  const [criteria, setCriteria] = useState<PlanFilterClause[]>([])
  const [markers, setMarkers] = useState<PlanMarker[]>([])
  const [cardFields, setCardFields] = useState<PlanCardFields>(DEFAULT_CARD_FIELDS)
  const [styles, setStyles] = useState<CardStyleRule[]>([])
  const [tagColors, setTagColors] = useState<TagStyleRule[]>([])

  useEffect(() => {
    const p: DeliveryPlan | undefined = planQ.data
    if (!p) return
    setName(p.name ?? '')
    setDescription(p.description ?? '')
    setMappings(p.properties?.teamBacklogMappings ?? [])
    setCriteria(p.properties?.criteria ?? [])
    setMarkers(p.properties?.markers ?? [])
    setCardFields({ ...DEFAULT_CARD_FIELDS, ...(p.properties?.cardSettings?.fields ?? {}) })
    setStyles(p.properties?.cardStyleSettings ?? [])
    setTagColors(p.properties?.tagStyleSettings ?? [])
  }, [planQ.data])

  const save = () => {
    const p = planQ.data
    if (!p || !name.trim()) return
    update.mutate(
      {
        id: p.id,
        revision: p.revision ?? 1,
        name: name.trim(),
        description: description.trim(),
        properties: {
          ...p.properties,
          teamBacklogMappings: mappings,
          criteria: criteria.filter((c) => c.value.trim() !== ''),
          markers: markers.filter((m) => m.date && m.label.trim()),
          cardSettings: { fields: cardFields },
          cardStyleSettings: styles,
          tagStyleSettings: tagColors.filter((t) => t.name.trim())
        }
      },
      {
        onSuccess: () => navigate(`../${p.id}`)
      }
    )
  }

  if (planQ.isLoading) return <Loading label="Carregando configurações…" />
  if (planQ.isError) return <ErrorBox error={planQ.error} onRetry={() => planQ.refetch()} />
  if (!planQ.data) return null

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        breadcrumb={
          <>
            <Link to="../" className="hover:underline">
              Delivery Plans
            </Link>
            <span>/</span>
            <Link to={`../${planQ.data.id}`} className="hover:underline">
              {planQ.data.name}
            </Link>
            <span>/</span>
            <span>Configurações</span>
          </>
        }
        title="Configurações do plano"
        actions={
          <>
            <Button onClick={() => navigate(`../${planQ.data!.id}`)}>Cancelar</Button>
            <Button variant="primary" icon={<AdoIcon name="Save" size={14} />} loading={update.isPending} onClick={save} disabled={!name.trim()}>
              Salvar
            </Button>
          </>
        }
      />

      {update.isError && <ErrorBox error={update.error} />}

      <div className="flex min-h-0 flex-1">
        <aside className="w-56 shrink-0 border-r border-border bg-surface py-2">
          {SECTIONS.map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => setSection(s.key)}
              className={`flex w-full items-center border-l-[3px] px-4 py-2 text-left text-sm transition-colors hover:bg-surface-2 ${
                section === s.key ? 'border-accent bg-surface-2 font-semibold text-fg' : 'border-transparent text-muted'
              }`}
            >
              {s.label}
            </button>
          ))}
        </aside>

        <div className="flex-1 overflow-auto p-6">
          <div className="max-w-2xl">
            {section === 'geral' && (
              <div className="flex flex-col gap-4">
                <h2 className="narrow text-lg font-semibold">Visão geral</h2>
                <Field label="Nome">
                  <Input value={name} onChange={(e) => setName(e.target.value)} required />
                </Field>
                <Field label="Descrição">
                  <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
                </Field>
              </div>
            )}

            {section === 'times' && (
              <div className="flex flex-col gap-4">
                <h2 className="narrow text-lg font-semibold">Times</h2>
                <p className="text-sm text-muted">Configure os times, níveis de backlog e a ordem das faixas exibidas no plano.</p>
                <TeamBacklogListEditor
                  org={org}
                  project={project}
                  teams={teams.data ?? []}
                  value={mappings}
                  onChange={setMappings}
                  allowReorder
                />
              </div>
            )}

            {section === 'criterios' && (
              <div className="flex flex-col gap-4">
                <h2 className="narrow text-lg font-semibold">Critérios de campo</h2>
                <p className="text-sm text-muted">Filtre os work items exibidos em todos os times deste plano.</p>
                <CriteriaListEditor value={criteria} onChange={setCriteria} />
              </div>
            )}

            {section === 'marcadores' && (
              <div className="flex flex-col gap-4">
                <h2 className="narrow text-lg font-semibold">Marcadores</h2>
                <p className="text-sm text-muted">Adicione datas importantes como linhas verticais na linha do tempo.</p>
                <div className="flex flex-col gap-2">
                  {markers.map((m, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <Input
                        type="date"
                        value={m.date.slice(0, 10)}
                        onChange={(e) => setMarkers(markers.map((row, idx) => (idx === i ? { ...row, date: e.target.value } : row)))}
                        className="w-40"
                      />
                      <Input
                        value={m.label}
                        onChange={(e) => setMarkers(markers.map((row, idx) => (idx === i ? { ...row, label: e.target.value } : row)))}
                        placeholder="Rótulo do marcador"
                        className="flex-1"
                      />
                      <input
                        type="color"
                        value={m.color || '#2f6fde'}
                        onChange={(e) => setMarkers(markers.map((row, idx) => (idx === i ? { ...row, color: e.target.value } : row)))}
                        className="h-7 w-9 cursor-pointer rounded-sm border border-border bg-surface p-0.5"
                        title="Cor do marcador"
                      />
                      <IconButton title="Remover marcador" onClick={() => setMarkers(markers.filter((_, idx) => idx !== i))}>
                        <AdoIcon name="Delete" size={14} />
                      </IconButton>
                    </div>
                  ))}
                  <div>
                    <Button
                      size="sm"
                      icon={<AdoIcon name="CalculatorAddition" size={14} />}
                      onClick={() =>
                        setMarkers([
                          ...markers,
                          { date: new Date().toISOString().slice(0, 10), label: 'Marco', color: '#2f6fde' }
                        ])
                      }
                    >
                      Adicionar marcador
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {section === 'campos' && (
              <div className="flex flex-col gap-4">
                <h2 className="narrow text-lg font-semibold">Campos dos cartões</h2>
                <div className="flex flex-col gap-2 rounded-md bg-surface p-3 shadow-sm">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={cardFields.showId !== false}
                      onChange={(e) => setCardFields({ ...cardFields, showId: e.target.checked })}
                    />
                    Mostrar ID
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={cardFields.showAssignedTo !== false}
                      onChange={(e) => setCardFields({ ...cardFields, showAssignedTo: e.target.checked })}
                    />
                    Mostrar Atribuído a
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={cardFields.showState !== false}
                      onChange={(e) => setCardFields({ ...cardFields, showState: e.target.checked })}
                    />
                    Mostrar Estado
                  </label>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={cardFields.showTags !== false}
                      onChange={(e) => setCardFields({ ...cardFields, showTags: e.target.checked })}
                    />
                    Mostrar Tags
                  </label>
                </div>

                {cardFields.showAssignedTo !== false && (
                  <Field label="Formato de Atribuído a">
                    <Select
                      value={cardFields.assignedToDisplayFormat ?? 'avatarAndFullName'}
                      onChange={(e) =>
                        setCardFields({
                          ...cardFields,
                          assignedToDisplayFormat: e.target.value as PlanCardFields['assignedToDisplayFormat']
                        })
                      }
                    >
                      <option value="avatarAndFullName">Avatar e nome completo</option>
                      <option value="fullName">Somente nome completo</option>
                      <option value="avatarOnly">Somente avatar</option>
                    </Select>
                  </Field>
                )}

                <Field label="Campos adicionais">
                  <div className="flex flex-col gap-2">
                    {(cardFields.additionalFields ?? []).map((af, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <Select
                          value={af.referenceName}
                          onChange={(e) => {
                            const found = PLAN_FIELD_OPTIONS.find((f) => f.referenceName === e.target.value)
                            const next = [...(cardFields.additionalFields ?? [])]
                            next[i] = { ...af, referenceName: e.target.value, displayName: found?.label ?? e.target.value }
                            setCardFields({ ...cardFields, additionalFields: next })
                          }}
                          className="flex-1"
                        >
                          {PLAN_FIELD_OPTIONS.map((f) => (
                            <option key={f.referenceName} value={f.referenceName}>
                              {f.label}
                            </option>
                          ))}
                        </Select>
                        <IconButton
                          title="Remover campo"
                          onClick={() =>
                            setCardFields({
                              ...cardFields,
                              additionalFields: (cardFields.additionalFields ?? []).filter((_, idx) => idx !== i)
                            })
                          }
                        >
                          <AdoIcon name="Delete" size={14} />
                        </IconButton>
                      </div>
                    ))}
                    <div>
                      <Button
                        size="sm"
                        icon={<AdoIcon name="CalculatorAddition" size={14} />}
                        onClick={() =>
                          setCardFields({
                            ...cardFields,
                            additionalFields: [
                              ...(cardFields.additionalFields ?? []),
                              { referenceName: 'Microsoft.VSTS.Common.Priority', displayName: 'Prioridade' }
                            ]
                          })
                        }
                      >
                        Adicionar campo
                      </Button>
                    </div>
                  </div>
                </Field>
              </div>
            )}

            {section === 'estilos' && (
              <div className="flex flex-col gap-4">
                <h2 className="narrow text-lg font-semibold">Estilos</h2>
                <p className="text-sm text-muted">Destaque cartões na linha do tempo quando atenderem às regras abaixo.</p>
                <div className="flex flex-col gap-3">
                  {styles.map((st, i) => (
                    <div key={i} className="flex flex-col gap-3 rounded-md bg-surface p-3 shadow-sm">
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={st.isEnabled}
                          onChange={(e) => setStyles(styles.map((r, idx) => (idx === i ? { ...r, isEnabled: e.target.checked } : r)))}
                          title="Ativar regra"
                        />
                        <Input
                          value={st.name}
                          onChange={(e) => setStyles(styles.map((r, idx) => (idx === i ? { ...r, name: e.target.value } : r)))}
                          placeholder="Nome da regra"
                          className="flex-1"
                        />
                        <input
                          type="color"
                          value={st.settings?.['background-color'] ?? '#eef0ec'}
                          onChange={(e) =>
                            setStyles(
                              styles.map((r, idx) =>
                                idx === i ? { ...r, settings: { ...r.settings, 'background-color': e.target.value } } : r
                              )
                            )
                          }
                          className="h-7 w-9 cursor-pointer rounded-sm border border-border bg-surface p-0.5"
                          title="Cor de fundo do cartão"
                        />
                        <IconButton title="Remover estilo" onClick={() => setStyles(styles.filter((_, idx) => idx !== i))}>
                          <AdoIcon name="Delete" size={14} />
                        </IconButton>
                      </div>
                      <CriteriaListEditor
                        value={st.clauses ?? []}
                        onChange={(clauses) => setStyles(styles.map((r, idx) => (idx === i ? { ...r, clauses } : r)))}
                      />
                    </div>
                  ))}
                  <div>
                    <Button
                      size="sm"
                      icon={<AdoIcon name="CalculatorAddition" size={14} />}
                      onClick={() =>
                        setStyles([
                          ...styles,
                          {
                            name: `Regra ${styles.length + 1}`,
                            isEnabled: true,
                            settings: { 'background-color': '#fef3c7' },
                            clauses: [{ fieldName: 'System.State', operator: '=', value: '' }]
                          }
                        ])
                      }
                    >
                      Adicionar estilo
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {section === 'tags' && (
              <div className="flex flex-col gap-4">
                <h2 className="narrow text-lg font-semibold">Cores de tag</h2>
                <p className="text-sm text-muted">Defina cores específicas para tags exibidas nos cartões.</p>
                <div className="flex flex-col gap-2">
                  {tagColors.map((t, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={t.isEnabled}
                        onChange={(e) =>
                          setTagColors(tagColors.map((r, idx) => (idx === i ? { ...r, isEnabled: e.target.checked } : r)))
                        }
                        title="Ativar cor"
                      />
                      <Input
                        value={t.name}
                        onChange={(e) =>
                          setTagColors(tagColors.map((r, idx) => (idx === i ? { ...r, name: e.target.value } : r)))
                        }
                        placeholder="Nome da tag"
                        className="flex-1"
                      />
                      <input
                        type="color"
                        value={t.settings?.['background-color'] ?? '#2f6fde'}
                        onChange={(e) =>
                          setTagColors(
                            tagColors.map((r, idx) =>
                              idx === i ? { ...r, settings: { ...r.settings, 'background-color': e.target.value } } : r
                            )
                          )
                        }
                        className="h-7 w-9 cursor-pointer rounded-sm border border-border bg-surface p-0.5"
                        title="Cor da tag"
                      />
                      <IconButton title="Remover cor de tag" onClick={() => setTagColors(tagColors.filter((_, idx) => idx !== i))}>
                        <AdoIcon name="Delete" size={14} />
                      </IconButton>
                    </div>
                  ))}
                  <div>
                    <Button
                      size="sm"
                      icon={<AdoIcon name="CalculatorAddition" size={14} />}
                      onClick={() =>
                        setTagColors([...tagColors, { name: '', isEnabled: true, settings: { 'background-color': '#2f6fde' } }])
                      }
                    >
                      Adicionar cor de tag
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
