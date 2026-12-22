import { WifiOff } from 'lucide-react';
import type { Lang } from '../i18n/translations';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallBannerProps {
  lang: Lang;
}

export function PWAInstallBanner({ lang }: PWAInstallBannerProps) {
  const { isOnline } = usePWAInstall();

  if (isOnline) return null;

  const isUk = lang === 'uk';

  return (
    <div className="fixed bottom-4 left-4 z-50 inline-flex items-center gap-2 rounded-lg bg-[#8A5A12] px-3 py-1.5 text-xs font-medium text-white shadow-md">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>
        {isUk
          ? 'Офлайн-режим — використовуються збережені дані'
          : 'Офлайн-режим — используются сохранённые данные'}
      </span>
    </div>
  );
}
