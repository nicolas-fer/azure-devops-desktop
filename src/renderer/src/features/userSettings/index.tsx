import { Navigate, Route, Routes } from 'react-router-dom'
import { UserCog } from 'lucide-react'
import type { FeatureModule } from '../types'
import { useScope } from '@/lib/context'
import { webUrl } from '@/lib/api'
import { WebOnlyPage } from '@/components/WebOnlyPage'
import { UserProfile } from './UserProfile'
import { UserNotifications } from './UserNotifications'
import { UserTheme } from './UserTheme'

/** Página das configurações do usuário que o portal só oferece na web. */
function UserWebOnly({ title, description, sub }: { title: string; description: string; sub: string }) {
  const { org } = useScope()
  return <WebOnlyPage title={title} description={description} url={webUrl(org, '_usersSettings/' + sub)} />
}

/** Ordem do menu "Configurações do usuário" do portal. */
const nav = [
  { label: 'Perfil', path: 'profile' },
  { label: 'Hora e localidade', path: 'timelocale' },
  { label: 'Notificações', path: 'notifications' },
  { label: 'Tema', path: 'theme' },
  { label: 'Uso', path: 'usage' },
  { label: 'Personal access tokens', path: 'tokens' },
  { label: 'Chaves SSH públicas', path: 'ssh' },
  { label: 'Autorizações', path: 'authorizations' }
]

export const userSettingsFeature: FeatureModule = {
  id: 'userSettings',
  label: 'Configurações do usuário',
  icon: UserCog,
  scope: 'org',
  path: '_usersettings',
  nav,
  Routes: () => (
    <Routes>
      <Route path="profile/*" element={<UserProfile />} />
      <Route
        path="timelocale/*"
        element={
          <UserWebOnly
            title="Hora e localidade"
            description="O fuso horário, o idioma e o formato de data do seu usuário só podem ser alterados no portal."
            sub="preferences"
          />
        }
      />
      <Route path="notifications/*" element={<UserNotifications />} />
      <Route path="theme/*" element={<UserTheme />} />
      <Route
        path="usage/*"
        element={<UserWebOnly title="Uso" description="O uso de recursos do seu usuário só pode ser consultado no portal." sub="usage" />}
      />
      <Route
        path="tokens/*"
        element={
          <UserWebOnly
            title="Personal access tokens"
            description="Os tokens de acesso pessoal só podem ser criados, renovados e revogados no portal."
            sub="tokens"
          />
        }
      />
      <Route
        path="ssh/*"
        element={
          <UserWebOnly
            title="Chaves SSH públicas"
            description="As chaves SSH públicas do seu usuário só podem ser gerenciadas no portal."
            sub="keys"
          />
        }
      />
      <Route
        path="authorizations/*"
        element={
          <UserWebOnly
            title="Autorizações"
            description="As autorizações de aplicativos do seu usuário só podem ser gerenciadas no portal."
            sub="authorizations"
          />
        }
      />
      <Route path="*" element={<Navigate to="profile" replace />} />
    </Routes>
  )
}
