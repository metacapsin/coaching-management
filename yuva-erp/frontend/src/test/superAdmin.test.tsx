// The screen of the Super Admin: every action it offers calls the server as before, and it shows nothing from inside a coaching.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const signOut = vi.fn(async () => {});
const changeOwnEmail = vi.fn(async () => ({ ok: true }));
const auth = { user: { id: 'u0', name: 'Asha Super', email: 'asha@x.test', role: 'super' }, signOut, changeOwnEmail };
vi.mock('../Context/AuthContext', () => ({ useAuth: () => auth }));

const org = (id: string, name: string, over: Record<string, unknown> = {}) => ({
  id,
  name,
  city: 'Kota',
  status: 'active',
  createdAt: '2026-11-01T00:00:00Z',
  admin: { id: `a-${id}`, name: `Owner ${name}`, email: `${id}@x.test`, phone: '9876543210' },
  principalOnline: true,
  students: 6,
  teachers: 2,
  principals: 1,
  accounts: 9,
  ...over
});
const ORGS = [
  org('c1', 'Alpha Classes'),
  org('c2', 'Beta Point', { status: 'pending', city: 'Indore', students: 0, teachers: 0 }),
  org('c3', 'Gamma Hub', { status: 'suspended', students: 1 }),
  org('c4', 'Delta Home', { principalOnline: false, students: 0 })
];

const calls: [string, string, unknown][] = [];
vi.mock('../components/utils/api', async importOriginal => {
  const real = await importOriginal<typeof import('../components/utils/api')>();
  return {
    ...real,
    request: (method: string, path: string, body?: unknown) => {
      calls.push([method, path, body]);
      if (path === '/super/orgs' && method === 'GET') return Promise.resolve({ orgs: ORGS, income: { thisMonth: 0, total: 0 } });
      if (path.startsWith('/super/audit')) return Promise.resolve({ entries: [{ at: '2026-11-02T10:00:00Z', name: 'Asha Super', action: 'coaching-approve', detail: 'Alpha Classes' }] });
      return Promise.resolve({ notified: 'sent' });
    }
  };
});

import { SuperAdminApp } from '../components/super/SuperAdminApp';

const written = () => calls.filter(c => c[0] !== 'GET');
const open = async () => {
  render(<SuperAdminApp />);
  await waitFor(() => expect(screen.getAllByText('Alpha Classes').length).toBeGreaterThan(0));
};
const card = (name: string) => screen.getByRole('heading', { level: 3, name }).closest('[data-coaching]') as HTMLElement;
const cards = () => [...document.querySelectorAll('[data-coaching] h3')].map(h => h.textContent);

beforeEach(() => {
  calls.length = 0;
  signOut.mockClear();
});
afterEach(cleanup);

