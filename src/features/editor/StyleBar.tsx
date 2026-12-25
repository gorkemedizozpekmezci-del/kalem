import { useId } from 'react';
import { readableAccent } from '../../document/color';
import { designSchema, type Brand } from '../../domain/quote';
import { useI18n } from '../../i18n/useI18n';
import { Icon } from '../../ui/Icon';

/** All dark enough to be used as they are; see `readableAccent`. */
const COLORS = [
  ['navy', '#1f3a5f'],
  ['teal', '#0f766e'],
  ['green', '#166534'],
  ['copper', '#a8481f'],
  ['plum', '#7c2d5e'],
  ['graphite', '#3f3f46'],
] as const;

const SPECTRUM = 'conic-gradient(#b91c1c, #a16207, #15803d, #0e7490, #4338ca, #a21caf, #b91c1c)';

/** Invisible, but as large as what it stands for. */
const COVER = 'absolute inset-0 size-full cursor-pointer opacity-0';

interface StyleBarProps {
  brand: Brand;
  /** `null` until the document has been laid out. */
  pageCount: number | null;
  /**
   * `null` for a quote that can no longer be edited: its look is part of what was sent.
   * `isPicking` is set while the author tries colors in the picker, which reports every one.
   */
  onChange: ((patch: Partial<Brand>, isPicking: boolean) => void) | null;
}

/** Design and accent color of this one quote, right above the pages that they change. */
export function StyleBar({ brand, pageCount, onChange }: StyleBarProps) {
  const { t } = useI18n();
  const group = useId();
  const color = brand.accentColor.toLowerCase();
  const isPreset = COLORS.some(([, value]) => value === color);
  const pages = pageCount !== null && (
    <p className="ml-auto flex items-center gap-1.5 text-sm text-stone-700 tabular-nums">
      <Icon name="document" />
      {t(pageCount === 1 ? 'preview.page' : 'preview.pages', { count: pageCount })}
    </p>
  );
  if (!onChange) return pages;
  return (
    <div className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm">
      <fieldset className="flex items-center">
        <legend className="sr-only">{t('design')}</legend>
        {designSchema.options.map((design) => (
          <label
            key={design}
            title={t(`design.${design}.hint`)}
            className="relative rounded-md border border-transparent px-2.5 py-1 font-medium text-stone-700 outline-brand hover:text-stone-950 has-checked:border-brand has-checked:bg-brand-tint has-checked:text-brand has-focus-visible:outline-2 has-focus-visible:outline-offset-2"
          >
            <input
              type="radio"
              name={`${group}-design`}
              className={COVER}
              checked={design === brand.design}
              onChange={() => {
                onChange({ design }, false);
              }}
            />
            {t(`design.${design}`)}
          </label>
        ))}
      </fieldset>
      <fieldset className="flex items-center gap-1">
        <legend className="sr-only">{t('brand.color')}</legend>
        {COLORS.map(([name, value]) => (
          <label
            key={name}
            title={t(`color.${name}`)}
            className="relative flex size-7 items-center justify-center rounded-full text-white outline-brand has-focus-visible:outline-2 has-focus-visible:outline-offset-1"
          >
            <input
              type="radio"
              name={`${group}-color`}
              className={`peer ${COVER}`}
              aria-label={t(`color.${name}`)}
              checked={value === color}
              onChange={() => {
                onChange({ accentColor: value }, false);
              }}
            />
            <span
              className="flex size-5 items-center justify-center rounded-full peer-checked:size-7 peer-checked:[&>svg]:block"
              style={{ backgroundColor: value }}
            >
              <Icon name="check" className="hidden" />
            </span>
          </label>
        ))}
        <label
          title={t('color.custom')}
          className="relative flex size-7 items-center justify-center rounded-full text-white outline-brand has-focus-visible:outline-2 has-focus-visible:outline-offset-1"
        >
          <span
            className={`flex items-center justify-center rounded-full ${isPreset ? 'size-5' : 'size-7'}`}
            style={{ background: isPreset ? SPECTRUM : readableAccent(color) }}
          >
            <Icon
              name={isPreset ? 'plus' : 'check'}
              className={isPreset ? 'size-3.5 stroke-3' : ''}
            />
          </span>
          <input
            type="color"
            aria-label={t('color.custom')}
            value={color}
            className={COVER}
            onChange={(event) => {
              onChange({ accentColor: event.target.value }, true);
            }}
          />
        </label>
      </fieldset>
      {pages}
    </div>
  );
}
