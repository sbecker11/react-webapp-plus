import { useId, type InputHTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';

interface FormFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string;
  /** Translation key of the problem with this field, if any. */
  errorKey?: string | null;
  hint?: string;
}

/** A labelled input with its hint and error wired up for screen readers. */
export function FormField({ label, errorKey, hint, ...inputProps }: FormFieldProps) {
  const { t } = useTranslation();
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = errorKey ? `${id}-error` : undefined;

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        aria-invalid={errorKey ? true : undefined}
        aria-describedby={[hintId, errorId].filter(Boolean).join(' ') || undefined}
        {...inputProps}
      />
      {hint && (
        <p id={hintId} className="hint">
          {hint}
        </p>
      )}
      {errorKey && (
        <p id={errorId} className="field-error">
          {t(errorKey)}
        </p>
      )}
    </div>
  );
}
