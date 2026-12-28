import { use, useState } from 'react';
import type { Quote } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { ImagePreview } from '../profile/ImageField';
import { SettingsDialog } from '../settings/SettingsDialog';
import { useWorkspace } from '../workspace';
import { ReadOnlyContext } from './parts';

interface QuoteSignatureProps {
  value: Quote['signatureDataUrl'];
  onChange: (value: Quote['signatureDataUrl']) => void;
}

/** Never signs on its own: the author adds the signature to each quote. */
export function QuoteSignature({ value, onChange }: QuoteSignatureProps) {
  const { t } = useI18n();
  const own = useWorkspace((state) => state.settings.profile.signatureDataUrl);
  const isReadOnly = use(ReadOnlyContext);
  const [isSettingUp, setIsSettingUp] = useState(false);
  if (isReadOnly && value === null) return null;
  return (
    <div className="grid gap-1.5 pl-6">
      <div className="flex flex-wrap items-center gap-2">
        {value !== null && <ImagePreview src={value} alt={t('signature.preview')} />}
        {/* The same button throughout, so that it keeps the focus. */}
        <Button
          className="editor-only"
          icon={value !== null ? 'cross' : own !== null ? 'plus' : 'settings'}
          onClick={() => {
            if (value !== null) onChange(null);
            else if (own !== null) onChange(own);
            else setIsSettingUp(true);
          }}
        >
          {t(
            value !== null
              ? 'signature.remove'
              : own !== null
                ? 'signature.add'
                : 'signature.setUp',
          )}
        </Button>
      </div>
      <p className="text-xs text-stone-600">
        {t('signature.scope')} {t('signature.note')}
      </p>
      {isSettingUp && (
        <SettingsDialog
          startAt="signature"
          onClose={() => {
            setIsSettingUp(false);
          }}
        />
      )}
    </div>
  );
}
