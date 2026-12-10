import { Route, Routes } from 'react-router-dom'
import { DeploymentRoutes } from './poolParts/DeploymentScreen'

export function OrgDeploymentPools() {
  return (
    <Routes>
      <Route path="*" element={<DeploymentRoutes />} />
    </Routes>
  )
}
