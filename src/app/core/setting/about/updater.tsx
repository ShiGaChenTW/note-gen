'use client';

// Fork（almanac ALMNC-103）：上游的更新檢查會連上游下載站，而 fork 還沒有自己的發行來源，所以整個停用。
import { useTranslations } from 'next-intl';
import { AppLogo } from '@/components/app-logo'
import { Badge } from '@/components/ui/badge';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import useSettingStore from '@/stores/setting';

export default function Updater() {
  const t = useTranslations('settings.about');
  const version = useSettingStore((state) => state.version);

  return (
    <Card className="overflow-hidden">
      <CardHeader className="p-5">
        <div className="flex min-w-0 items-center gap-3">
          <AppLogo size={56} />
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-xl font-semibold leading-none">NoteGen</CardTitle>
              <Badge variant="outline">v{version}</Badge>
            </div>
            <CardDescription className="text-sm font-medium leading-none">{t('desc')}</CardDescription>
            <p className="text-sm text-muted-foreground">{t('updateCheckDisabled')}</p>
          </div>
        </div>
      </CardHeader>
    </Card>
  );
}
