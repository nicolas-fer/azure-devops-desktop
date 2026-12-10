# Assets do Azure DevOps

Origem de cada arquivo desta pasta (baixados em 2026-12-10):

| Arquivo | Origem | Licença |
|---|---|---|
| `fluent-regular.woff2`, `fluent-filled.woff2` | pacote npm `azure-devops-ui@2.283.0` (`Components/Icon/fonts`), fonte Fluent UI System Icons v1.1.293 | MIT (Microsoft) |
| `hubs/boards.svg`, `hubs/repos.svg`, `hubs/pipelines.svg`, `hubs/artifacts.svg` | CDN do portal (`cdn.vsassets.io`, `ms.gallerycdn.vsassets.io`), ícones dos serviços Azure Boards, Repos, Pipelines e Artifacts | **Marca e arte da Microsoft, sem licença aberta** |

Os tokens de cor, tipografia e espaçamento em `src/renderer/src/index.css` vêm de
`azure-devops-ui@2.283.0` (MIT) e do tema "Dark" servido pelo portal.

Os ícones em `hubs/` identificam os serviços da Microsoft com que o app conversa. Eles não são
cobertos pela licença MIT do pacote. Para distribuir o app sem eles, troque as entradas de
`HUB_ICONS` em `src/renderer/src/shell/hubIcons.tsx` por ícones da fonte Fluent.
