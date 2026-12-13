import { describe, expect, it } from 'vitest';
import { inviteFromUrl, loadProfile } from './menu';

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

describe('loadProfile', () => {
  const storage = (value: string | null) => ({ getItem: () => value });

  it('has no character on a new device, so the creator shows', () => {
    expect(loadProfile(storage(null))).toBeNull();
    expect(loadProfile(storage('not json'))).toBeNull();
    expect(
      loadProfile(storage(JSON.stringify({ name: '', avatar: { species: 'cat' } }))),
    ).toBeNull();
  });

  it('returns the character made before', () => {
    const me = { name: 'Ann', avatar: { species: 'fox', fur: '#ff9f3a', outfit: '#3cc6c0' } };
    expect(loadProfile(storage(JSON.stringify(me)))).toEqual(me);
  });
});
