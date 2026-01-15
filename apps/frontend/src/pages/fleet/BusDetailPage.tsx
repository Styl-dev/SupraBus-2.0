import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

export function BusDetailPage() {
  const { id } = useParams();
  const { t } = useTranslation();

  return (
    <div>
      <h1 className="text-2xl font-bold">{t('buses.details')} #{id}</h1>
      <p className="mt-4 text-gray-600">Bus detail page - TODO</p>
    </div>
  );
}
