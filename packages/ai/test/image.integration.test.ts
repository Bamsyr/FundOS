/**
 * Unit tests for the image provider — the URL builder and, critically, the
 * `isAllowedImageUrl` guard that decides which founder-supplied URLs may be
 * stored and later rendered in other users' browsers.
 *
 * Runs against the built artifact (../dist).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { imageUrlFor, isAllowedImageUrl } from '../dist/index.js';

describe('imageUrlFor', () => {
  it('builds a Pollinations URL with encoded prompt + sizing/seed', () => {
    const url = imageUrlFor('a fintech app for SMEs / Europe', { width: 800, height: 450, seed: 7 });
    expect(url.startsWith('https://image.pollinations.ai/prompt/')).toBe(true);
    expect(url).toContain('width=800');
    expect(url).toContain('height=450');
    expect(url).toContain('seed=7');
    // The prompt must be encoded (no raw spaces or slashes leaking into the path).
    expect(url).not.toMatch(/prompt\/[^?]* /);
  });
});

describe('isAllowedImageUrl — security guard', () => {
  it('accepts https URLs on the provider host', () => {
    expect(isAllowedImageUrl('https://image.pollinations.ai/prompt/x?width=1')).toBe(true);
    expect(isAllowedImageUrl('https://pollinations.ai/anything.jpg')).toBe(true);
  });

  it('rejects other hosts, non-https, and non-image schemes', () => {
    expect(isAllowedImageUrl('https://evil.com/x.jpg')).toBe(false);
    expect(isAllowedImageUrl('http://image.pollinations.ai/x')).toBe(false); // http on remote host
    expect(isAllowedImageUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedImageUrl('data:image/png;base64,AAAA')).toBe(false);
    expect(isAllowedImageUrl('not a url')).toBe(false);
    expect(isAllowedImageUrl('')).toBe(false);
  });

  it('rejects look-alike hosts (no suffix confusion)', () => {
    expect(isAllowedImageUrl('https://image.pollinations.ai.evil.com/x')).toBe(false);
    expect(isAllowedImageUrl('https://notpollinations.ai/x')).toBe(false);
  });

  it('rejects absurdly long URLs', () => {
    expect(isAllowedImageUrl(`https://image.pollinations.ai/prompt/${'a'.repeat(3000)}`)).toBe(false);
  });
});
