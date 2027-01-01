import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App.tsx';
import { loadLanguage } from './app/language.ts';
import { library } from './app/library.ts';
import { newWorld } from './app/WorldsDialog.tsx';
import { createI18n } from './i18n/index.ts';
import { isLink } from './share/link.ts';
import { prepareSprites } from './view/sprites.ts';
import './index.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

const { t } = createI18n(loadLanguage());

// They take a moment, and everything needs them.
void prepareSprites();

/** A link is only used once. After a reload, the world goes on from where it was. */
function takeLink(): string {
  const { hash, pathname, search } = window.location;
  if (isLink(hash)) window.history.replaceState(null, '', pathname + search);
  return hash;
}

void library.start(takeLink(), () => [t('world.lakes'), newWorld('lakes')], t('worlds.shared'));
window.addEventListener('hashchange', () => {
  void library.follow(takeLink(), t('worlds.shared'));
});

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
