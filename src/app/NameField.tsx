import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/useI18n.ts';
import { Button } from './controls.tsx';
import { Icon } from './icons.tsx';

interface NameFieldProps {
  label: string;
  value: string;
  max: number;
  onSave: (name: string) => void;
  /** After it was saved or not. `here` is false if the user has gone on somewhere else. */
  onDone: (here: boolean) => void;
}

/** Enter and leaving the field save the name. Escape does not. */
export function NameField({ label, value, max, onSave, onDone }: NameFieldProps) {
  const { t } = useI18n();
  const [text, setText] = useState(value);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, []);
  // Whatever closes the field also takes the focus away from it.
  const over = useRef(false);
  const finish = (save: boolean, here: boolean) => {
    if (over.current) return;
    over.current = true;
    if (save && text !== value) onSave(text);
    onDone(here);
  };
  return (
    <form
      className="flex min-w-0 items-center gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        finish(true, true);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
        // Neither the dialog around it nor the card may close.
        event.preventDefault();
        event.stopPropagation();
        finish(false, true);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) finish(true, false);
      }}
    >
      <input
        aria-label={label}
        value={text}
        maxLength={max}
        autoComplete="off"
        spellCheck={false}
        ref={input}
        onChange={(event) => {
          setText(event.target.value);
        }}
        className="min-h-11 w-full min-w-0 rounded-lg border border-field bg-white px-2 font-semibold"
      />
      <Button type="submit" aria-label={t('name.save')} title={t('name.save')}>
        <Icon shape="check" />
      </Button>
    </form>
  );
}
