/**
 * Who belongs together, for the limits. At home, each device has an own IPv6 address, and can take a
 * new one at any time, but the first half of it stays the same.
 */
export function sourceOf(ip: string | null): string {
  if (!ip) return 'unknown';
  if (!ip.includes(':')) return ip;
  const [head = '', tail] = ip.toLowerCase().split('::');
  const groups = head.split(':').filter(Boolean);
  if (tail !== undefined) {
    const last = tail.split(':').filter(Boolean);
    while (groups.length + last.length < 8) groups.push('0');
    groups.push(...last);
  }
  return groups
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ''))
    .join(':');
}

/** Only the page itself can connect, and not a copy of it somewhere else. */
export function isAllowed(origin: string | null, allowed: string | undefined): boolean {
  return origin !== null && (allowed ?? '').split(/\s+/).filter(Boolean).includes(origin);
}

/** A key must never go through the network in plain text. On the same computer, there is no network. */
export function isPrivate({ protocol, hostname }: URL): boolean {
  return protocol === 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
}
