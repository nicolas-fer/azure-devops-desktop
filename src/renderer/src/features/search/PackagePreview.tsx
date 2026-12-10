import { AdoIcon } from '@/components/AdoIcon'
import { Badge, Code, ExternalButton, Section } from '@/components/ui'
import { seg, webUrl } from '@/lib/api'
import type { PackageResult } from './types'

export function PackagePreview({ org, item }: { org: string; item: PackageResult }) {
  const primaryFeed = item.feeds?.[0]
  const latest = item.versions?.find((v) => v.isLatest) ?? item.versions?.[0]
  const portalUrl = primaryFeed
    ? webUrl(org, `_artifacts/feed/${seg(primaryFeed.name)}/${item.protocolType.toLowerCase()}/${seg(item.name)}`)
    : webUrl(org, '_artifacts')

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2.5">
        <AdoIcon name="Package" size={16} className="shrink-0 text-muted" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate font-semibold">{item.name}</span>
            <Badge>{item.protocolType}</Badge>
            {latest && <Code>{latest.version}</Code>}
          </div>
          {primaryFeed && (
            <div className="mt-0.5 text-[12px] text-muted">
              Feed: {primaryFeed.name}
              {primaryFeed.viewName ? ` · ${primaryFeed.viewName}` : ''}
            </div>
          )}
        </div>
        <ExternalButton url={portalUrl} />
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-auto p-4">
        {item.description && (
          <Section title="Descrição">
            <p className="p-3 text-sm text-fg">{item.description}</p>
          </Section>
        )}

        {item.feeds?.length > 0 && (
          <Section title={`Feeds · ${item.feeds.length}`}>
            <ul className="divide-y divide-border">
              {item.feeds.map((f, i) => (
                <li key={`${f.id}-${i}`} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                  <span className="font-medium">{f.name}</span>
                  {f.viewName && <Badge>{f.viewName}</Badge>}
                </li>
              ))}
            </ul>
          </Section>
        )}

        {item.versions && item.versions.length > 0 && (
          <Section title={`Versões · ${item.versions.length}`}>
            <ul className="divide-y divide-border">
              {item.versions.map((v, i) => (
                <li key={`${v.id ?? v.version}-${i}`} className="flex items-center gap-2 px-3 py-2 text-sm">
                  <Code>{v.version}</Code>
                  {v.isLatest && <Badge>mais recente</Badge>}
                  {v.views?.map((vw) => (
                    <Badge key={vw.id}>{vw.name}</Badge>
                  ))}
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>
    </div>
  )
}
