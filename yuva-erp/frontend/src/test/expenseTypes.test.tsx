import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

const expenses = [
  { id: 'x1', date: '2026-10-01', title: 'Building rent', category: 'rent', amount: 40000, createdAt: '' },
  { id: 'x2', date: '2026-10-02', title: 'Teachers salary', category: 'salary', amount: 5000, createdAt: '' }
];
vi.mock('../Context/InstituteContext', () => ({
  useInstitute: () => ({ expenses, transactions: [], salaries: [], profile: { name: 'Test Coaching', currencySymbol: '₹' }, deleteExpense: vi.fn() })
}));

import { ExpensesView } from '../components/views/ExpensesView';
import { CATEGORY_LABEL } from '../components/modals/ExpenseModal';

afterEach(cleanup);

describe('Expense types of an online coaching', () => {
  it('has no rent, electricity, marketing or repair type', () => {
    expect(Object.values(CATEGORY_LABEL)).toEqual(['Salary', 'Stationery and printing', 'Other']);
  });

  it('does not list or count an old entry of a removed type', () => {
    const { container } = render(<ExpensesView />);
    expect(screen.getByText('Teachers salary')).toBeTruthy();
    expect(screen.queryByText('Building rent')).toBeNull();
    expect(container.textContent).not.toContain('40,000');
  });
});
