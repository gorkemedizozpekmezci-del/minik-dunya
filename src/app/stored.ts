/** Small choices that belong to this browser, not to a world. */
const PREFIX = 'minik-dunya.';

export function loadChoice(name: string): string | null {
  try {
    return localStorage.getItem(PREFIX + name);
  } catch {
    // The browser does not let the page keep anything.
    return null;
  }
}

export function saveChoice(name: string, value: string): void {
  try {
    localStorage.setItem(PREFIX + name, value);
  } catch {
    // Then it is chosen again next time.
  }
}
