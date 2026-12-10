import { AdoIcon } from '@/components/AdoIcon'
import { useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ado, seg } from '@/lib/api'
import { Button, ErrorBox, Field, IconButton, Input, Modal, Select } from '@/components/ui'
import { errMsg } from '../shared'

export interface NotificationEventField {
  id: string
  name: string
  type?: string
}

export interface NotificationEventType {
  id: string
  name: string
  category?: { id: string; name: string }
  fields?: Record<string, NotificationEventField>
}

export interface FilterClause {
  logicalOperator: string
  fieldName: string
  operator: string
  value: string
  index?: number
}

export interface SubscriptionDto {
  id: string
  description?: string
  status: string
  modifiedDate?: string
  subscriber?: { displayName: string; id: string; uniqueName?: string }
  scope?: { id?: string; name?: string; type?: string }
  channel?: { type?: string; address?: string }
  filter?: {
    type?: string
    eventType?: string
    criteria?: { clauses?: FilterClause[] }
  }
}

type Step = 1 | 2 | 3 | 4

export function NotificationWizard({
  open,
  org,
  projectId,
  eventTypes,
  editing,
  onClose
}: {
  open: boolean
  org: string
  projectId: string
  eventTypes: NotificationEventType[]
  editing?: SubscriptionDto | null
  onClose: () => void
}) {
  const qc = useQueryClient()
  const isEdit = !!editing

  const categories = useMemo(() => {
    const map = new Map<string, string>()
    for (const et of eventTypes) {
      if (et.category?.id) map.set(et.category.id, et.category.name || et.category.id)
    }
    return Array.from(map.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  }, [eventTypes])

  const initialEventType = editing?.filter?.eventType ?? eventTypes[0]?.id ?? ''
  const initialCat = eventTypes.find((e) => e.id === initialEventType)?.category?.id ?? categories[0]?.id ?? ''

  const [step, setStep] = useState<Step>(isEdit ? 3 : 1)
  const [categoryId, setCategoryId] = useState(initialCat)
  const [eventTypeId, setEventTypeId] = useState(initialEventType)
  const [description, setDescription] = useState(editing?.description ?? '')
  const [clauses, setClauses] = useState<FilterClause[]>(
    editing?.filter?.criteria?.clauses?.length
      ? editing.filter.criteria.clauses
      : []
  )
  const [channelType, setChannelType] = useState(editing?.channel?.type ?? 'User')
  const [channelAddress, setChannelAddress] = useState(editing?.channel?.address ?? '')
  const [error, setError] = useState<string | null>(null)

  const categoryEvents = useMemo(
    () => eventTypes.filter((e) => !categoryId || e.category?.id === categoryId),
    [eventTypes, categoryId]
  )

  const selectedEvent = eventTypes.find((e) => e.id === eventTypeId) ?? categoryEvents[0]
  const fieldOptions = useMemo(() => Object.values(selectedEvent?.fields ?? {}), [selectedEvent])

  const save = useMutation({
    mutationFn: () => {
      const normalizedClauses = clauses
        .filter((c) => c.fieldName.trim())
        .map((c, idx) => ({
          logicalOperator: idx === 0 ? '' : c.logicalOperator || 'And',
          fieldName: c.fieldName.trim(),
          operator: c.operator || '=',
          value: c.value,
          index: idx + 1
        }))

      const channel =
        channelType === 'EmailHtml' || channelType === 'EmailPlaintext' || channelType === 'Soap'
          ? { type: channelType, address: channelAddress.trim() }
          : { type: 'User' }

      if (isEdit && editing) {
        return ado({
          org,
          method: 'PATCH',
          path: `_apis/notification/subscriptions/${seg(editing.id)}`,
          body: {
            description: description.trim() || selectedEvent?.name || 'Assinatura',
            channel,
            filter: {
              type: editing.filter?.type ?? 'Expression',
              eventType: selectedEvent?.id ?? eventTypeId,
              criteria: normalizedClauses.length ? { clauses: normalizedClauses } : undefined
            }
          }
        })
      }

      return ado({
        org,
        method: 'POST',
        path: '_apis/notification/subscriptions',
        body: {
          description: description.trim() || selectedEvent?.name || 'Assinatura',
          scope: { id: projectId, type: 'project' },
          channel,
          filter: {
            type: 'Expression',
            eventType: selectedEvent?.id ?? eventTypeId,
            criteria: normalizedClauses.length ? { clauses: normalizedClauses } : undefined
          }
        }
      })
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['ps', org, 'subscriptions'] })
      onClose()
    },
    onError: (e) => setError(errMsg(e))
  })

  const selectCategory = (id: string) => {
    setCategoryId(id)
    const first = eventTypes.find((e) => e.category?.id === id)
    if (first) setEventTypeId(first.id)
  }

  const stepLabels: Record<Step, string> = {
    1: '1. Categoria',
    2: '2. Modelo',
    3: '3. Critérios de filtro',
    4: '4. Entrega'
  }

  return (
    <Modal
      open={open}
      onClose={() => !save.isPending && onClose()}
      title={isEdit ? 'Editar assinatura' : 'Nova assinatura de notificação'}
      width={620}
      footer={
        <>
          <Button onClick={onClose} disabled={save.isPending}>
            Cancelar
          </Button>
          <div className="flex-1" />
          {step > (isEdit ? 3 : 1) && (
            <Button onClick={() => setStep((s) => (s - 1) as Step)} disabled={save.isPending}>
              Voltar
            </Button>
          )}
          {step < 4 ? (
            <Button
              variant="primary"
              disabled={step === 2 && !selectedEvent}
              onClick={() => setStep((s) => (s + 1) as Step)}
            >
              Avançar
            </Button>
          ) : (
            <Button
              variant="primary"
              loading={save.isPending}
              disabled={(channelType !== 'User' && !channelAddress.trim()) || !selectedEvent}
              onClick={() => save.mutate()}
            >
              {isEdit ? 'Salvar alterações' : 'Concluir'}
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-2 border-b border-border pb-2">
          {([1, 2, 3, 4] as Step[]).map((s) => (
            <button
              key={s}
              type="button"
              disabled={isEdit && s < 3}
              onClick={() => setStep(s)}
              className={`rounded-sm px-2 py-1 text-[12px] font-semibold ${
                step === s ? 'bg-tint font-semibold text-fg' : 'text-muted hover:text-fg disabled:text-disabled'
              }`}
            >
              {stepLabels[s]}
            </button>
          ))}
        </div>

        {step === 1 && (
          <div className="flex flex-col gap-2">
            <div className="text-sm text-muted">Escolha a categoria do evento que dispara a notificação:</div>
            {categories.length === 0 ? (
              <div className="text-sm text-muted">Nenhuma categoria disponível.</div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {categories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => selectCategory(c.id)}
                    className={`rounded-sm border px-3 py-2 text-left text-sm font-medium ${
                      categoryId === c.id ? 'border-focus bg-row-selected font-semibold' : 'border-border bg-surface hover:bg-row-hover'
                    }`}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {step === 2 && (
          <div className="flex flex-col gap-2">
            <div className="text-sm text-muted">Escolha o modelo de evento:</div>
            <ul className="max-h-72 divide-y divide-border overflow-auto rounded-sm border border-border">
              {categoryEvents.map((ev) => (
                <li key={ev.id}>
                  <button
                    type="button"
                    onClick={() => setEventTypeId(ev.id)}
                    className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm ${
                      (selectedEvent?.id ?? eventTypeId) === ev.id ? 'bg-row-selected font-semibold' : 'hover:bg-row-hover'
                    }`}
                  >
                    <span>{ev.name}</span>
                    <span className="text-[12px] text-muted">{ev.id}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {step === 3 && (
          <div className="flex flex-col gap-3">
            <Field label="Descrição">
              <Input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={selectedEvent?.name ?? 'Descrição da assinatura'}
              />
            </Field>
            <div className="flex items-center justify-between">
              <span className="colhead">Critérios de filtro</span>
              <Button
                size="sm"
                icon={<AdoIcon name="CalculatorAddition" size={16} className="size-3.5" />}
                onClick={() =>
                  setClauses((prev) => [
                    ...prev,
                    {
                      logicalOperator: prev.length === 0 ? '' : 'And',
                      fieldName: fieldOptions[0]?.name ?? '',
                      operator: '=',
                      value: ''
                    }
                  ])
                }
              >
                Adicionar cláusula
              </Button>
            </div>
            {clauses.length === 0 ? (
              <div className="rounded-sm bg-surface-2 p-3 text-sm text-muted">
                Sem filtros específicos: notifica para todos os eventos deste modelo no projeto.
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {clauses.map((c, idx) => (
                  <div key={idx} className="grid grid-cols-[72px_1fr_96px_1fr_32px] items-center gap-2">
                    {idx === 0 ? (
                      <span className="text-[12px] font-semibold text-muted">Quando</span>
                    ) : (
                      <Select
                        value={c.logicalOperator || 'And'}
                        onChange={(e) =>
                          setClauses((prev) => prev.map((x, i) => (i === idx ? { ...x, logicalOperator: e.target.value } : x)))
                        }
                        className="w-full"
                      >
                        <option value="And">E</option>
                        <option value="Or">Ou</option>
                      </Select>
                    )}
                    {fieldOptions.length > 0 ? (
                      <Select
                        value={c.fieldName}
                        onChange={(e) =>
                          setClauses((prev) => prev.map((x, i) => (i === idx ? { ...x, fieldName: e.target.value } : x)))
                        }
                        className="w-full"
                      >
                        {fieldOptions.map((f) => (
                          <option key={f.id} value={f.name}>
                            {f.name}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <Input
                        value={c.fieldName}
                        placeholder="Campo"
                        onChange={(e) =>
                          setClauses((prev) => prev.map((x, i) => (i === idx ? { ...x, fieldName: e.target.value } : x)))
                        }
                      />
                    )}
                    <Select
                      value={c.operator}
                      onChange={(e) =>
                        setClauses((prev) => prev.map((x, i) => (i === idx ? { ...x, operator: e.target.value } : x)))
                      }
                      className="w-full"
                    >
                      <option value="=">=</option>
                      <option value="!=">!=</option>
                      <option value="Contains">Contém</option>
                      <option value="DoesNotContain">Não contém</option>
                    </Select>
                    <Input
                      value={c.value}
                      placeholder="Valor"
                      onChange={(e) =>
                        setClauses((prev) => prev.map((x, i) => (i === idx ? { ...x, value: e.target.value } : x)))
                      }
                    />
                    <IconButton
                      title="Remover cláusula"
                      onClick={() => setClauses((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <AdoIcon name="Delete" size={16} className="size-3.5" />
                    </IconButton>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {step === 4 && (
          <div className="flex flex-col gap-3">
            <Field label="Canal de entrega">
              <Select value={channelType} onChange={(e) => setChannelType(e.target.value)} className="w-full">
                <option value="User">E-mail padrão do assinante</option>
                <option value="EmailHtml">Endereço de e-mail personalizado (HTML)</option>
                <option value="EmailPlaintext">Endereço de e-mail personalizado (Texto)</option>
                <option value="Soap">Webhook / SOAP</option>
              </Select>
            </Field>
            {channelType !== 'User' && (
              <Field label={channelType === 'Soap' ? 'URL de destino' : 'Endereço de e-mail'}>
                <Input
                  value={channelAddress}
                  onChange={(e) => setChannelAddress(e.target.value)}
                  placeholder={channelType === 'Soap' ? 'https://...' : 'nome@empresa.com'}
                />
              </Field>
            )}
            <div className="rounded-sm bg-surface-2 p-3 text-sm">
              <div className="font-semibold">Resumo</div>
              <div className="mt-1 text-muted">
                Modelo: <span className="text-fg">{selectedEvent?.name ?? eventTypeId}</span>
              </div>
              <div className="text-muted">
                Filtros: <span className="text-fg">{clauses.filter((c) => c.fieldName.trim()).length} cláusula(s)</span>
              </div>
            </div>
          </div>
        )}

        {error && <ErrorBox error={error} className="mx-0 my-0" />}
      </div>
    </Modal>
  )
}
