// Foto das pessoas. A URL de avatar do Azure DevOps exige autenticação, então a imagem vem pelo processo
// main (que tem o PAT) e vira data URL.
import { useQuery } from '@tanstack/react-query'
import { adoRaw, type IdentityRef } from './api'

const AVATAR_URL = /^https:\/\/dev\.azure\.com\/([^/]+)\/(_apis\/GraphProfile\/MemberAvatars\/[^/?#]+)/i

/** Endereço pronto para <img>: a foto da identidade, ou null enquanto carrega ou quando não há foto. */
export function useAvatarSrc(identity?: Pick<IdentityRef, 'imageUrl'> | null, imageUrl?: string | null): string | null {
  const url = imageUrl ?? identity?.imageUrl ?? ''
  const m = AVATAR_URL.exec(url)
  const org = m?.[1] ?? ''
  const path = m?.[2] ?? ''
  const photo = useQuery({
    queryKey: ['avatar', org, path],
    enabled: !!m,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: false,
    queryFn: async () => {
      const { data, headers } = await adoRaw<string>({ org: decodeURIComponent(org), path, responseType: 'base64' })
      const type = (headers['content-type'] ?? '').split(';')[0]!.trim()
      return data && type.startsWith('image/') ? `data:${type};base64,${data}` : null
    }
  })
  if (m) return photo.data ?? null
  return /^(data|blob):/i.test(url) ? url : null
}
