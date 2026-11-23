import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

vi.mock('../i18n/LangContext', () => ({ useLang: () => ({ t: (x: string) => x }) }));
const registerCoaching = vi.fn(async () => ({ ok: true }));
vi.mock('../components/utils/api', () => ({
  registerCoaching: (...a: unknown[]) => (registerCoaching as any)(...a),
  ApiError: class ApiError extends Error {}
}));

import { AddCoachingModal } from '../components/auth/AddCoachingModal';

afterEach(() => {
  cleanup();
  registerCoaching.mockClear();
});

const type = (placeholder: string, value: string) => fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value } });
const button = (name: RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;

describe('Add your coaching: a step goes on only when every detail of it is filled', () => {
  it('step 1 needs the name AND the city; the button works only then', () => {
    render(<AddCoachingModal onClose={() => {}} />);
    expect(button(/Continue/).disabled).toBe(true);
    expect(screen.getByRole('status').textContent).toContain('Name of your coaching');
    expect(screen.getByRole('status').textContent).toContain('City / area');
    type('e.g. Sunrise Classes', 'Sunrise Classes');
    expect(button(/Continue/).disabled).toBe(true); // the city is missing
    expect(screen.getByRole('status').textContent).toContain('City / area');
    type('e.g. Kota', 'Kota');
    expect(button(/Continue/).disabled).toBe(false);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('step 2 needs the name, a 10 digit mobile number and an email; step 3 the two same passwords; nothing is sent before', async () => {
    render(<AddCoachingModal onClose={() => {}} />);
    type('e.g. Sunrise Classes', 'Sunrise Classes');
    type('e.g. Kota', 'Kota');
    fireEvent.click(button(/Continue/));
    expect(screen.getByText(/Step 2 of 3/)).not.toBeNull();
    expect(button(/Continue/).disabled).toBe(true);
    type('e.g. Rakesh Sharma', 'Rakesh Sharma');
    type('98765 43210', '98765');
    expect(button(/Continue/).disabled).toBe(true); // only 5 digits
    type('98765 43210', '9876543210');
    expect(button(/Continue/).disabled).toBe(true); // no email yet
    type('you@example.com', 'rakesh@example.com');
    expect(button(/Continue/).disabled).toBe(false);
    fireEvent.click(button(/Continue/));
    expect(screen.getByText(/Step 3 of 3/)).not.toBeNull();
    expect(button(/Send request/).disabled).toBe(true);
    type('At least 8 characters', 'Strong#12345');
    expect(button(/Send request/).disabled).toBe(true); // the second password is missing
    type('Write it again', 'Different#1');
    expect(button(/Send request/).disabled).toBe(true); // not the same
    expect(registerCoaching).not.toHaveBeenCalled();
    type('Write it again', 'Strong#12345');
    expect(button(/Send request/).disabled).toBe(false);
    fireEvent.click(button(/Send request/));
    await waitFor(() => expect(registerCoaching).toHaveBeenCalledTimes(1));
    expect(registerCoaching).toHaveBeenCalledWith(expect.objectContaining({ coachingName: 'Sunrise Classes', city: 'Kota', phone: '9876543210', email: 'rakesh@example.com' }));
  });

  it('the Enter key does not go on with a missing detail either', () => {
    render(<AddCoachingModal onClose={() => {}} />);
    type('e.g. Sunrise Classes', 'Sunrise Classes');
    fireEvent.submit(screen.getByPlaceholderText('e.g. Kota').closest('form') as HTMLFormElement);
    expect(screen.getByText(/Step 1 of 3/)).not.toBeNull();
    expect(screen.getByText('Write the city or area of your coaching')).not.toBeNull();
  });
});
