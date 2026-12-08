import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

const enquiries = [
  { id: 'q1', name: 'Aman Roy', phone: '+91 98860 11223', status: 'lost', notes: '', createdAt: '2026-01-01T10:00:00Z', followUpDate: '2026-01-02' },
  { id: 'q2', name: 'Neha Joshi', phone: '+91 97000 77889', status: 'enrolled', notes: '', createdAt: '2026-01-01T10:00:00Z' }
];
vi.mock('../Context/InstituteContext', () => ({
  useInstitute: () => ({ enquiries, courses: [], students: [], profile: { name: 'Test Coaching' }, addEnquiry: vi.fn(), updateEnquiry: vi.fn(), deleteEnquiry: vi.fn() })
}));

import { EnquiriesView } from '../components/views/EnquiriesView';

afterEach(cleanup);

describe('Enquiries: one that is not joining', () => {
  it('shows "Not joining", is not counted as open and asks for no follow-up', () => {
    const { container } = render(<EnquiriesView />);
    expect(screen.getByText('Not joining')).toBeTruthy();
    expect(screen.getByText('0 still open')).toBeTruthy();
    expect(container.textContent).not.toContain('Overdue');
    expect(screen.getByText('50%')).toBeTruthy(); // it still counts as somebody who asked
  });
});
