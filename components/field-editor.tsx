"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { useDictionary } from "@/components/use-dictionary";
import { FIELD_META, type ProfileFieldName } from "@/lib/domain/fields";
import { optionLabel } from "@/lib/i18n/describe";
import { fmt } from "@/lib/i18n/dictionary";

type Value = string | number | boolean;

interface Props {
  field: ProfileFieldName;
  value: Value | null;
  onSave: (value: Value | null) => void;
  /** Leaves editing. Without it (when answering a question) a value must be given. */
  onClose?: () => void;
  autoFocus?: boolean;
}

/** Inline editor that suits the field: a picker, yes/no buttons, or a text or number box. */
export function FieldEditor({ field, value, onSave, onClose, autoFocus = true }: Props) {
  const { dict } = useDictionary();
  const meta = FIELD_META[field];
  const errorId = useId();
  const [draft, setDraft] = useState(value === null ? "" : String(value));
  const [error, setError] = useState<string | null>(null);
  const label = dict.fields[field];

  const save = (next: Value | null) => {
    if (next === null && !onClose) return;
    onSave(next);
    onClose?.();
  };
  const actions = onClose && (
    <>
      {value !== null && <Button variant="ghost" size="sm" onClick={() => save(null)}>{dict.profile.remove}</Button>}
      <Button variant="ghost" size="sm" onClick={onClose}>{dict.profile.cancel}</Button>
    </>
  );

  if (meta.kind === "boolean") {
    return (
      <div role="group" aria-label={label} className="flex flex-wrap gap-2">
        {[true, false].map((option) => (
          <Button
            key={String(option)}
            size="sm"
            variant={value === option ? "default" : "outline"}
            aria-pressed={value === option}
            onClick={() => save(option)}
          >
            {option ? dict.profile.yes : dict.profile.no}
          </Button>
        ))}
        {actions}
      </div>
    );
  }

  const submit = () => {
    const text = draft.trim();
    if (!text) return save(null);
    if (meta.kind !== "number") return save(text);
    const n = Number(text.replace(/,/g, ""));
    if (!Number.isFinite(n) || n < meta.min || n > meta.max) {
      setError(fmt(dict.profile.invalid, { min: meta.min, max: meta.max.toLocaleString("en-IN") }));
      return;
    }
    save(meta.step === 1 ? Math.round(n) : n);
  };

  return (
    <form
      className="flex flex-col gap-2"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {meta.kind === "enum" ? (
        // Saved with the button, because arrow keys change a picker on every press.
        <NativeSelect aria-label={label} value={draft} autoFocus={autoFocus} onChange={(event) => setDraft(event.target.value)}>
          <option value="">{dict.profile.choose}</option>
          {meta.options.map((option) => (
            <option key={option} value={option}>{optionLabel(dict, field, option)}</option>
          ))}
        </NativeSelect>
      ) : (
        <Input
          autoFocus={autoFocus}
          value={draft}
          maxLength={meta.kind === "text" ? 80 : 15}
          inputMode={meta.kind === "text" ? "text" : meta.step < 1 ? "decimal" : "numeric"}
          placeholder={meta.kind === "number" && meta.money ? "₹" : undefined}
          aria-label={label}
          aria-invalid={error !== null}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => {
            setDraft(event.target.value);
            setError(null);
          }}
        />
      )}
      {error && <p id={errorId} role="alert" className="text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={!onClose && !draft.trim()}>{dict.profile.save}</Button>
        {actions}
      </div>
    </form>
  );
}
