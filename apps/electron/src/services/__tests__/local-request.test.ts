import { describe, expect, it } from 'vitest';
import { isLocalRequest } from '../local-request';

describe('isLocalRequest', () => {
  it('lets local programs in', () => {
    expect(isLocalRequest({ host: '127.0.0.1:7824' })).toBe(true);
    expect(isLocalRequest({ host: 'localhost:7824' })).toBe(true);
    expect(isLocalRequest({ host: '[::1]:7824' })).toBe(true);
    expect(isLocalRequest({ host: '127.0.0.1:7824', origin: 'http://localhost:5173' })).toBe(true);
  });

  it('keeps web pages out', () => {
    expect(isLocalRequest({ host: '127.0.0.1:7824', origin: 'https://example.com' })).toBe(false);
    expect(isLocalRequest({ host: '127.0.0.1:7824', origin: 'http://localhost.example.com' })).toBe(false);
    expect(isLocalRequest({ host: '127.0.0.1:7824', origin: 'null' })).toBe(false);
  });

  it('keeps out a domain that was pointed at this computer', () => {
    expect(isLocalRequest({ host: 'example.com:7824' })).toBe(false);
    expect(isLocalRequest({})).toBe(false);
  });
});
