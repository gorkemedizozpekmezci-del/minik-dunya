/** Safe in links and files. Each character stands for six bits. */
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const CODES = new TextEncoder().encode(ALPHABET);
const VALUES = new Map(Array.from(ALPHABET, (character, value) => [character, value]));

export function encodeBytes(bytes: Uint8Array): string {
  const { length } = bytes;
  const codes = new Uint8Array(Math.ceil((length * 4) / 3));
  let next = 0;
  for (let at = 0; at < length; at += 3) {
    // Beyond the end there is nothing, and nothing is written there either.
    const bits = ((bytes[at] as number) << 16) | ((bytes[at + 1] ?? 0) << 8) | (bytes[at + 2] ?? 0);
    codes[next++] = CODES[bits >> 18] as number;
    codes[next++] = CODES[(bits >> 12) & 63] as number;
    codes[next++] = CODES[(bits >> 6) & 63] as number;
    codes[next++] = CODES[bits & 63] as number;
  }
  return new TextDecoder().decode(codes);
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
