import { useEffect, useId, useRef, useState } from 'react';
import { useStore } from 'zustand';
import type { MessageKey } from '../i18n/index.ts';
import { useI18n } from '../i18n/useI18n.ts';
import { cleanName } from '../share/text.ts';
import { MAX_PLAYER_NAME, playerName } from '../together/names.ts';
import { enterOwn, enterShared, place, type Mode } from './place.ts';

interface EntranceFormProps {
  /** Why the name could not be used, if the server has said so. */
  problem?: 'name' | 'rude' | null;
  /** The user has chosen. */
  onDone?: () => void;
}

const PROBLEMS = {
  name: 'entrance.name.missing',
  rude: 'entrance.name.rude',
} as const satisfies Record<string, MessageKey>;

/** Asks who the user is and where to go. Nothing here uses the network. */
export function EntranceForm({ problem = null, onDone }: EntranceFormProps) {
  const { t } = useI18n();
  const { name, mode, isInvited } = useStore(place);
  const [text, setText] = useState(name);
  const [wrong, setWrong] = useState(problem);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  useEffect(() => {
    // Whoever came for the shared world has to begin with a name.
    if (isInvited || problem) input.current?.focus();
  }, [isInvited, problem]);

  const choose = (next: Mode) => {
    if (next === 'own') {
      void enterOwn(cleanName(text, MAX_PLAYER_NAME));
    } else {
      const naming = playerName(text, []);
      if (!naming.ok) {
        setWrong(naming.reason);
        input.current?.focus();
        return;
      }
      void enterShared(naming.name);
    }
    onDone?.();
  };
  const option = (next: Mode) => (
    <div
      className={`relative rounded-lg border bg-white p-3 focus-within:border-leaf hover:border-leaf hover:bg-leaf/5 ${mode === next ? 'border-2 border-leaf' : 'border-field'}`}
    >
      <button
        // Enter in the field goes where nobody else can see the name.
        type={next === 'own' ? 'submit' : 'button'}
        aria-describedby={`${id}-${next}`}
        aria-current={mode === next ? 'true' : undefined}
        onClick={
          next === 'own'
            ? undefined
            : () => {
                choose(next);
              }
        }
        // It can be pressed everywhere on the card.
        className="min-h-8 text-left font-serif text-xl font-semibold text-leaf after:absolute after:inset-0"
      >
        {t(`place.${next}`)}
      </button>
      <p id={`${id}-${next}`} className="mt-1 text-sm">
        {mode === next && <strong>{t('place.here')} </strong>}
        {t(`place.${next}.body`)}
      </p>
    </div>
  );
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        choose('own');
      }}
    >
      {isInvited && <p className="mb-3">{t('entrance.invited')}</p>}
      <label htmlFor={`${id}-name`} className="font-semibold">
        {t('entrance.name')}
      </label>
      <input
        ref={input}
        id={`${id}-name`}
        value={text}
        maxLength={MAX_PLAYER_NAME}
        autoComplete="nickname"
        spellCheck={false}
        aria-invalid={wrong !== null}
        aria-describedby={wrong ? `${id}-wrong` : `${id}-hint`}
        onChange={(event) => {
          setText(event.target.value);
          setWrong(null);
        }}
        className="mt-1 block min-h-11 w-full rounded-lg border border-field bg-white px-3 aria-invalid:border-2 aria-invalid:border-[#a02c1c]"
      />
      <p id={`${id}-hint`} className="mt-1 text-sm">
        {t('entrance.name.hint')}
      </p>
      <p id={`${id}-wrong`} role="alert" className="text-sm font-semibold text-[#a02c1c]">
        {wrong && t(PROBLEMS[wrong])}
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {option('own')}
        {option('shared')}
      </div>
      <p className="mt-3 text-sm">{t('entrance.privacy')}</p>
    </form>
  );
}
