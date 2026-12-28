import { useId } from 'react';
import { designSchema, type Brand } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { SelectField } from '../../ui/fields';
import { ImageField } from './ImageField';
import { prepareLogo } from './image';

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
  return (
    <ImageField
      value={value.logoDataUrl}
      label={t('brand.logo')}
      previewAlt={t('brand.logoPreview')}
      uploadLabel={t(value.logoDataUrl ? 'brand.replaceLogo' : 'brand.uploadLogo')}
      removeLabel={t('brand.removeLogo')}
      prepare={prepareLogo}
      onChange={(logoDataUrl) => {
        onChange({ logoDataUrl });
      }}
    />
  );
}
