import { describe, expect, it } from 'vitest';
import { isUntouchedDraft } from './ai';

describe('isUntouchedDraft', () => {
  const draft = { drafted_by_ai: true, version: 1, client_status: 'not_shared', media: [] };
  it('is true for a fresh AI draft', () => expect(isUntouchedDraft(draft)).toBe(true));
  it('is false once edited', () => expect(isUntouchedDraft({ ...draft, version: 2 })).toBe(false));
  it('is false with media attached', () => expect(isUntouchedDraft({ ...draft, media: [{ key: 'x' }] })).toBe(false));
  it('is false for hand-made posts', () => expect(isUntouchedDraft({ ...draft, drafted_by_ai: false })).toBe(false));
});
