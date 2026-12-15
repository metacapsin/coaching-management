import { describe, expect, it } from 'vitest';
import { chatLink } from '../components/landing/LandingPage';

describe('the WhatsApp button of a coaching card', () => {
  it('opens the app on a phone and the chat of WhatsApp Web on a computer', () => {
    expect(chatLink('99314 05027', 'Hi', 'Mozilla/5.0 (Linux; Android 14)')).toBe('https://wa.me/919931405027?text=Hi');
    expect(chatLink('99314 05027', 'Hi', 'Mozilla/5.0 (Windows NT 10.0)')).toBe('https://web.whatsapp.com/send?phone=919931405027&text=Hi');
  });
});
