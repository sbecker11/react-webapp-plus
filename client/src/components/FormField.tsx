import { useId, useState, type InputHTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';

interface FormFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string;
  /** Translation key of the problem with this field, if any. */
  errorKey?: string | null;
  hint?: string;
}

/**
 * An eye, or an eye struck through. Drawn here so no icon library is needed; it takes the
 * button's text colour. The button carries the name, so the drawing is hidden from readers.
 */
function EyeIcon({ struck }: { struck: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
      {struck && <path d="M4 4l16 16" />}
    </svg>
  );
}

/**
 * A labelled input with its hint and error wired up for screen readers.
 * A password field also gets an icon button at its right edge that shows what was typed
 * (an eye) and hides it again (an eye struck through). Each field keeps its own state, and
 * starts hidden.
 */
export function FormField({ label, errorKey, hint, type, ...inputProps }: FormFieldProps) {
  const { t } = useTranslation();
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = errorKey ? `${id}-error` : undefined;
  const isPassword = type === 'password';
  const [revealed, setRevealed] = useState(false);

  const input = (
    <input
      id={id}
      type={isPassword && revealed ? 'text' : type}
      aria-invalid={errorKey ? true : undefined}
      aria-describedby={[hintId, errorId].filter(Boolean).join(' ') || undefined}
      {...inputProps}
    />
  );

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {isPassword ? (
        <div className="password-input">
          {input}
          {/* Named after its field, because a page can have several. Not a submit button. */}
          <button
            type="button"
            className="password-toggle"
            aria-label={t(revealed ? 'fields.hideField' : 'fields.showField', { field: label })}
            title={t(revealed ? 'fields.hide' : 'fields.show')}
            aria-controls={id}
            onClick={() => setRevealed((shown) => !shown)}
          >
            <EyeIcon struck={revealed} />
          </button>
        </div>
      ) : (
        input
      )}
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
