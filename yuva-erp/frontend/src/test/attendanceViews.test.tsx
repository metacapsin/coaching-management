import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('../Context/AuthContext', async original => ({ ...(await original<object>()), useAuth: () => ({ user: { id: 'a', role: 'admin', name: 'P' } }) }));
vi.mock('../Context/InstituteContext', () => ({
  useInstitute: () => ({
    transactions: [], exams: [], batches: [], expenses: [],
    students: [{ id: 's1', rollNo: '01', name: 'Asha', batchId: 'b', status: 'active', totalFees: 0, discount: 0, feePaid: 0, dateOfAdmission: '2026-10-01' }],
    attendance: [
      { id: '1', date: '2026-10-05', batchId: 'b', records: { s1: 'absent' } },
      { id: '2', date: '2026-11-02', batchId: 'b', records: { s1: 'present' } },
      { id: '3', date: '2026-11-03', batchId: 'b', records: { s1: 'absent' } }
    ],
    profile: { name: 'Demo', currencySymbol: '₹', academicYear: '2026-2027' }
  })
}));

import { ReportsView } from '../components/views/ReportsView';

const cells = () => [...document.querySelectorAll('tbody td')].map(td => td.textContent);

describe('Attendance by student: date wise', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 10));
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });
  const open = (view: string) => {
    render(<ReportsView />);
    fireEvent.click(screen.getByRole('button', { name: 'Attendance by student' }));
    fireEvent.click(screen.getByRole('button', { name: view }));
  };

  it('date wise: the status of the last marked day and the percentage of that month till that day', () => {
    open('Date wise');
    expect(cells()).toEqual(['01', 'Asha', '-', 'Absent', '1', '0', '1', '0', '50%']);
  });
});
