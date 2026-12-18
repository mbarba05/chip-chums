import { parseFileList } from './gameFiles';
import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy, safeAssetPath } from './paths';

describe('safeAssetPath', () => {
  it('maps URL paths to files in the client folder', () => {
    expect(safeAssetPath('/')).toBe('index.html');
    expect(safeAssetPath('/assets/index-abc.js')).toBe('assets/index-abc.js');
    expect(safeAssetPath('/assets/a%20b.css')).toBe('assets/a b.css');
  });

  it('refuses paths that try to leave the folder', () => {
    expect(safeAssetPath('/../secret.txt')).toBeNull();
    expect(safeAssetPath('/assets/%2e%2e/%2e%2e/x')).toBeNull();
    expect(safeAssetPath('/..%5c..%5cwindows')).toBeNull();
    expect(safeAssetPath('/C:/Windows/win.ini')).toBeNull();
    expect(safeAssetPath('/%E0%A4%A')).toBeNull(); // malformed escape
  });
});

describe('contentSecurityPolicy', () => {
  it('allows only the app itself plus WebSockets', () => {
    expect(contentSecurityPolicy).toContain("script-src 'self'");
    expect(contentSecurityPolicy).not.toContain('unsafe-eval');
    expect(contentSecurityPolicy).toContain('connect-src');
  });
});

describe('the game file list', () => {
  const hash = 'a'.repeat(64);
  it('takes a good list', () => {
    const list = { build: 'abc123', files: { 'index.html': hash, 'assets/x.js': hash } };
    expect(parseFileList(list)).toEqual(list);
  });
  it('refuses paths that leave the folder, bad hashes and odd build names', () => {
    expect(parseFileList({ build: 'a', files: { 'index.html': hash, '../x': hash } })).toBeNull();
    expect(parseFileList({ build: 'a', files: { 'index.html': hash, 'C:/x': hash } })).toBeNull();
    expect(parseFileList({ build: 'a', files: { 'index.html': 'nope' } })).toBeNull();
    expect(parseFileList({ build: '../a', files: { 'index.html': hash } })).toBeNull();
    expect(parseFileList({ build: 'a', files: { 'x.js': hash } })).toBeNull();
    expect(parseFileList(null)).toBeNull();
  });
});
