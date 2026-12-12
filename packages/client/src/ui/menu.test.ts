import { describe, expect, it } from 'vitest';
import { inviteFromUrl } from './menu';

describe('inviteFromUrl', () => {
  it('reads a ?join= invite code and normalizes it', () => {
    expect(inviteFromUrl('?join=ab3k9z')).toBe('AB3K9Z');
  });

  it('ignores missing or malformed codes', () => {
    expect(inviteFromUrl('')).toBeNull();
    expect(inviteFromUrl('?join=<script>')).toBeNull();
    expect(inviteFromUrl('?join=TOOLONG1')).toBeNull();
  });
});
