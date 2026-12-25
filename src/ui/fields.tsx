import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { parseDecimal, toDecimalText } from '../domain/decimal';
import { isoDateSchema, LIMITS } from '../domain/quote';
import { useI18n } from '../i18n/useI18n';

const CONTROL =
  'min-h-9 w-full min-w-0 rounded-md border border-field bg-white px-2.5 py-1.5 text-sm text-stone-900 placeholder:text-stone-500 aria-invalid:border-red-600 disabled:border-stone-200 disabled:bg-stone-50 disabled:text-stone-700';

interface BaseProps {
  label: string;
  /** Explains the field, or what is wrong with it. */
  hint?: ReactNode;
  className?: string;
  /** To hide the label from view where a heading above says the same. */
  labelClassName?: string;
}

interface FieldProps extends BaseProps {
  isInvalid?: boolean;
  children: (ids: { id: string; 'aria-describedby': string | undefined }) => ReactNode;
}

function Field({
  label,
  hint,
  isInvalid = false,
  className = '',
  labelClassName = '',
  children,
}: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  return (
    <div className={`flex min-w-0 flex-col gap-1 ${className}`}>
      <label htmlFor={id} className={`text-xs font-medium text-stone-700 ${labelClassName}`}>
        {label}
      </label>
      {children({ id, 'aria-describedby': hint ? hintId : undefined })}
      {hint && (
        <p id={hintId} className={`text-xs ${isInvalid ? 'text-red-800' : 'text-stone-600'}`}>
          {hint}
        </p>
      )}
    </div>
  );
}

interface TextFieldProps extends BaseProps {
  value: string;
  onChange: (value: string) => void;
  maxLength?: number;
  type?: 'text' | 'email' | 'tel' | 'url';
  autoFocus?: boolean;
  isInvalid?: boolean;
}

export function TextField({
  value,
  onChange,
  maxLength = LIMITS.shortText,
  type = 'text',
  autoFocus = false,
  isInvalid = false,
  ...field
}: TextFieldProps) {
  const ref = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);
  return (
    <Field isInvalid={isInvalid} {...field}>
      {(ids) => (
        <input
          {...ids}
          ref={ref}
          type={type}
          value={value}
          maxLength={maxLength}
          aria-invalid={isInvalid}
          onChange={(event) => {
            onChange(event.target.value);
          }}
          className={CONTROL}
        />
      )}
    </Field>
  );
}

interface SearchFieldProps extends BaseProps {
  value: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
}

export function SearchField({ value, onChange, autoFocus = false, ...field }: SearchFieldProps) {
  const ref = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);
  return (
    <Field {...field}>
      {(ids) => (
        <input
          {...ids}
          ref={ref}
          type="search"
          value={value}
          onChange={(event) => {
            onChange(event.target.value);
          }}
          className={CONTROL}
        />
      )}
    </Field>
  );
}

interface TextAreaFieldProps extends BaseProps {
  value: string;
  onChange: (value: string) => void;
  maxLength?: number;
  rows?: number;
}

export function TextAreaField({
  value,
  onChange,
  maxLength = LIMITS.longText,
  rows = 2,
  ...field
}: TextAreaFieldProps) {
  return (
    <Field {...field}>
      {(ids) => (
        <textarea
          {...ids}
          value={value}
          maxLength={maxLength}
          rows={rows}
          onChange={(event) => {
            onChange(event.target.value);
          }}
          className={`${CONTROL} field-sizing-content max-h-80`}
        />
      )}
    </Field>
  );
}

interface SelectFieldProps<T extends string> extends BaseProps {
  value: T;
  options: readonly (readonly [value: T, label: string])[];
  onChange: (value: T) => void;
}

