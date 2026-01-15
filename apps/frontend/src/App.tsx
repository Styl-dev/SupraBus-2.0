import { Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { MainLayout } from '@/components/layout/MainLayout';
import { LoginPage } from '@/pages/auth/LoginPage';
import { DashboardPage } from '@/pages/dashboard/DashboardPage';
import { BusesPage } from '@/pages/fleet/BusesPage';
import { BusDetailPage } from '@/pages/fleet/BusDetailPage';
import { EmployeesPage } from '@/pages/employees/EmployeesPage';
import { ClientsPage } from '@/pages/clients/ClientsPage';
import { VendorsPage } from '@/pages/vendors/VendorsPage';
import { ContractsPage } from '@/pages/contracts/ContractsPage';
import { RoutesPage } from '@/pages/routes/RoutesPage';
import { TripsPage } from '@/pages/trips/TripsPage';
import { InvoicesPage } from '@/pages/invoices/InvoicesPage';
import { ReportsPage } from '@/pages/reports/ReportsPage';
import { SettingsPage } from '@/pages/settings/SettingsPage';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}

export default function App() {
  return (
    <Routes>
      {/* Public routes */}
      <Route path="/login" element={<LoginPage />} />

      {/* Protected routes */}
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <MainLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={<DashboardPage />} />

        {/* Fleet */}
        <Route path="fleet/buses" element={<BusesPage />} />
        <Route path="fleet/buses/:id" element={<BusDetailPage />} />

        {/* People */}
        <Route path="people/employees" element={<EmployeesPage />} />

        {/* Operations */}
        <Route path="operations/routes" element={<RoutesPage />} />
        <Route path="operations/trips" element={<TripsPage />} />
        <Route path="operations/contracts" element={<ContractsPage />} />

        {/* Finance */}
        <Route path="finance/clients" element={<ClientsPage />} />
        <Route path="finance/invoices" element={<InvoicesPage />} />
        <Route path="finance/vendors" element={<VendorsPage />} />
        <Route path="finance/reports" element={<ReportsPage />} />

        {/* Settings */}
        <Route path="settings" element={<SettingsPage />} />
      </Route>

      {/* Catch all */}
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
