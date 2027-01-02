import type { RefObject } from 'react';
import { useI18n } from '../i18n/useI18n.ts';
import { Button, DIALOG } from './controls.tsx';
import { EntranceForm } from './EntranceForm.tsx';
import { place } from './place.ts';

interface PlaceDialogProps {
  ref: RefObject<HTMLDialogElement | null>;
  /** Changes whenever it opens, so that the form begins with the name of now. */
  opened: number;
  problem: 'name' | 'rude' | null;
  /** What others call the user now, or an empty text if nobody does. */
  name: string;
}

/** The same questions as in the beginning, for whoever wants to go elsewhere. */
export function PlaceDialog({ ref, opened, problem, name }: PlaceDialogProps) {
  const { t } = useI18n();
  return (
    <dialog
      ref={ref}
      aria-labelledby="place-title"
      className={DIALOG}
      onClose={(event) => {
        // The browser tells this a little later, and then there may be a new invitation already.
        if (!event.currentTarget.open) place.setState({ isInvited: false });
      }}
    >
      <h2 id="place-title" className="mb-3 font-serif text-2xl font-semibold">
        {t('place.title')}
      </h2>
      {name && <p className="mb-3">{t('place.name', { name })}</p>}
      <EntranceForm
        key={`${opened} ${problem ?? ''}`}
        problem={problem}
        onDone={() => ref.current?.close()}
      />
      <form method="dialog" className="mt-4 flex justify-end">
        <Button type="submit" className="border border-field px-4">
          {t('place.close')}
        </Button>
      </form>
    </dialog>
  );
}
