// Feature Artifacts: feeds, pacotes, lixeira, conexão e configurações do Azure Artifacts.
import { Routes, Route } from 'react-router-dom'
import { Package } from 'lucide-react'
import type { FeatureModule } from '../types'
import { ArtifactsPage } from './ArtifactsPage'
import { ConnectPage } from './ConnectPage'
import { PackageDetail } from './PackageDetail'
import { RecyclePage } from './RecyclePage'

export const artifactsFeature: FeatureModule = {
  id: 'artifacts',
  label: 'Artifacts',
  icon: Package,
  scope: 'project',
  path: 'artifacts',
  nav: [],
  Routes: () => (
    <Routes>
      <Route path="connect" element={<ConnectPage />} />
      <Route path="recycle" element={<RecyclePage />} />
      <Route path="package/:pkgId" element={<PackageDetail />} />
      <Route path="*" element={<ArtifactsPage />} />
    </Routes>
  )
}
