import { AdoIcon } from '@/components/AdoIcon'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Avatar, Badge, Button, ErrorBox, Input, Loading, Modal } from '@/components/ui'
import { searchGraphSubjects, type GraphSubject } from './graphHelpers'

export function SubjectPickerModal({
  open,
  title,
  org,
  subjectKind = ['User', 'Group'],
  excludeDescriptors = [],
  busy,
  error,
  onSelect,
  onClose
}: {
  open: boolean
  title: string
  org: string
  subjectKind?: ('User' | 'Group')[]
  excludeDescriptors?: string[]
  busy?: boolean
  error?: string | null
  onSelect: (subject: GraphSubject) => void
  onClose: () => void
}) {
  const [term, setTerm] = useState('')
  const trimmed = term.trim()
  const search = useQuery({
    queryKey: ['ps', org, 'subject-search', trimmed, subjectKind.join(',')],
    enabled: open && trimmed.length >= 2,
    queryFn: () => searchGraphSubjects(org, trimmed, subjectKind)
  })

  const excluded = new Set(excludeDescriptors)
  const items = (search.data ?? []).filter((s) => s.descriptor && !excluded.has(s.descriptor))

  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      title={title}
      width={520}
      footer={
        <Button onClick={onClose} disabled={busy}>
          Fechar
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="relative">
          <AdoIcon name="Search" size={16} className="pointer-events-none absolute top-1.5 left-2.5 size-4 text-muted" />
          <Input
            autoFocus
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="Digite nome ou e-mail (mínimo 2 caracteres)…"
            className="pl-8"
          />
        </div>
        {error && <ErrorBox error={error} className="mx-0 my-0" />}
        {trimmed.length < 2 ? (
          <div className="py-4 text-center text-sm text-muted">Busque por nome ou e-mail para adicionar.</div>
        ) : search.isLoading ? (
          <Loading label="Buscando…" />
        ) : search.isError ? (
          <ErrorBox error={search.error} className="mx-0 my-0" onRetry={() => search.refetch()} />
        ) : items.length === 0 ? (
          <div className="py-4 text-center text-sm text-muted">Nenhum resultado encontrado.</div>
        ) : (
          <ul className="max-h-72 divide-y divide-border overflow-auto rounded-sm border border-border">
            {items.map((s) => (
              <li key={s.descriptor} className="flex items-center gap-2.5 px-3 py-2">
                <Avatar name={s.displayName} size={24} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{s.displayName}</div>
                  <div className="truncate text-[12px] text-muted">{s.mailAddress || s.principalName || '—'}</div>
                </div>
                {s.subjectKind && <Badge>{s.subjectKind === 'Group' ? 'Grupo' : 'Usuário'}</Badge>}
                <Button
                  size="sm"
                  variant="primary"
                  icon={<AdoIcon name="CalculatorAddition" size={16} className="size-3.5" />}
                  loading={busy}
                  onClick={() => onSelect(s)}
                >
                  Adicionar
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  )
}