export function SelectField<T extends string>({
  value,
  options,
  onChange,
  ...field
}: SelectFieldProps<T>) {
  return (
    <Field {...field}>
      {(ids) => (
        <select
          {...ids}
          value={value}
          onChange={(event) => {
            const option = options.find(([candidate]) => candidate === event.target.value);
            if (option) onChange(option[0]);
          }}
          className={CONTROL}
        >
          {options.map(([option, label]) => (
            <option key={option} value={option}>
              {label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

interface DateFieldProps extends BaseProps {
  value: string | null;
  /** Called with `null` when the date is cleared; only possible for `clearable` fields. */
  onChange: (value: string | null) => void;
  clearable?: boolean;
}

export function DateField({ value, onChange, clearable = false, ...field }: DateFieldProps) {
  // While a required date is incomplete the input is empty, but the quote keeps the last date.
  const [isIncomplete, setIsIncomplete] = useState(false);
  return (
    <Field {...field}>
      {(ids) => (
        <input
          {...ids}
          type="date"
          max="9999-12-31"
          value={isIncomplete ? '' : (value ?? '')}
          onChange={(event) => {
            const date = isoDateSchema.safeParse(event.target.value);
            setIsIncomplete(!date.success && !clearable);
            if (date.success) onChange(date.data);
            else if (clearable) onChange(null);
          }}
          onBlur={() => {
            setIsIncomplete(false);
          }}
          className={CONTROL}
        />
      )}
    </Field>
  );
}

interface DecimalFieldProps extends BaseProps {
  /** Scaled integer, e.g. minor units for `digits: 2`. `null` shows an empty field. */
  value: number | null;
  onChange: (value: number | null) => void;
  /** Number of decimals the value can store. */
  digits: number;
  /** Decimals to show at least when the field is not being edited. */
  minDigits?: number;
  min?: number;
  max: number;
}

/**
 * A number typed with comma or dot. Valid input is applied while typing. Invalid input is marked,
 * and the field returns to the last valid value when it loses the focus.
 */
export function DecimalField({
  value,
  onChange,
  digits,
  minDigits = 0,
  min = 0,
  max,
  hint,
  ...field
}: DecimalFieldProps) {
  const { t, formatDecimal, decimalSeparator } = useI18n();
  const ref = useRef<HTMLInputElement>(null);
  const [isFocused, setIsFocused] = useState(false);
  // The typed text belongs to one value. When that changes from outside (undo), it is outdated.
  const [typed, setTyped] = useState<{ text: string; value: number | null } | null>(null);

  // The text switches to an ungrouped form on focus, so it is selected after that.
  useLayoutEffect(() => {
    if (isFocused) ref.current?.select();
  }, [isFocused]);

  const parse = (text: string): { value: number | null } | null => {
    if (text.trim() === '') return { value: null };
    const parsed = parseDecimal(text, digits);
    return parsed === null || parsed < min || parsed > max ? null : { value: parsed };
  };

  const isTypedCurrent = typed !== null && typed.value === value;
  const isInvalid = isTypedCurrent && parse(typed.text) === null;
  let text = '';
  if (isTypedCurrent) text = typed.text;
  else if (value !== null) {
    text = isFocused
      ? toDecimalText(value, digits, decimalSeparator)
      : formatDecimal(value, digits, minDigits);
  }

  return (
    <Field
      isInvalid={isInvalid}
      hint={
        isInvalid
          ? t('field.numberRange', {
              min: formatDecimal(min, digits),
              max: formatDecimal(max, digits),
            })
          : hint
      }
      {...field}
    >
      {(ids) => (
        <input
          {...ids}
          ref={ref}
          type="text"
          inputMode={digits === 0 ? 'numeric' : 'decimal'}
          autoComplete="off"
          value={text}
          aria-invalid={isInvalid}
          onFocus={() => {
            setIsFocused(true);
          }}
          onBlur={() => {
            setIsFocused(false);
            setTyped(null);
          }}
          onChange={(event) => {
            const result = parse(event.target.value);
            setTyped({ text: event.target.value, value: result ? result.value : value });
            if (result) onChange(result.value);
          }}
          className={`${CONTROL} text-right tabular-nums`}
        />
      )}
    </Field>
  );
}

interface NumberFieldProps extends Omit<DecimalFieldProps, 'value' | 'onChange'> {
  value: number;
  onChange: (value: number) => void;
}

/** A `DecimalField` that always has a value: clearing it means the minimum. */
export function NumberField({ value, onChange, ...props }: NumberFieldProps) {
  const [isCleared, setIsCleared] = useState(false);
  const min = props.min ?? 0;
  return (
    <div
      className="contents"
      onBlur={() => {
        setIsCleared(false);
      }}
    >
      <DecimalField
        {...props}
        value={isCleared && value === min ? null : value}
        onChange={(next) => {
          setIsCleared(next === null);
          onChange(next ?? min);
        }}
      />
    </div>
  );
}

interface CheckboxFieldProps {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function CheckboxField({ label, hint, checked, onChange }: CheckboxFieldProps) {
  const hintId = useId();
  const field = (
    <label className="flex min-h-9 items-center gap-2 text-sm">
      <input
        type="checkbox"
        checked={checked}
        aria-describedby={hint && hintId}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
        className="size-4 accent-brand"
      />
      {label}
    </label>
  );
  if (!hint) return field;
  return (
    <div>
      {field}
      <p id={hintId} className="text-xs text-stone-600">
        {hint}
      </p>
    </div>
  );
}
