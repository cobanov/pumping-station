import { crc32, deflateSync } from 'node:zlib';

/** Minimal 8-bit PNG writer. Row 0 of the data is the first row of the file. */
export function encodePng(width: number, height: number, channels: 3 | 4, data: Uint8Array): Buffer {
  const stride = width * channels;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const o = y * (stride + 1);
    // Paeth-free "up" filter: cheap, and good enough for noisy textures
    raw[o] = y ? 2 : 0;
    for (let i = 0; i < stride; i++) {
      raw[o + 1 + i] = y ? data[y * stride + i] - data[(y - 1) * stride + i] : data[i];
    }
  }
  const chunk = (type: string, body: Buffer) => {
    const out = Buffer.alloc(body.length + 12);
    out.writeUInt32BE(body.length, 0);
    out.write(type, 4, 'latin1');
    body.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, channels === 4 ? 6 : 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}
