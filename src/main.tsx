import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App.tsx';
import { INVITATION, followAddress } from './app/place.ts';
import { isLink } from './share/link.ts';
import { prepareSprites } from './view/sprites.ts';
import './index.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

// They take a moment, and everything needs them.
void prepareSprites();

/** A link is only used once. After a reload, the world goes on from where it was. */
function takeAddress(): string {
  const { hash, pathname, search } = window.location;
  if (isLink(hash) || hash === INVITATION) {
    window.history.replaceState(null, '', pathname + search);
  }
  return hash;
}

followAddress(takeAddress());
window.addEventListener('hashchange', () => {
  followAddress(takeAddress());
});

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
