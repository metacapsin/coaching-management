// Paying a teacher shows where to send the money: the UPI QR and id, or the bank account.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ paySalary: vi.fn(), request: vi.fn() }));
vi.mock('../components/utils/api', async original => ({ ...(await original<object>()), request: m.request }));
vi.mock('../Context/InstituteContext', () => ({ useInstitute: () => ({ profile: { currencySymbol: '₹' }, paySalary: m.paySalary }) }));

import { SalaryPayModal } from '../components/modals/SalaryPayModal';
import { payoutError, emptyPayout } from '../components/ui/Payout';

const person = { key: 'p1', name: 'Ravi Kumar', note: '', role: 'teacher' as const, account: { id: 'u1' } as never, salary: { id: 'p1', name: 'Ravi Kumar', role: 'teacher' as const, monthlySalary: 40000, active: true } };
const show = () => render(<SalaryPayModal person={person} month="2026-12" monthName="December 2026" onClose={() => {}} />);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('paying a teacher', () => {
  it('shows the QR code, the UPI id and the bank account, and writes how it was paid', async () => {
    m.request.mockResolvedValue({ payout: { upiId: 'ravi@okbank', holder: 'Ravi Kumar', accountNumber: '123456789012', ifsc: 'SBIN0001234', bankName: '' } });
    show();
    expect(await screen.findByRole('img', { name: 'UPI QR code' })).toBeTruthy();
    expect(screen.getByText('ravi@okbank')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Bank account' }));
    expect(screen.getByText('123456789012')).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/UTR number/), { target: { value: 'UTR99' } });
    fireEvent.click(screen.getByRole('button', { name: /I have paid/ }));
    expect(m.paySalary).toHaveBeenCalledWith('p1', '2026-12', 'Bank Transfer', 'UTR99');
  });

  it('says so when nothing is saved, and lets the principal add it', async () => {
    m.request.mockResolvedValue({ payout: null });
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Add UPI / bank account' }));
    expect(screen.getByLabelText('UPI ID')).toBeTruthy();
  });

  it('checks what is written', () => {
    expect(payoutError(emptyPayout())).toBe('');
    expect(payoutError({ ...emptyPayout(), upiId: 'abc' })).toContain('UPI');
    expect(payoutError({ ...emptyPayout(), accountNumber: '123456789012' })).toContain('holder');
  });
});
