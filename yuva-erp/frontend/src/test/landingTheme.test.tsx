import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

// The sign in form in the top part reads the sign in state: a fake one
const auth = { signIn: vi.fn(), signUp: vi.fn(), registerStudent: vi.fn(), registerTeacher: vi.fn(), hasUsers: true, hasSuper: true };
vi.mock('../Context/AuthContext', () => ({ useAuth: () => auth }));

import { LandingPage } from '../components/landing/LandingPage';

beforeEach(() => {
  localStorage.clear();
  document.documentElement.classList.remove('dark');
  window.matchMedia =
    window.matchMedia || ((() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia);
});
afterEach(cleanup);

describe('the home page and the light / dark look', () => {
  it('has a sun / moon button in the top bar; the page starts dark and the button makes it light', () => {
    render(<LandingPage />);
    const header = document.querySelector('header') as HTMLElement;
    // nobody chose a look yet: the home page starts dark (as it always did)
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    const toLight = within(header).getByRole('button', { name: 'Switch to light mode' });
    fireEvent.click(toLight);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(localStorage.getItem('academia_os_theme_v1')).toBe('light'); // the choice is remembered
    fireEvent.click(within(header).getByRole('button', { name: 'Switch to dark mode' }));
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('keeps the look the person chose before', () => {
    localStorage.setItem('academia_os_theme_v1', 'light');
    render(<LandingPage />);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(screen.getByRole('button', { name: 'Switch to dark mode' })).not.toBeNull();
  });
});
