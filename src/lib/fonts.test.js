import { describe, expect, it } from 'vitest';
import { fontFromFileName, fontRolesText, fontsSignature, normalizeFonts } from './fonts';

describe('brand fonts', () => {
  it('reads family, weight and style from a font file name', () => {
    expect(fontFromFileName('Gotham-BoldItalic.woff2')).toEqual({ family: 'Gotham', weight: 700, style: 'italic', format: 'woff2' });
    expect(fontFromFileName('BrandonGrotesque_Regular.otf')).toMatchObject({ family: 'Brandon Grotesque', weight: 400, style: 'normal' });
    expect(fontFromFileName('Inter-SemiBold.ttf')).toMatchObject({ family: 'Inter', weight: 600 });
    expect(fontFromFileName('notes.pdf')).toBeNull();
  });
  it('cleans the list: no duplicates, uploads need files, at most 6', () => {
    const out = normalizeFonts([
      { family: 'Bebas Neue', role: 'headline', source: 'google' },
      { family: 'bebas neue', role: 'body', source: 'google' },
      { family: 'Gotham', role: 'body', source: 'upload', files: [] },
      { family: 'Brand<script>', role: 'nope', source: 'google' },
    ]);
    expect(out).toEqual([{ family: 'Bebas Neue', role: 'headline', source: 'google' }, { family: 'Brandscript', role: 'body', source: 'google' }]);
  });
  it('describes roles for the AI', () => {
    expect(fontRolesText([{ family: 'Bebas Neue', role: 'headline' }, { family: 'Inter', role: 'body' }])).toBe("headlines in 'Bebas Neue'; body text in 'Inter'");
  });
});

describe('font changes', () => {
  it('ignores order and extra weights, notices family or job changes', () => {
    const a = [{ family: 'Inter', role: 'body', source: 'google' }, { family: 'Bebas Neue', role: 'headline', source: 'google' }];
    expect(fontsSignature(a)).toBe(fontsSignature([...a].reverse()));
    expect(fontsSignature(a)).not.toBe(fontsSignature([{ ...a[0], role: 'headline' }, a[1]]));
  });
});
