import type { RefObject } from 'react';
import { useI18n } from '../i18n/useI18n.ts';
import { Button, DIALOG } from './controls.tsx';

export function HelpDialog({ ref }: { ref: RefObject<HTMLDialogElement | null> }) {
  const { t } = useI18n();
  return (
    <dialog ref={ref} aria-labelledby="help-title" className={DIALOG}>
      <h2 id="help-title" className="font-serif text-2xl font-semibold">
        {t('help.title')}
      </h2>
      <div className="mt-3 space-y-3">
        <p>{t('help.body')}</p>
        <p>{t('help.follow')}</p>
        <p>{t('help.family')}</p>
        <p>{t('help.move')}</p>
        <p>{t('help.brush')}</p>
        <p>{t('help.seasons')}</p>
        <p>{t('help.disasters')}</p>
        <p>{t('help.sound')}</p>
        <p>{t('help.cinema')}</p>
        <p>{t('help.log')}</p>
        <p>{t('help.panels')}</p>
        <p>{t('help.save')}</p>
        <p>{t('help.shared')}</p>
        <p>{t('help.keys', { keys: t('map.help') })}</p>
        <p>{t('help.model')}</p>
      </div>
      <form method="dialog" className="mt-4 flex justify-end">
        <Button type="submit" className="border border-field px-4">
          {t('help.close')}
        </Button>
      </form>
    </dialog>
  );
}
