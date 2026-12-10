import { Field, Input, Select, Textarea } from '@/components/ui'

export interface InputDescriptor {
  id: string
  name?: string
  description?: string
  inputMode?: string
  isConfidential?: boolean
  defaultValue?: string
  values?: { possibleValues?: { value: string; displayValue?: string }[] }
  validation?: { isRequired?: boolean }
}

export function DynamicInputs({
  descriptors,
  values,
  onChange
}: {
  descriptors: InputDescriptor[]
  values: Record<string, string>
  onChange: (id: string, value: string) => void
}) {
  if (!descriptors.length) return <p className="text-sm text-muted">Nenhum campo para preencher.</p>
  return (
    <div className="flex flex-col gap-3">
      {descriptors.map((d) => {
        const label = d.name || d.id
        const options = d.values?.possibleValues ?? []
        const value = values[d.id] ?? d.defaultValue ?? ''
        return (
          <Field key={d.id} label={label} hint={d.description}>
            {options.length > 0 ? (
              <Select className="w-full" value={value} onChange={(e) => onChange(d.id, e.target.value)}>
                <option value="">Selecione</option>
                {options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.displayValue || o.value}
                  </option>
                ))}
              </Select>
            ) : d.inputMode === 'textarea' || d.inputMode === 'textArea' ? (
              <Textarea value={value} rows={4} onChange={(e) => onChange(d.id, e.target.value)} />
            ) : (
              <Input
                type={d.isConfidential || d.inputMode === 'password' ? 'password' : 'text'}
                value={value}
                required={!!d.validation?.isRequired}
                onChange={(e) => onChange(d.id, e.target.value)}
              />
            )}
          </Field>
        )
      })}
    </div>
  )
}
