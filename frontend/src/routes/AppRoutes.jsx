import { Route, Routes } from 'react-router-dom';
import { SystemStatusPage } from '../pages/SystemStatusPage.jsx';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<SystemStatusPage />} />
      <Route path="*" element={<SystemStatusPage />} />
    </Routes>
  );
}
