import type { ReactNode } from 'react'
import { useProfile } from '@/lib/context'
import { Avatar, ErrorBox, Loading, PageHeader, Section } from '@/components/ui'

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-9 items-center gap-4 border-b border-border px-3 py-1.5 last:border-b-0">
      <dt className="w-32 shrink-0 text-sm font-semibold">{label}</dt>
      <dd className="min-w-0 flex-1 truncate text-sm">{children}</dd>
    </div>
  )
}

/** Perfil do usuário (somente leitura): _apis/profile/profiles/me no host app. */
export function UserProfile() {
  const profile = useProfile()
  const p = profile.data
  return (
    <>
      <PageHeader title="Perfil" breadcrumb={<span>Configurações do usuário</span>} />
      <div className="flex max-w-3xl flex-col gap-4 p-6">
        {profile.isLoading && <Loading />}
        {profile.isError && <ErrorBox error={profile.error} onRetry={() => profile.refetch()} />}
        {p && (
          <Section title="Dados do perfil">
            <div className="flex items-center gap-3 border-b border-border px-3 py-3">
              <Avatar name={p.displayName} size={40} />
              <div className="min-w-0">
                <div className="truncate text-base font-semibold">{p.displayName}</div>
                <div className="truncate text-sm text-muted">{p.emailAddress}</div>
              </div>
            </div>
            <dl>
              <Row label="Nome">{p.displayName}</Row>
              <Row label="E-mail">{p.emailAddress}</Row>
              <Row label="Alias">{p.publicAlias}</Row>
              <Row label="ID">
                <span className="font-mono text-[12px]">{p.id}</span>
              </Row>
            </dl>
          </Section>
        )}
      </div>
    </>
  )
}
