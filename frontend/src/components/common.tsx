import { useState, type ReactNode } from 'react';
import { errorCodeOf } from '../services';
import { errorMessage, sv } from '../i18n/sv';

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="spinner-row" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" />
      {label && <span>{label}</span>}
    </div>
  );
}

export function LoadingPage() {
  return (
    <div className="page">
      <Spinner label={sv.common.loading} />
    </div>
  );
}

export function ErrorBanner({ error, children }: { error: unknown; children?: ReactNode }) {
  if (!error) return null;
  return (
    <div className="banner banner-error" role="alert">
      <span>{errorMessage(errorCodeOf(error))}</span>
      {children && <div className="banner-actions">{children}</div>}
    </div>
  );
}

/** Hides spoiler content (secrets, endings) behind a reveal button unless `revealAll` is set. */
export function SpoilerBlock({ revealAll, children }: { revealAll: boolean; children: ReactNode }) {
  const [revealed, setRevealed] = useState(false);
  if (revealAll || revealed) return <div className="spoiler-open">{children}</div>;
  return (
    <div className="spoiler-hidden">
      <span>{sv.overview.spoilerHidden}</span>
      <button type="button" className="btn btn-small" onClick={() => setRevealed(true)}>
        {sv.overview.spoilerReveal}
      </button>
    </div>
  );
}

interface TextFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
  rows?: number;
  placeholder?: string;
  hint?: string;
  maxLength?: number;
}

export function TextField({ label, value, onChange, multiline, rows = 3, placeholder, hint, maxLength }: TextFieldProps) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {multiline ? (
        <textarea
          value={value}
          rows={rows}
          placeholder={placeholder}
          maxLength={maxLength}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <input
          type="text"
          value={value}
          placeholder={placeholder}
          maxLength={maxLength}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

/** Edits a string[] as one entry per line. */
export function LinesField({ label, value, onChange }: { label: string; value: string[]; onChange: (value: string[]) => void }) {
  return (
    <TextField
      label={label}
      value={value.join('\n')}
      multiline
      rows={Math.max(2, value.length + 1)}
      hint={sv.common.linesHint}
      onChange={(text) => onChange(text.split('\n').filter((line, index, all) => line.trim() || index === all.length - 1))}
    />
  );
}

export function Paragraphs({ text }: { text: string }) {
  return (
    <>
      {text.split(/\n{2,}/).map((paragraph, index) => (
        <p key={index}>{paragraph}</p>
      ))}
    </>
  );
}
