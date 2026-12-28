import { createClientFile } from '../../client-html/file';
import { pdfTitle } from '../../document/pdf-title';
import { hasSignature, toClientQuote } from '../../domain/client-quote';
import type { Quote } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { downloadFile } from '../../ui/download';
import { runAction, showNotice } from '../../ui/notice';

export function ClientFileDialog({ quote, onClose }: { quote: Quote; onClose: () => void }) {
  const { t } = useI18n();
  const hasOptions = quote.sections.some((section) =>
    section.items.some((item) => item.inclusion !== 'included'),
  );

  const download = () => {
    const client = toClientQuote(quote);
    const name = `${pdfTitle(client)}.html`;
    runAction(
      t,
      () => createClientFile(client),
      (content) => {
        downloadFile(name, content, 'text/html');
        onClose();
        showNotice('success', t('notice.exported', { file: name }));
      },
      'clientFile.failed',
    );
  };

  return (
    <Dialog
      title={t('clientFile.title')}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t('common.cancel')}</Button>
          <Button icon="backup" variant="primary" onClick={download}>
            {t('export.download')}
          </Button>
        </>
      }
    >
      {quote.status === 'draft' && (
        <p className="mb-3 rounded-md bg-amber-100 px-3 py-2.5 font-medium text-amber-950">
          {t('clientFile.draft')}
        </p>
      )}
      <p>{t('clientFile.body')}</p>
      {!hasOptions && <p className="mt-3 font-medium">{t('clientFile.noOptions')}</p>}
      <ul className="mt-3 list-disc space-y-1.5 pl-5">
        <li>{t(quote.status === 'draft' ? 'clientFile.reply.draft' : 'clientFile.reply')}</li>
        <li>{t('clientFile.email')}</li>
        <li>{t('clientFile.binding')}</li>
        {hasSignature(quote) && <li>{t('clientFile.signature')}</li>}
      </ul>
    </Dialog>
  );
}
