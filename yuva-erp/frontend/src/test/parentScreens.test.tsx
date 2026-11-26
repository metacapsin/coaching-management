// The parent's sign-in page: the boxes have names, a mistake is said aloud, and it signs in as a parent only.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const signIn = vi.fn(async () => ({ ok: false as const, error: 'Incorrect email or password.' }));
vi.mock('../Context/AuthContext', () => ({ useAuth: () => ({ signIn }) }));

import { ParentLoginPage } from '../components/auth/ParentLoginPage';

afterEach(() => {
  cleanup();
  signIn.mockClear();
});

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('the sign-in page of the parents', () => {
  it('says what is wrong before anything is sent', () => {
    render(<ParentLoginPage />);
    press('Sign In as Parent');
    expect(screen.getByRole('alert').textContent).toBe('Enter a valid email address.');
    fireEvent.change(screen.getByLabelText('Email Address'), { target: { value: 'parent@example.com' } });
    press('Sign In as Parent');
    expect(screen.getByRole('alert').textContent).toBe('Enter your password.');
    expect(signIn).not.toHaveBeenCalled();
  });

  it('signs in through the parent door, remembered or not, and shows the answer of the server', async () => {
    render(<ParentLoginPage />);
    fireEvent.change(screen.getByLabelText('Email Address'), { target: { value: ' parent@example.com ' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Secret#123' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Keep me signed in on this device' }));
    press('Sign In as Parent');
    expect(signIn).toHaveBeenCalledWith({ email: 'parent@example.com', password: 'Secret#123', remember: false, portal: 'parent' });
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Incorrect email or password.'));
  });

  it('the forgotten password box has a name for its field and can be closed', () => {
    render(<ParentLoginPage />);
    press('Forgot your password?');
    expect(screen.getByLabelText('Email for the code')).not.toBeNull();
    press('Cancel');
    expect(screen.queryByLabelText('Email for the code')).toBeNull();
  });
});
