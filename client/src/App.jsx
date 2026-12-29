import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { PublicClientApplication } from '@azure/msal-browser';
import { MsalProvider } from '@azure/msal-react';
import { msalConfig } from './config/msalConfig';
import { AuthProvider } from './config/AuthContext';
import { ThemeProvider } from './config/ThemeContext';
import { DialogProvider } from './config/DialogContext';
import { ProtectedRoute } from './components/ProtectedRoute';
import { UpdatePrompt } from './components/UpdatePrompt';
import { GlobalLoadingModal } from './components/GlobalLoadingModal';
import { useAuth } from './config/AuthContext';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { PortalPage } from './pages/PortalPage';
import { NuevaSolicitudPage } from './pages/NuevaSolicitudPage';
import { SolicitudDetailPage } from './pages/SolicitudDetailPage';
import { SolicitudTrackingPage } from './pages/SolicitudTrackingPage';
import { EmailApprovalPage } from './pages/EmailApprovalPage';
import { KanbanPage } from './pages/KanbanPage';
import { BacklogPage } from './pages/BacklogPage';
import { ObjetivosPage } from './pages/ObjetivosPage';
import { InformesPage } from './pages/InformesPage';
import { AuditoriaPage } from './pages/AuditoriaPage';
import { ConfiguracionesPage } from './pages/ConfiguracionesPage';

const msalInstance = new PublicClientApplication(msalConfig);

function HomeRoute() {
  const { canViewManagement } = useAuth();
  return canViewManagement ? <DashboardPage /> : <PortalPage />;
}

function SolicitudRoute() {
  const { canViewManagement } = useAuth();
  return canViewManagement ? <SolicitudDetailPage /> : <SolicitudTrackingPage />;
}

export function App() {
  return (
    <MsalProvider instance={msalInstance}>
      <ThemeProvider>
        <DialogProvider>
          <GlobalLoadingModal />
          <AuthProvider>
            <BrowserRouter>
              <UpdatePrompt />
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/aprobar-email" element={<EmailApprovalPage />} />
                <Route path="/" element={<ProtectedRoute><HomeRoute /></ProtectedRoute>} />
                <Route path="/portal" element={<ProtectedRoute><PortalPage /></ProtectedRoute>} />
                <Route path="/nueva-solicitud" element={<ProtectedRoute><NuevaSolicitudPage /></ProtectedRoute>} />
                <Route path="/tracking/:id" element={<ProtectedRoute><SolicitudTrackingPage /></ProtectedRoute>} />
                <Route path="/solicitudes/:id" element={<ProtectedRoute><SolicitudRoute /></ProtectedRoute>} />
                <Route path="/kanban" element={<ProtectedRoute requireManagement><KanbanPage /></ProtectedRoute>} />
                <Route path="/backlog" element={<ProtectedRoute requireManagement><BacklogPage /></ProtectedRoute>} />
                <Route path="/objetivos" element={<ProtectedRoute requireManagement><ObjetivosPage /></ProtectedRoute>} />
                <Route path="/informes" element={<ProtectedRoute requireManagement><InformesPage /></ProtectedRoute>} />
                <Route path="/auditoria" element={<ProtectedRoute requireSystems><AuditoriaPage /></ProtectedRoute>} />
                <Route path="/configuraciones" element={<ProtectedRoute requiredRoles={['sysadmin']}><ConfiguracionesPage /></ProtectedRoute>} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </BrowserRouter>
          </AuthProvider>
        </DialogProvider>
      </ThemeProvider>
    </MsalProvider>
  );
}

export default App;
