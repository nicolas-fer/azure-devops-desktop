import { Route, Routes } from 'react-router-dom'
import { PoolRoutes } from './poolParts/PoolsScreen'

/** Pools de agentes da organização, jobs e agentes. */
export function OrgPools() {
  return (
    <Routes>
      <Route path="*" element={<PoolRoutes />} />
    </Routes>
  )
}
