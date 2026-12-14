import { describe, expect, it } from 'vitest';
import { crc32, makeCsv, makeXlsx, zip } from './xlsx';

const text = (b: Uint8Array) => new TextDecoder().decode(b);

describe('xlsx without a library', () => {
  it('computes the standard CRC-32', () => {
    expect(crc32(new TextEncoder().encode('abc'))).toBe(0x352441c2);
    expect(crc32(new TextEncoder().encode('The quick brown fox jumps over the lazy dog'))).toBe(
      0x414fa339,
    );
  });

  it('writes a stored zip with local headers and an end record', () => {
    const z = zip([{ name: 'a.txt', data: new TextEncoder().encode('hi') }]);
    const view = new DataView(z.buffer);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    expect(view.getUint32(z.length - 22, true)).toBe(0x06054b50);
    expect(view.getUint16(z.length - 22 + 10, true)).toBe(1);
  });

  it('puts each sheet, right-to-left, with escaped Arabic text and numbers', () => {
    const out = text(
      makeXlsx(
        [
          {
            name: 'الالتزام/يومي',
            rows: [
              ['اليوم', 'المستحق'],
              ['<أ & ب>', 12],
            ],
          },
        ],
        { rtl: true },
      ),
    );
    expect(out).toContain('xl/worksheets/sheet1.xml');
    expect(out).toContain('rightToLeft="1"');
    expect(out).toContain('&lt;أ &amp; ب&gt;');
    expect(out).toContain('<v>12</v>');
    expect(out).toContain('name="الالتزام يومي"');
  });

  it('quotes CSV cells that need it and starts with a BOM', () => {
    expect(makeCsv([['a,b', 'c"d', 3]])).toBe('﻿"a,b","c""d",3');
  });
});
