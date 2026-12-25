import { useId, useRef, useState } from 'react';
import { designSchema, type Brand } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { SelectField } from '../../ui/fields';
import { LOGO_TYPES, prepareLogo } from './logo';

interface BrandFieldsProps {
  value: Brand;
  onChange: (patch: Partial<Brand>) => void;
}

/** How the quotes of this author look unless they choose otherwise. */
export function BrandFields({ value, onChange }: BrandFieldsProps) {
  const { t } = useI18n();
  const colorId = useId();
  return (
    <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
      <SelectField
        className="w-64"
        label={t('design')}
        hint={t(`design.${value.design}.hint`)}
        value={value.design}
        options={designSchema.options.map((design) => [design, t(`design.${design}`)])}
        onChange={(design) => {
          onChange({ design });
        }}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor={colorId} className="text-xs font-medium text-stone-700">
          {t('brand.color')}
        </label>
        <input
          id={colorId}
          type="color"
          value={value.accentColor}
          onChange={(event) => {
            onChange({ accentColor: event.target.value });
          }}
          className="h-9 w-16 cursor-pointer rounded-md border border-field bg-white p-1"
        />
      </div>
      <LogoField value={value} onChange={onChange} />
    </div>
  );
}

export function LogoField({ value, onChange }: BrandFieldsProps) {
  const { t } = useI18n();
  const fileInput = useRef<HTMLInputElement>(null);
  const [hasFailed, setHasFailed] = useState(false);

  const upload = async (file: File) => {
    try {
      const logoDataUrl = await prepareLogo(file);
      setHasFailed(false);
      onChange({ logoDataUrl });
    } catch {
      setHasFailed(true);
    }
  };

  return (
    <div className="grid gap-3">
      <div className="flex flex-col gap-1">
        <span className="text-xs font-medium text-stone-700">{t('brand.logo')}</span>
        <div className="flex flex-wrap items-center gap-2">
          {value.logoDataUrl && (
            <img
              src={value.logoDataUrl}
              alt={t('brand.logoPreview')}
              className="h-12 max-w-40 rounded border border-stone-200 bg-white object-contain p-1"
            />
          )}
          <Button className="editor-only" onClick={() => fileInput.current?.click()}>
            {t(value.logoDataUrl ? 'brand.replaceLogo' : 'brand.uploadLogo')}
          </Button>
          {value.logoDataUrl && (
            <Button
              variant="quiet"
              className="editor-only"
              onClick={() => {
                onChange({ logoDataUrl: null });
              }}
            >
              {t('brand.removeLogo')}
            </Button>
          )}
        </div>
      </div>
      <input
        ref={fileInput}
        type="file"
        accept={LOGO_TYPES.join(',')}
        aria-label={t('brand.uploadLogo')}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void upload(file);
        }}
      />
      {hasFailed && (
        <p role="alert" className="text-sm text-red-800">
          {t('brand.logoFailed')}
        </p>
      )}
    </div>
  );
}
