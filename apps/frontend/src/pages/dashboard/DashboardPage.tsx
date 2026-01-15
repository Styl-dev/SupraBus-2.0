import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { formatCurrency } from '@/lib/utils';
import { TrendingUp, TrendingDown, Bus, Receipt, AlertTriangle, Calendar } from 'lucide-react';

export function DashboardPage() {
  const { t } = useTranslation();

  const { data: stats, isLoading } = useQuery({
    queryKey: ['dashboard', 'stats'],
    queryFn: async () => {
      const res = await api.get('/dashboard/stats');
      return res.data.data;
    },
  });

  if (isLoading) {
    return <div className="flex items-center justify-center p-8">{t('common.loading')}</div>;
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{t('dashboard.title')}</h1>

      {/* Stats Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg bg-white p-6 shadow">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-600">{t('dashboard.revenue')}</p>
              <p className="text-2xl font-bold">{formatCurrency(stats?.revenue?.current || 0)}</p>
            </div>
            <div className="rounded-full bg-green-100 p-3">
              <TrendingUp className="h-6 w-6 text-green-600" />
            </div>
          </div>
        </div>

        <div className="rounded-lg bg-white p-6 shadow">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-600">{t('dashboard.expenses')}</p>
              <p className="text-2xl font-bold">{formatCurrency(stats?.expenses?.current || 0)}</p>
            </div>
            <div className="rounded-full bg-red-100 p-3">
              <TrendingDown className="h-6 w-6 text-red-600" />
            </div>
          </div>
        </div>

        <div className="rounded-lg bg-white p-6 shadow">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-600">{t('dashboard.outstandingInvoices')}</p>
              <p className="text-2xl font-bold">{formatCurrency(stats?.outstandingInvoices?.amount || 0)}</p>
              <p className="text-xs text-gray-500">{stats?.outstandingInvoices?.count || 0} invoices</p>
            </div>
            <div className="rounded-full bg-yellow-100 p-3">
              <Receipt className="h-6 w-6 text-yellow-600" />
            </div>
          </div>
        </div>

        <div className="rounded-lg bg-white p-6 shadow">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-gray-600">{t('dashboard.fleet')}</p>
              <p className="text-2xl font-bold">{stats?.fleet?.active || 0} / {stats?.fleet?.total || 0}</p>
              <p className="text-xs text-gray-500">{t('dashboard.active')}</p>
            </div>
            <div className="rounded-full bg-blue-100 p-3">
              <Bus className="h-6 w-6 text-blue-600" />
            </div>
          </div>
        </div>
      </div>

      {/* Quick Info */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-lg bg-white p-6 shadow">
          <h2 className="mb-4 text-lg font-semibold">{t('dashboard.alerts')}</h2>
          <div className="space-y-2">
            <p className="text-sm text-gray-500">No critical alerts</p>
          </div>
        </div>

        <div className="rounded-lg bg-white p-6 shadow">
          <h2 className="mb-4 text-lg font-semibold">{t('dashboard.upcomingTrips')}</h2>
          <div className="space-y-2">
            <p className="text-sm text-gray-500">No upcoming trips</p>
          </div>
        </div>
      </div>
    </div>
  );
}
