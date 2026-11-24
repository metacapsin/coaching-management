import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

// The login page reads the sign-in state from the AuthContext: a fake one is used here
const auth = { signIn: vi.fn(), signUp: vi.fn(), registerStudent: vi.fn(), registerTeacher: vi.fn(), hasUsers: true, hasSuper: true };
vi.mock('../Context/AuthContext', () => ({ useAuth: () => auth }));

import { AuthPage } from '../components/auth/AuthPage';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { Pager } from '../components/ui/Pager';
import { ModalShell } from '../components/ui/ModalShell';

beforeEach(() => {
  auth.hasUsers = true;
  auth.hasSuper = true;
  window.matchMedia =
    window.matchMedia || ((() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia);
});
afterEach(cleanup);

describe('login page', () => {
  it('has two tabs (no Super Admin tab: that login has its own page) and starts on the Coaching Admin sign in', () => {
    render(<AuthPage />);
    expect(screen.queryByRole('button', { name: 'Super Admin' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Coaching Admin' })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Teacher / Student' })).not.toBeNull();
    expect(screen.getByText('Sign in as Coaching Admin to continue.')).not.toBeNull();
    expect(screen.getByText(/Register your coaching/)).not.toBeNull();
    expect(screen.queryByText(/There is no Super Admin yet/)).toBeNull();
  });

  it('the main page points to the Super Admin page when there is no Super Admin yet', () => {
    auth.hasSuper = false;
    render(<AuthPage />);
    expect(screen.getByText(/There is no Super Admin yet/)).not.toBeNull();
    expect(screen.getByRole('link', { name: /Create it on the Super Admin page/ }).getAttribute('href')).toBe('/super');
  });

  it('the Super Admin page asks to create the Super Admin first when there is none', () => {
    auth.hasSuper = false;
    render(<AuthPage only="super" />);
    expect(screen.getByRole('heading', { name: 'Create the Super Admin' })).not.toBeNull();
    expect(screen.getByText('Confirm Password')).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Coaching Admin' })).toBeNull(); // no tabs on this page
  });

  it('the Super Admin page shows the sign in with "Forgot your password?" once the Super Admin exists, and a way back', () => {
    render(<AuthPage only="super" />);
    expect(screen.getByText('Sign in as Super Admin to continue.')).not.toBeNull();
    expect(screen.getByText('Forgot your password?')).not.toBeNull();
    expect(screen.getByRole('link', { name: /Back to the website/ }).getAttribute('href')).toBe('/');
  });

  it('has no "Create an account" for teachers and students (the principal makes the accounts)', () => {
    render(<AuthPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Teacher / Student' }));
    expect(screen.queryByText('Create an account')).toBeNull();
  });
});

describe('small parts', () => {
  it('the theme button switches the dark look and remembers it', () => {
    localStorage.clear();
    render(<ThemeToggle />);
    fireEvent.click(screen.getByRole('button'));
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(localStorage.getItem('academia_os_theme_v1')).toBe('dark');
    fireEvent.click(screen.getByRole('button'));
    expect(document.documentElement.classList.contains('dark')).toBe(false);
  });

  it('a pop-up closes with the Escape key', () => {
    const onClose = vi.fn();
    render(
      <ModalShell title="Test window" onClose={onClose}>
        <p>content</p>
      </ModalShell>
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
  });

  it('the pager shows the range and goes to the next page', () => {
    const onPage = vi.fn();
    render(<Pager page={1} pages={3} from={1} to={20} total={55} onPage={onPage} />);
    expect(screen.getByText(/of 55/)).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(onPage).toHaveBeenCalledWith(2);
  });
});
