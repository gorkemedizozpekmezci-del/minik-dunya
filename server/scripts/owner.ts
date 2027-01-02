// Commands for the owner of the shared world:
//
//   node server/scripts/owner.ts status
//   node server/scripts/owner.ts pause | resume | clear-notes
//   node server/scripts/owner.ts back <time of a safe point, as told by status>
//
// The address is in WORLD_URL, and the key in OWNER_KEY. Never write the key into a file or a command:
// without OWNER_KEY, this asks for it and does not show it.
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';

const [command = 'status', time] = process.argv.slice(2);
const address = process.env['WORLD_URL'];
if (!address) throw new Error('WORLD_URL is missing, such as https://name.workers.dev');
const url = new URL('/owner', address);
if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) {
  throw new Error('The key must not go through the network without https.');
}

async function askForKey(): Promise<string> {
  process.stdout.write('Key: ');
  const silent = new Writable({
    write: (_data, _encoding, done) => {
      done();
    },
  });
  const lines = createInterface({ input: process.stdin, output: silent, terminal: true });
  const key = await new Promise<string>((resolve) => {
    lines.question('', resolve);
  });
  lines.close();
  process.stdout.write('\n');
  return key.trim();
}

const response = await fetch(url, {
  method: 'POST',
  // Another address would get the key too.
  redirect: 'error',
  headers: { Authorization: `Bearer ${process.env['OWNER_KEY'] ?? (await askForKey())}` },
  body: JSON.stringify(command === 'back' ? { command, time: Number(time) } : { command }),
});
const text = await response.text();
console.log(response.ok ? JSON.stringify(JSON.parse(text), null, 2) : `${response.status} ${text}`);
if (!response.ok) process.exitCode = 1;
