import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { api } from '@/lib/api';
import { getStatusColor, formatCurrency } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Plus, Eye } from 'lucide-react';

export function BusesPage() {
  const { t } = useTranslation();

  const { data, isLoading } = useQuery({
    queryKey: ['buses'],
    queryFn: async () => {
      const res = await api.get('/buses');
      return res.data;
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">{t('buses.title')}</h1>
        <Button>
          <Plus className="mr-2 h-4 w-4" />
          {t('buses.newBus')}
        </Button>
      </div>

      <div className="rounded-lg bg-white shadow">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">{t('buses.licensePlate')}</th>
                <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">{t('buses.manufacturer')}</th>
                <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">{t('buses.model')}</th>
                <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">{t('buses.capacity')}</th>
                <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">{t('buses.mileage')}</th>
                <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">{t('buses.status')}</th>
                <th className="px-4 py-3 text-left text-sm font-medium text-gray-600">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-gray-500">
                    {t('common.loading')}
                  </td>
                </tr>
              ) : data?.data?.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-gray-500">
                    {t('common.noData')}
                  </td>
                </tr>
              ) : (
                data?.data?.map((bus: any) => (
                  <tr key={bus.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 font-medium">{bus.licensePlate}</td>
                    <td className="px-4 py-3">{bus.manufacturer}</td>
                    <td className="px-4 py-3">{bus.model}</td>
                    <td className="px-4 py-3">{bus.capacity}</td>
                    <td className="px-4 py-3">{bus.currentMileage?.toLocaleString()} km</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex rounded-full px-2 py-1 text-xs font-medium ${getStatusColor(bus.status)}`}>
                        {bus.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <Link to={`/fleet/buses/${bus.id}`}>
                        <Button variant="ghost" size="sm">
                          <Eye className="h-4 w-4" />
                        </Button>
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
