import { useI18n } from '../i18n/useI18n.ts';
import { Icon } from './icons.tsx';

/** How many are in the shared world, and as whom the user is there. */
export function PeopleCount({ count, name }: { count: number; name: string }) {
  const { t } = useI18n();
  const text = t(count > 1 ? 'people.many' : 'people.one', { count, name });
  return (
    <p title={text} className="flex items-center gap-1 text-sm font-semibold">
      <Icon shape="people" small />
      <span aria-hidden="true" className="tabular-nums">
        {count}
      </span>
      <span className="sr-only">{text}</span>
    </p>
  );
}
