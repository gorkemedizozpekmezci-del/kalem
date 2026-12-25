import { useEffect } from 'react';
import { useI18n } from '../i18n/useI18n';

/** Names the page in the browser tab and in the history. */
export function usePageTitle(title: string) {
  const { t } = useI18n();
  const appName = t('app.name');
  useEffect(() => {
    document.title = `${title} · ${appName}`;
    return () => {
      document.title = appName;
    };
  }, [title, appName]);
}
