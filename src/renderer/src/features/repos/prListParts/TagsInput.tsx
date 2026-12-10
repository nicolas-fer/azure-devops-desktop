// Tags da PR: Enter ou vírgula adiciona.
import { useState } from 'react'
import { Badge, Input } from '@/components/ui'
import { AdoIcon } from '@/components/AdoIcon'

export function TagsInput({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [text, setText] = useState('')
  const add = () => {
    const t = text.trim().replace(/,+$/, '')
    setText('')
    if (t && !value.some((v) => v.toLowerCase() === t.toLowerCase())) onChange([...value, t])
  }
  return (
    <div className="flex flex-col gap-2">
      <Input
        placeholder="Adicionar tag e pressionar Enter"
        aria-label="Tags"
        maxLength={40}
        value={text}
        onChange={(e) => (e.target.value.endsWith(',') ? (setText(e.target.value), add()) : setText(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            add()
          }
        }}
        onBlur={add}
      />
      {value.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {value.map((t) => (
            <Badge key={t} className="gap-1">
              {t}
              <button type="button" aria-label={`Remover tag ${t}`} onClick={() => onChange(value.filter((x) => x !== t))}>
                <AdoIcon name="Cancel" size={12} />
              </button>
            </Badge>
          ))}
        </div>
      )}
    </div>
  )
}
