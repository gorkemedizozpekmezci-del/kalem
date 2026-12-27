import { useState } from 'react';
import type { Quote } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { Icon } from '../../ui/Icon';
import { Popover, PopoverChoice } from '../../ui/Popover';
import { navigate, paymentsHref } from '../../ui/route';
import { CalendarDialog } from '../follow-up/CalendarDialog';
import { SaveTemplateDialog } from '../library/TemplateDialogs';
import { ClientFileDialog } from './ClientFileDialog';

/** The one place to get something out of a quote: for the client or for the next quote. */
export function ExportMenu({ quote, onPresent }: { quote: Quote; onPresent: () => void }) {
  const { t } = useI18n();
  const [dialog, setDialog] = useState<'file' | 'calendar' | 'template' | null>(null);
  const closeDialog = () => {
    setDialog(null);
  };
  return (
    <>
      <Popover
        className="border border-stone-300 bg-white text-brand hover:border-field max-sm:px-2!"
        title={t('output.open')}
        label={
          <>
            <Icon name="document" />
            <span className="max-sm:hidden">{t('output.open')}</span>
            <span className="sm:hidden">{t('output.open.short')}</span>
            <Icon name="chevronDown" className="size-3.5 max-sm:hidden" />
          </>
        }
      >
        <div className="sm:w-80">
          {quote.status === 'draft' && (
            <p className="mb-1 rounded-md bg-amber-100 px-2.5 py-2 text-amber-950">
              {t('output.draft')}
            </p>
          )}
          <PopoverChoice
            icon="present"
            label={t('present.open')}
            hint={t('present.open.hint')}
            onClick={onPresent}
          />
          <PopoverChoice
            icon="print"
            label={t('editor.print')}
            hint={t('output.pdf.hint')}
            onClick={() => {
              window.print();
            }}
          />
          <PopoverChoice
            icon="code"
            label={t('clientFile.open')}
            hint={t('output.file.hint')}
            onClick={() => {
              setDialog('file');
            }}
          />
          {quote.status !== 'draft' && (
            <PopoverChoice
              icon="calendar"
              label={t('calendar.open')}
              hint={t('calendar.open.hint')}
              onClick={() => {
                setDialog('calendar');
              }}
            />
          )}
          {quote.status === 'approved' && (
            <PopoverChoice
              icon="wallet"
              label={t('payments.summary')}
              hint={t('payments.summary.hint')}
              onClick={() => {
                navigate(paymentsHref(quote.number));
              }}
            />
          )}
          <hr className="my-1.5 border-stone-200" />
          <PopoverChoice
            icon="template"
            label={t('template.save')}
            hint={t('output.template.hint')}
            onClick={() => {
              setDialog('template');
            }}
          />
        </div>
      </Popover>
      {dialog === 'file' && <ClientFileDialog quote={quote} onClose={closeDialog} />}
      {dialog === 'calendar' && <CalendarDialog quote={quote} onClose={closeDialog} />}
      {dialog === 'template' && <SaveTemplateDialog quote={quote} onClose={closeDialog} />}
    </>
  );
}
