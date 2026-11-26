// The sign in, password and public pages: every box has a name, a mistake is said, and the website promises only what the app does.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const auth = { signIn: vi.fn(), signUp: vi.fn(), changeOwnPassword: vi.fn(async () => ({ ok: true })), signOut: vi.fn(), hasUsers: true, hasSuper: true, user: { email: 'new@example.com', name: 'New Person', role: 'student' } };
vi.mock('../Context/AuthContext', () => ({ useAuth: () => auth }));

import { AuthPage } from '../components/auth/AuthPage';
import { ForcePasswordChange } from '../components/auth/ForcePasswordChange';
import { LandingPage } from '../components/landing/LandingPage';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('the sign in', () => {
  it('names its boxes, says what is missing under the box, and says which tab is chosen', () => {
    render(<AuthPage />);
    press('Sign In as Coaching Admin');
    const email = screen.getByLabelText('Email Address');
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(email.getAttribute('aria-describedby') as string)?.textContent).toBe('Email is required');
    expect(screen.getByLabelText('Password')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Coaching Admin' }).getAttribute('aria-pressed')).toBe('true');
    press('Teacher / Student');
    expect(screen.getByRole('button', { name: 'Teacher / Student' }).getAttribute('aria-pressed')).toBe('true');
    expect(auth.signIn).not.toHaveBeenCalled();
  });

  it('the page of the Super Admin promises only what its screen does', () => {
    render(<AuthPage only="super" />);
    expect(screen.getByText('See who runs each coaching and how big it is')).not.toBeNull();
    expect(document.body.textContent).not.toMatch(/subscription/i);
    press('Forgot your password?');
    for (const name of ['Super Admin email', 'New password', 'New password again']) expect(screen.getByLabelText(name)).not.toBeNull();
  });
});

describe('the password that must be changed', () => {
  it('checks the new password first and sends the change once it is right', () => {
    render(<ForcePasswordChange />);
    type('Current password', 'First#12345');
    type('New password', 'short');
    press('Save my password');
    expect(screen.getByRole('alert').textContent).toContain('at least 8 characters');
    type('New password', 'Better#12345');
    type('New password again', 'Other#12345');
    press('Save my password');
    expect(screen.getByRole('alert').textContent).toContain('do not match');
    expect(auth.changeOwnPassword).not.toHaveBeenCalled();
    type('New password again', 'Better#12345');
    press('Save my password');
    expect(auth.changeOwnPassword).toHaveBeenCalledWith('First#12345', 'Better#12345');
  });
});

describe('the words of the website', () => {
  it('speak of PDF and Excel and of five kinds of people, never of CSV or subscriptions', () => {
    render(<LandingPage />);
    const words = document.body.textContent ?? '';
    expect(words).toContain('Download as PDF or Excel, or print.');
    expect(words).toContain('five kinds of people');
    expect(words).not.toMatch(/CSV|subscription|on or off|off or on/i);
  }, 20000);
});
