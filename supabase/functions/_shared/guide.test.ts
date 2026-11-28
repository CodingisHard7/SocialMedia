import { replaceSection, sectionBody } from './guide.ts';
const assertEquals = (a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} !== ${JSON.stringify(b)}`); };

const guide = '## Format\n1080×1350.\n\n## Typography\nHeadlines in Oswald, 90px.\nBody in Lato.\n\n## Color\nRed #C0392B.\n';

Deno.test('reads a section', () => {
  assertEquals(sectionBody(guide, 'Typography'), 'Headlines in Oswald, 90px.\nBody in Lato.');
  assertEquals(sectionBody(guide, 'Logo'), null);
});

Deno.test('replaces only that section', () => {
  const out = replaceSection(guide, 'Typography', 'Headlines in Bebas Neue, 90px.\nBody in Gotham.');
  assertEquals(out, '## Format\n1080×1350.\n\n## Typography\nHeadlines in Bebas Neue, 90px.\nBody in Gotham.\n\n## Color\nRed #C0392B.\n');
});

Deno.test('replaces the last section', () => {
  const out = replaceSection('## Color\nRed.\n\n## Typography\nOld.', 'Typography', 'New.');
  assertEquals(out, '## Color\nRed.\n\n## Typography\nNew.\n');
});

Deno.test('adds a missing section after Layouts', () => {
  const out = replaceSection('## Format\nA\n\n## Layouts we use\nB\n\n## Color\nC\n', 'Typography', 'T');
  assertEquals(out, '## Format\nA\n\n## Layouts we use\nB\n\n## Typography\nT\n\n## Color\nC\n');
});
