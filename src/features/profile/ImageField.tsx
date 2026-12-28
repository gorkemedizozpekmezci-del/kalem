import { useId, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '../../i18n/useI18n';
import { Button } from '../../ui/Button';
import { IMAGE_TYPES } from './image';

interface ImageFieldProps {
  /** Data URL. */
  value: string | null;
  label: string;
  previewAlt: string;
  uploadLabel: string;
  removeLabel: string;
  hint?: ReactNode;
  /** Other ways to get an image, in front of the upload. */
  actions?: ReactNode;
  /** Makes it small enough to store. */
  prepare: (file: Blob) => Promise<string>;
  onChange: (value: string | null) => void;
}

/** An image that is kept as a data URL, with a preview of it. */
export function ImageField({
  value,
  label,
  previewAlt,
  uploadLabel,
  removeLabel,
  hint,
  actions,
  prepare,
  onChange,
}: ImageFieldProps) {
  const { t } = useI18n();
  const labelId = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [hasFailed, setHasFailed] = useState(false);

  const upload = async (file: File) => {
    try {
      const url = await prepare(file);
      setHasFailed(false);
      onChange(url);
    } catch {
      setHasFailed(true);
    }
  };

  return (
    <div role="group" aria-labelledby={labelId} className="grid gap-3">
      <div className="flex flex-col gap-1">
        <span id={labelId} className="text-xs font-medium text-stone-700">
          {label}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {value && <ImagePreview src={value} alt={previewAlt} />}
          {actions}
          <Button className="editor-only" onClick={() => fileInput.current?.click()}>
            {uploadLabel}
          </Button>
          {value && (
            <Button
              variant="quiet"
              className="editor-only"
              onClick={() => {
                onChange(null);
              }}
            >
              {removeLabel}
            </Button>
          )}
        </div>
        {hint}
      </div>
      <input
        ref={fileInput}
        type="file"
        accept={IMAGE_TYPES.join(',')}
        aria-label={uploadLabel}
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

export function ImagePreview({ src, alt }: { src: string; alt: string }) {
  return (
    <img
      src={src}
      alt={alt}
      className="h-12 max-w-40 rounded border border-stone-200 bg-white object-contain p-1"
    />
  );
}
