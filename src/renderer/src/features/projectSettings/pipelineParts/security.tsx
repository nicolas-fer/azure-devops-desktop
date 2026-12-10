import { useQuery } from '@tanstack/react-query'
import { ado, openExternal, webUrl } from '@/lib/api'
import { Button, Empty, ErrorBox, Loading, Section } from '@/components/ui'

interface Ace {
  descriptor: string
  allow?: number
  deny?: number
}

interface Acl {
  token: string
  acesDictionary?: Record<string, Ace>
}

export function SecurityPanel({
  org,
  namespaceId,
  tokenPrefix,
  portalPath,
  title = 'Segurança'
}: {
  org: string
  namespaceId: string
  tokenPrefix: string
  portalPath: string
  title?: string
}) {
  const acls = useQuery({
    queryKey: ['ps', org, 'acl', namespaceId, tokenPrefix],
    queryFn: async () => {
      const data = await ado<{ value?: Acl[] } | Acl[]>({
        org,
        path: `_apis/accesscontrollists/${namespaceId}`,
        query: { token: tokenPrefix, includeExtendedInfo: true, recurse: true }
      })
      const list = Array.isArray(data) ? data : (data.value ?? [])
      return list.filter((a) => a.token?.startsWith(tokenPrefix) || a.token === tokenPrefix)
    }
  })
  const rows = (acls.data ?? []).flatMap((acl) =>
    Object.values(acl.acesDictionary ?? {}).map((ace) => ({ token: acl.token, ...ace }))
  )
  return (
    <Section
      title={title}
      actions={
        <Button size="sm" onClick={() => openExternal(webUrl(org, portalPath))}>
          Abrir no portal
        </Button>
      }
    >
      {acls.isLoading && <Loading />}
      {acls.isError && <ErrorBox error={acls.error} onRetry={() => acls.refetch()} />}
      {acls.data && rows.length === 0 && <Empty title="Nenhuma permissão listada para este recurso" />}
      {rows.length > 0 && (
        <ul className="divide-y divide-border">
          {rows.slice(0, 40).map((r, i) => (
            <li key={`${r.token}-${r.descriptor}-${i}`} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate font-mono text-[12px]">{r.descriptor}</span>
              <span className="narrow text-muted">permitir {r.allow ?? 0}</span>
              <span className="narrow text-muted">negar {r.deny ?? 0}</span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}
