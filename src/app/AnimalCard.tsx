import { useRef, useState } from 'react';
import { useI18n } from '../i18n/useI18n.ts';
import type { AnimalView } from '../live/frame.ts';
import { FULL, TRAITS, type Species } from '../sim/index.ts';
import { MAX_ANIMAL_NAME } from '../share/text.ts';
import type { Ending } from '../view/stage.ts';
import { Button, PANEL } from './controls.tsx';
import { Portrait } from './Drawing.tsx';
import { Icon } from './icons.tsx';
import { NameField } from './NameField.tsx';
import type { NameOf } from './names.ts';
import { activityText, ageText, endingText, familyText } from './texts.ts';

interface AnimalCardProps {
  animal: AnimalView;
  nameOf: NameOf;
  /** Whom it hunts, or what caught it. */
  other: Species | null;
  ending: Ending | null;
  tracking: boolean;
  onTracking: (tracking: boolean) => void;
  /** `null` if it cannot get another name. */
  onName: ((name: string) => void) | null;
  onClose: () => void;
}

export function AnimalCard({
  animal,
  nameOf,
  other,
  ending,
  tracking,
  onTracking,
  onName,
  onClose,
}: AnimalCardProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const name = nameOf(animal.id);
  const [naming, setNaming] = useState(false);
  const { flock, thirst } = TRAITS[animal.species];
  const editButton = useRef<HTMLButtonElement>(null);
  return (
    <section
      aria-label={t('card.label')}
      className={`pointer-events-auto w-full max-w-80 p-3 ${PANEL}`}
    >
      <div className="flex items-center gap-3">
        <Portrait {...animal} />
        <div className="min-w-0 flex-1">
          <h2 className={naming ? 'sr-only' : 'font-serif text-xl leading-tight font-semibold'}>
            {name}
          </h2>
          {naming && onName && (
            <NameField
              label={t('card.name')}
              value={name}
              max={MAX_ANIMAL_NAME}
              onSave={onName}
              onDone={(here) => {
                setNaming(false);
                if (here) requestAnimationFrame(() => editButton.current?.focus());
              }}
            />
          )}
          <p className="text-sm">
            {t(`species.${animal.species}`)},{' '}
            {animal.adult
              ? ageText(i18n, animal.age)
              : t(flock ? 'card.young.flock' : 'card.young')}
          </p>
        </div>
        {!naming && onName && (
          <Button
            ref={editButton}
            aria-label={t('card.rename')}
            title={t('card.rename')}
            onClick={() => {
              setNaming(true);
            }}
            className="-mr-3"
          >
            <Icon shape="edit" />
          </Button>
        )}
        <Button aria-label={t('card.close')} title={t('card.close')} onClick={onClose}>
          <Icon shape="close" />
        </Button>
      </div>
      <p className="mt-1 text-sm" data-testid="family">
        {familyText(t, animal)}
        {flock && ` · ${t('card.flock')}`}
      </p>
      {ending ? (
        <p className="mt-2 font-semibold">{endingText(t, nameOf, animal, ending, other)}</p>
      ) : (
        <>
          <div className="mt-1 flex min-h-11 items-center justify-between gap-2">
            <p className="font-semibold" data-testid="activity">
              {activityText(t, animal, other)}
            </p>
            <Button
              aria-pressed={tracking}
              onClick={() => {
                onTracking(!tracking);
              }}
              className="shrink-0 border border-field text-sm"
            >
              {t('card.track')}
            </Button>
          </div>
          <div className="mt-1 grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1 text-sm">
            <Need label={t('card.food')} value={animal.food} color="bg-[#5f8f3e]" />
            {thirst > 0 && (
              <Need label={t('card.water')} value={animal.water} color="bg-[#2f7fb5]" />
            )}
            <Need label={t('card.rest')} value={animal.rest} color="bg-[#a8711d]" />
          </div>
        </>
      )}
    </section>
  );
}

function Need({ label, value, color }: { label: string; value: number; color: string }) {
  const percent = Math.round((value * 100) / FULL);
  return (
    <>
      <span aria-hidden="true">{label}</span>
      <div
        role="meter"
        aria-label={label}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-2.5 overflow-hidden rounded-full border border-field bg-white"
      >
        <div className={`h-full ${color}`} style={{ width: `${percent}%` }} />
      </div>
    </>
  );
}
