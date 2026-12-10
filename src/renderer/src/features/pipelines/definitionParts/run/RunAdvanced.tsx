import { useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { Button, Field, Input } from '@/components/ui'
import type { RunResource } from './runYaml'

const KIND_LABEL: Record<RunResource['kind'], string> = {
  repositories: 'Repositório',
  pipelines: 'Pipeline',
  containers: 'Container'
}

export interface RunAdvancedProps {
  overridable: [string, { value?: string | null; isSecret?: boolean }][]
  overrides: Record<string, string>
  onOverrides: (v: Record<string, string>) => void
  custom: { name: string; value: string }[]
  onCustom: (v: { name: string; value: string }[]) => void
  isYaml: boolean
  stages: string[]
  skip: Set<string>
  onSkip: (v: Set<string>) => void
  resources: RunResource[]
  resVals: Record<string, string>
  onResVals: (v: Record<string, string>) => void
  debug: boolean
  onDebug: (v: boolean) => void
}

/** Seção recolhível "Opções avançadas" do diálogo Executar pipeline. */
export function RunAdvanced({
  overridable,
  overrides,
  onOverrides,
  custom,
  onCustom,
  isYaml,
  stages,
  skip,
  onSkip,
  resources,
  resVals,
  onResVals,
  debug,
  onDebug
}: RunAdvancedProps) {
  const [open, setOpen] = useState(false)
  const Chevron = open ? ChevronDown : ChevronRight

  return (
    <section className="flex flex-col gap-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="colhead flex w-full items-center gap-1.5 border-b-2 border-rule-strong pb-1 text-left"
      >
        <Chevron className="size-4" />
        Opções avançadas
      </button>

      {open && (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <div className="text-[12px] font-medium">Variáveis</div>
            {overridable.length === 0 && custom.length === 0 && (
              <div className="text-[12px] text-muted">
                Nenhuma variável com override definida na pipeline. Variáveis declaradas só no YAML não são listadas pela API.
              </div>
            )}
            {overridable.map(([name, v]) => (
              <Field key={name} label={name} hint={v.isSecret ? 'Segredo: digite para substituir' : undefined}>
                <Input
                  type={v.isSecret ? 'password' : 'text'}
                  value={overrides[name] ?? (v.isSecret ? '' : (v.value ?? ''))}
                  placeholder={v.isSecret ? '••••••' : undefined}
                  onChange={(e) => onOverrides({ ...overrides, [name]: e.target.value })}
                />
              </Field>
            ))}
            {custom.map((c, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                <Field label="Nome">
                  <Input
                    value={c.name}
                    onChange={(e) => onCustom(custom.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))}
                  />
                </Field>
                <Field label="Valor">
                  <Input
                    value={c.value}
                    onChange={(e) => onCustom(custom.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))}
                  />
                </Field>
                <Button size="sm" variant="ghost" onClick={() => onCustom(custom.filter((_, j) => j !== i))}>
                  Remover
                </Button>
              </div>
            ))}
            <div>
              <Button size="sm" onClick={() => onCustom([...custom, { name: '', value: '' }])}>
                Adicionar variável
              </Button>
            </div>
          </div>

          {isYaml && stages.length > 0 && (
            <div className="flex flex-col gap-2">
              <div className="text-[12px] font-medium">Stages a executar</div>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {stages.map((s) => (
                  <label key={s} className="flex items-center gap-2 text-[13px]">
                    <input
                      type="checkbox"
                      className="accent-accent"
                      checked={!skip.has(s)}
                      onChange={() => {
                        const n = new Set(skip)
                        if (n.has(s)) n.delete(s)
                        else n.add(s)
                        onSkip(n)
                      }}
                    />
                    {s}
                  </label>
                ))}
              </div>
            </div>
          )}

          {isYaml && resources.length > 0 && (
            <div className="flex flex-col gap-2">
              <div className="text-[12px] font-medium">Recursos</div>
              {resources.map((r) => {
                const key = `${r.kind}:${r.alias}`
                return (
                  <Field
                    key={key}
                    label={`${KIND_LABEL[r.kind]}: ${r.alias}`}
                    hint={r.ref ? `Padrão do YAML: ${r.ref}` : 'Padrão do YAML'}
                  >
                    <Input
                      value={resVals[key] ?? ''}
                      placeholder={
                        r.kind === 'repositories'
                          ? 'refs/heads/main'
                          : r.kind === 'pipelines'
                            ? 'Versão (vazio = padrão)'
                            : 'Tag (vazio = padrão)'
                      }
                      onChange={(e) => onResVals({ ...resVals, [key]: e.target.value })}
                    />
                  </Field>
                )
              })}
            </div>
          )}

          <label className="flex items-start gap-2 text-[13px]">
            <input type="checkbox" className="mt-0.5 accent-accent" checked={debug} onChange={(e) => onDebug(e.target.checked)} />
            <span>
              Habilitar diagnóstico do sistema
              <span className="block text-[12px] text-muted">Adiciona a variável system.debug = true à execução.</span>
            </span>
          </label>
        </div>
      )}
    </section>
  )
}
