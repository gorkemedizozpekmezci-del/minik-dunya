/** Safe in links and files. Each character stands for six bits. */
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const VALUES = new Map(Array.from(ALPHABET, (character, value) => [character, value]));

export function encodeBytes(bytes: Uint8Array): string {
  let code = '';
  for (let at = 0; at < bytes.length; at += 3) {
    const [first = 0, second = 0, third = 0] = bytes.subarray(at, at + 3);
    const bits = (first << 16) | (second << 8) | third;
    const characters = Math.min(4, bytes.length - at + 1);
    for (let i = 0; i < characters; i++) code += ALPHABET.charAt((bits >> (18 - i * 6)) & 63);
  }
  return code;
}

/** The bytes, or `null` if this is no such code. */
export function decodeBytes(code: string): Uint8Array<ArrayBuffer> | null {
  if (code.length % 4 === 1) return null;
  const bytes = new Uint8Array(Math.floor((code.length * 3) / 4));
  let bits = 0;
  let count = 0;
  let next = 0;
  for (const character of code) {
    const value = VALUES.get(character);
    if (value === undefined) return null;
    bits = ((bits << 6) | value) & 0xffff;
    count += 6;
    if (count < 8) continue;
    count -= 8;
    bytes[next++] = (bits >> count) & 0xff;
  }
  return bytes;
}

async function run(
  bytes: Uint8Array<ArrayBuffer>,
  stream: CompressionStream | DecompressionStream,
  limit: number,
): Promise<Uint8Array<ArrayBuffer> | null> {
  const result = new Uint8Array(limit);
  let length = 0;
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return result.slice(0, length);
    if (length + value.length > limit) {
      // Whatever is still to come is never unpacked.
      await reader.cancel();
      return null;
    }
    result.set(value, length);
    length += value.length;
  }
}

export async function pack(bytes: Uint8Array): Promise<Uint8Array> {
  const packed = await run(
    bytes.slice(),
    new CompressionStream('deflate-raw'),
    bytes.length * 2 + 100,
  );
  return packed as Uint8Array;
}

/** Gives up as soon as there are more bytes than expected, so that nothing can fill the memory. */
export async function unpack(
  bytes: Uint8Array<ArrayBuffer>,
  limit: number,
): Promise<Uint8Array | null> {
  try {
    return await run(bytes, new DecompressionStream('deflate-raw'), limit);
  } catch {
    return null;
  }
}