describe('the Super Admin screen', () => {
  it('shows the numbers, the waiting request and every coaching with its state; no page of a coaching', async () => {
    await open();
    expect(screen.getByRole('heading', { level: 1, name: 'Coachings' })).not.toBeNull();
    expect(screen.getByText('Requests waiting for your approval (1)')).not.toBeNull();
    expect(cards()).toEqual(['Alpha Classes', 'Beta Point', 'Gamma Hub', 'Delta Home']);
    expect(within(card('Alpha Classes')).getByText('Active')).not.toBeNull();
    expect(within(card('Beta Point')).getByText('Waiting for approval')).not.toBeNull();
    expect(within(card('Gamma Hub')).getAllByText('Switched off').length).toBeGreaterThan(0);
    expect(within(card('Delta Home')).getByText('Inactive')).not.toBeNull();
    expect(document.querySelector('aside, nav')).toBeNull(); // the menu of a coaching is not here
    expect(screen.queryByText(/Admissions|Fees & Invoicing/)).toBeNull();
  });

  it('search and the state filter narrow the list', async () => {
    await open();
    const search = screen.getByPlaceholderText(/Search by coaching/);
    fireEvent.change(search, { target: { value: 'indore' } });
    expect(cards()).toEqual(['Beta Point']);
    fireEvent.change(search, { target: { value: 'nothing like this' } });
    expect(cards()).toEqual([]);
    expect(screen.getByText('No coaching matches')).not.toBeNull(); // (there are coachings: the search found none)
    fireEvent.change(search, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /^Waiting for approval\s*1/ })); // the number at the top
    expect(cards()).toEqual(['Beta Point']);
    fireEvent.click(screen.getByRole('button', { name: /^Active\s*1/ }));
    expect(cards()).toEqual(['Alpha Classes']);
    fireEvent.click(screen.getByRole('button', { name: /^Coachings\s*3/ }));
    expect(cards().length).toBe(4);
  });

  it('Approve sends the approval; Reject asks first and keeps the request on Cancel', async () => {
    await open();
    fireEvent.click(within(card('Beta Point')).getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(screen.getByText(/Beta Point was approved/)).not.toBeNull());
    expect(written()).toEqual([['POST', '/super/orgs/c2/approve', {}]]);

    calls.length = 0;
    const ask = vi.spyOn(window, 'prompt').mockReturnValueOnce(null);
    fireEvent.click(screen.getAllByRole('button', { name: 'Reject' })[0]);
    expect(written()).toEqual([]);
    ask.mockReturnValueOnce(' not now ');
    fireEvent.click(screen.getAllByRole('button', { name: 'Reject' })[0]);
    await waitFor(() => expect(written()).toEqual([['POST', '/super/orgs/c2/reject', { reason: 'not now' }]]));
    ask.mockRestore();
  });

  it('Switch on activates a coaching that was switched off', async () => {
    await open();
    fireEvent.click(within(card('Gamma Hub')).getByRole('button', { name: /Switch on/ }));
    await waitFor(() => expect(written()).toEqual([['POST', '/super/orgs/c3/activate', {}]]));
  });

  it('Delete needs the exact name and the own password', async () => {
    await open();
    fireEvent.click(within(card('Alpha Classes')).getByRole('button', { name: /Delete/ }));
    const box = screen.getByRole('dialog', { name: 'Delete this coaching?' });
    expect(box.textContent).toContain('all 9 accounts');
    const go = within(box).getByRole('button', { name: 'Delete everything' }) as HTMLButtonElement;
    expect(go.disabled).toBe(true);
    const [name, password] = [...box.querySelectorAll('input')];
    fireEvent.change(name, { target: { value: 'Alpha Classes' } });
    expect(go.disabled).toBe(true);
    fireEvent.change(password, { target: { value: 'Secret#123' } });
    expect(go.disabled).toBe(false);
    fireEvent.click(go);
    await waitFor(() => expect(written()).toEqual([['DELETE', '/super/orgs/c1', { confirmName: 'Alpha Classes', password: 'Secret#123' }]]));
  });

  it('My account changes the password; sign out signs out', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Asha Super' }));
    const box = screen.getByRole('dialog', { name: 'My account' });
    fireEvent.change(within(box).getByLabelText('Password now'), { target: { value: 'Old#12345' } });
    fireEvent.change(within(box).getByLabelText('Password you want'), { target: { value: 'New#12345' } });
    fireEvent.click(within(box).getByRole('button', { name: 'Change' }));
    await waitFor(() => expect(written()).toEqual([['POST', '/auth/change-password', { currentPassword: 'Old#12345', newPassword: 'New#12345' }]]));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(signOut).toHaveBeenCalled();
  });

  it('a newer message stays its full time (the timer of an older one does not hide it)', async () => {
    await open();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fireEvent.click(within(card('Gamma Hub')).getByRole('button', { name: /Switch on/ }));
      await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Gamma Hub is active again.'));
      await vi.advanceTimersByTimeAsync(4000);
      fireEvent.click(within(card('Beta Point')).getByRole('button', { name: 'Approve' }));
      await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Beta Point was approved'));
      await vi.advanceTimersByTimeAsync(3000); // the first message is over, the second is not
      expect(screen.getByRole('status').textContent).toContain('Beta Point was approved');
      await vi.advanceTimersByTimeAsync(4000);
      expect(screen.queryByRole('status')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('My account changes the sign in email after it checks the two boxes', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'Asha Super' }));
    const box = screen.getByRole('dialog', { name: 'My account' });
    fireEvent.click(within(box).getByRole('button', { name: 'Change email' }));
    expect(within(box).getByRole('alert').textContent).toBe('Enter a valid email address.');
    expect(changeOwnEmail).not.toHaveBeenCalled();
    fireEvent.change(within(box).getByLabelText('New email'), { target: { value: ' new@x.test ' } });
    fireEvent.change(within(box).getByLabelText('Current password (to change the email)'), { target: { value: 'Old#12345' } });
    fireEvent.click(within(box).getByRole('button', { name: 'Change email' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Your login email was changed.'));
    expect(changeOwnEmail).toHaveBeenCalledWith('Old#12345', 'new@x.test');
  });

  it('Recent activity is read when it is opened', async () => {
    await open();
    expect(calls.some(c => c[1].startsWith('/super/audit'))).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: /Recent activity/ }));
    await waitFor(() => expect(screen.getByText('Coaching approved')).not.toBeNull());
  });
});
