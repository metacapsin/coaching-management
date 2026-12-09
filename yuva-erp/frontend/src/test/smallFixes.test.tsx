// Small faults found by using every role: several mentors in one box, the days of a batch in the order of the week, a question
// before a salary is paid, and a downloaded list that cuts nothing.
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const paySalary = vi.fn();
const institute = {
  profile: { name: 'Demo Center', currencySymbol: '₹' },
  salaries: [{ id: 'p1', name: 'Ravi Kumar', role: 'teacher', monthlySalary: 40000, active: true }],
  paySalary,
  deleteSalary: vi.fn()
};
vi.mock('../components/utils/api', async original => ({ ...(await original<object>()), request: vi.fn().mockResolvedValue({ payout: null }) }));
vi.mock('../Context/InstituteContext', () => ({ useInstitute: () => institute }));
vi.mock('../Context/AuthContext', () => ({ useAuth: () => ({ users: [{ id: 'u1', name: 'Ravi Kumar', role: 'teacher', status: 'active' }] }) }));

import { inWeekOrder } from '../components/utils/helpers';
import { cleanName, isGoodName } from '../components/utils/names';
import { buildTablePdf } from '../components/utils/simplePdf';
import { SalariesPanel } from '../components/views/SalariesPanel';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('the mentors and the days of a batch', () => {
  it('several mentors can be joined with a comma or &, numbers and other symbols cannot be typed', () => {
    expect(cleanName('R. Sharma, K. Verma & Team', 'people')).toBe('R. Sharma, K. Verma & Team');
    expect(isGoodName('R. Sharma, K. Verma & Team', 'people')).toBe(true);
    expect(cleanName('Ravi2 @Home #', 'people')).toBe('Ravi Home ');
    expect(cleanName('Ravi & Co', 'person')).not.toContain('&'); // the name of one person stays as strict as before
  });

  it('the days are shown as the week goes, whatever the order they were ticked in', () => {
    expect(inWeekOrder(['Fri', 'Mon', 'Wed'])).toEqual(['Mon', 'Wed', 'Fri']);
  });
});

describe('paying a salary', () => {
  it('asks first: Cancel pays nothing, "I have paid" pays once', async () => {
    render(<SalariesPanel />);
    expect(screen.getByText('1 person')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Pay ₹40,000/ }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Pay this salary?' })).getByRole('button', { name: 'Cancel' }));
    expect(paySalary).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Pay ₹40,000/ }));
    const paid = screen.getByRole('button', { name: /I have paid ₹40,000/ }) as HTMLButtonElement;
    await waitFor(() => expect(paid.disabled).toBe(false));
    fireEvent.click(paid);
    expect(paySalary).toHaveBeenCalledTimes(1);
    expect(paySalary.mock.calls[0][0]).toBe('p1');
  });
});

describe('a downloaded list with long words', () => {
  const asText = (bytes: Uint8Array) => Array.from(bytes, b => String.fromCharCode(b)).join('');
  const long = 'principal.of.the.longest.coaching.name@academy.example';
  const list = (wrap: boolean) => asText(buildTablePdf({ title: 'T', subtitle: 'S', headers: ['A', 'B', 'C', 'D', 'E', 'F'], rows: [[long, 1, 2, 3, 4, 5]], wrap }));

  it('goes on in further lines instead of cutting the cell', () => {
    const cut = list(false);
    expect(cut).toContain('...) Tj');
    const whole = list(true);
    expect(whole).not.toContain('...) Tj');
    const parts = [...whole.matchAll(/\(([^()]*)\) Tj/g)].map(m => m[1]).join('');
    expect(parts).toContain(long);
  });
});
