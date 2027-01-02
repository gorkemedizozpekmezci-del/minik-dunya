/** The few parts of the WebSocket protocol that a page on the same computer needs (RFC 6455). */
const FINAL = 0x80;
const MASKED = 0x80;
export const OPCODES = { more: 0, text: 1, binary: 2, close: 8, ping: 9, pong: 10 } as const;

export function writeFrame(opcode: number, data: Uint8Array): Buffer {
  const { length } = data;
  let header: Buffer;
  if (length < 126) header = Buffer.from([FINAL | opcode, length]);
  else if (length < 65_536) {
    header = Buffer.from([FINAL | opcode, 126, 0, 0]);
    header.writeUInt16BE(length, 2);
  } else {
    header = Buffer.from([FINAL | opcode, 127, 0, 0, 0, 0, 0, 0, 0, 0]);
    header.writeUInt32BE(length, 6);
  }
  return Buffer.concat([header, data]);
}

export interface Frame {
  opcode: number;
  isFinal: boolean;
  data: Buffer;
}

/** Cuts what comes from a page into frames. They can come in any pieces. */
export class FrameReader {
  private rest = Buffer.alloc(0);

  *read(chunk: Buffer): Generator<Frame> {
    this.rest = Buffer.concat([this.rest, chunk]);
    for (;;) {
      const { rest } = this;
      if (rest.length < 2) return;
      const [first, second] = [rest.readUInt8(0), rest.readUInt8(1)];
      const short = second & 127;
      const lengthSize = short === 126 ? 2 : short === 127 ? 8 : 0;
      const start = 2 + lengthSize + (second & MASKED ? 4 : 0);
      if (rest.length < start) return;
      const length =
        lengthSize === 2 ? rest.readUInt16BE(2) : lengthSize === 8 ? rest.readUInt32BE(6) : short;
      if (rest.length < start + length) return;
      const data = Buffer.from(rest.subarray(start, start + length));
      if (second & MASKED) {
        for (let i = 0; i < length; i++)
          data[i] = (data[i] ?? 0) ^ (rest[start - 4 + (i % 4)] ?? 0);
      }
      this.rest = rest.subarray(start + length);
      yield { opcode: first & 15, isFinal: (first & FINAL) !== 0, data };
    }
  }
}
