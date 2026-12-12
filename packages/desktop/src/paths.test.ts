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
