import { describe, it, expect } from 'vitest';
import { isMobile } from '../components/utils/helpers';

describe('a mobile number', () => {
  it('starts with 6 to 9 for an Indian number; another country is left alone', () => {
    for (const ok of ['9812345670', '6000000000', '+91 98123 45670', '09812345670', '+971 50 123 45678']) expect(isMobile(ok), ok).toBe(true);
    for (const no of ['1234567890', '+91 12345 67890', '0123456789', '98123', '']) expect(isMobile(no), no).toBe(false);
  });
});
