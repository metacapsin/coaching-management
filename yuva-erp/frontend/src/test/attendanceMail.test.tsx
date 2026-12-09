import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const m = vi.hoisted(() => ({ email: vi.fn(), records: [] as { id: string; date: string; batchId: string; records: Record<string, string> }[] }));

vi.mock('../components/utils/api', async original => ({ ...(await original<object>()), emailMonthlyAttendance: m.email }));
vi.mock('../Context/AuthContext', async original => ({ ...(await original<object>()), useAuth: () => ({ user: { id: 'a', role: 'admin', name: 'P' } }) }));
vi.mock('../Context/InstituteContext', () => ({
  useInstitute: () => ({
    students: [], transactions: [], exams: [], batches: [], expenses: [],
    attendance: m.records,
    profile: { name: 'Demo', currencySymbol: '₹', academicYear: '2026-2027' }
  })
}));

import { ReportsView } from '../components/views/ReportsView';

const lastMonth = (() => {
  const d = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
})();

const open = () => {
  render(<ReportsView />);
  fireEvent.click(screen.getByRole('button', { name: 'Attendance by student' }));
  fireEvent.click(screen.getByRole('button', { name: /Email to parents/ }));
};

describe('Email the attendance of a month to the parents', () => {
  beforeEach(() => m.email.mockReset());
  afterEach(cleanup);

  it('says clearly when the month has no attendance (and does not call the server)', () => {
    m.records = [{ id: 'x', date: '2020-01-05', batchId: 'b', records: { s1: 'present' } }];
    open();
    expect(screen.getByRole('status').textContent).toContain('No attendance is marked in');
    expect(screen.getByRole('status').textContent).toContain('January 2020');
    expect(m.email).not.toHaveBeenCalled();
  });

  it('names the students whose parent has no email, and the failed ones', async () => {
    m.records = [{ id: 'x', date: `${lastMonth}-05`, batchId: 'b', records: { s1: 'present' } }];
    m.email.mockResolvedValue({ sent: 1, noEmail: 1, already: 0, marked: 3, failed: 1, noEmailNames: ['Sahil'], bell: 3 });
    open();
    const note = await screen.findByRole('status');
    expect(note.textContent).toContain('emailed to 1 parent');
    expect(note.textContent).toContain('Sahil');
    expect(note.textContent).toContain('3 parents also got it in the bell');
    expect(note.textContent).toContain('1 email could not be sent');
    expect(note.className).toContain('amber');
  });
});
