import { useState } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { ImageField } from './ImageField';
import { prepareSignature } from './image';
import { SignaturePad } from './SignaturePad';

interface SignatureFieldProps {
  value: string | null;
  onChange: (value: string | null) => void;
}

/** The signature or stamp of the author. Quotes get a copy of it only when asked to. */
export function SignatureField({ value, onChange }: SignatureFieldProps) {
  const { t } = useI18n();
  const [isDrawing, setIsDrawing] = useState(false);
  return (
    <>
      <ImageField
        value={value}
        label={t('signature.field')}
        previewAlt={t('signature.preview')}
        uploadLabel={t('signature.upload')}
        removeLabel={t('signature.remove')}
        hint={
          <p className="text-xs text-stone-600">
            {t('signature.hint')} {t('signature.note')}
          </p>
        }
        actions={
          <Button
            icon="pencil"
            onClick={() => {
              setIsDrawing(true);
            }}
          >
            {t('signature.draw')}
          </Button>
        }
        prepare={prepareSignature}
        onChange={onChange}
      />
      {isDrawing && (
        <SignaturePad
          onDone={onChange}
          onClose={() => {
            setIsDrawing(false);
          }}
        />
      )}
    </>
  );
}
