import { lazy, Suspense, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router';
import { AuthProvider } from './auth/AuthContext';
import { useAuth } from './auth/useAuth';
import { Layout } from './components/Layout';
import { AddDevicePage } from './pages/AddDevicePage';
import { AuditPage } from './pages/AuditPage';
import { DevicesPage } from './pages/DevicesPage';
import { LoginPage } from './pages/LoginPage';
import { SessionsPage } from './pages/SessionsPage';

// The terminal page pulls in xterm.js; load it only when a device is opened.
const DevicePage = lazy(() =>
  import('./pages/DevicePage').then((module) => ({ default: module.DevicePage })),
);

function RequireAuth({ children }: { children: ReactNode }) {
  const { token } = useAuth();
  const location = useLocation();
  if (!token) return <Navigate to="/login" replace state={{ from: location }} />;
  return children;
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            element={
              <RequireAuth>
                <Layout />
              </RequireAuth>
            }
          >
            <Route index element={<DevicesPage />} />
            <Route
              path="devices/:id"
              element={
                <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
                  <DevicePage />
                </Suspense>
              }
            />
            <Route path="devices/new" element={<AddDevicePage />} />
            <Route path="sessions" element={<SessionsPage />} />
            <Route path="audit" element={<AuditPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
