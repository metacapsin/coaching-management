import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';

const data = vi.hoisted(() => {
  const month = new Date().toISOString().slice(0, 7);
  return {
    institute: {
      batches: [{ id: 'b1', name: 'NEET Batch', classTeacherId: 'u1' }],
      students: [{ id: 's1', batchId: 'b1', status: 'active' }, { id: 's2', batchId: 'b1', status: 'inactive' }],
      timetable: [
        { id: 't1', dayOfWeek: 'Mon', startTime: '08:00 AM', endTime: '09:00 AM', batchId: 'b1', batchName: 'NEET Batch', subject: 'Organic', facultyName: 'Neha Gupta' },
        { id: 't2', dayOfWeek: 'Tue', startTime: '08:00 AM', endTime: '09:00 AM', batchId: 'b1', batchName: 'NEET Batch', subject: 'Botany', facultyName: 'Other Person' },
        { id: 't3', dayOfWeek: 'Wed', startTime: '08:00 AM', endTime: '09:00 AM', batchId: 'b9', batchName: 'Other Batch', subject: 'Zoology', facultyName: 'Neha Gupta' }
      ],
      salaries: [{ id: 'p1', name: 'Neha Gupta', role: 'teacher', monthlySalary: 40000, active: true }, { id: 'p2', name: 'Rakesh Verma', role: 'teacher', monthlySalary: 50000, active: true, notes: 'Physics' }],
      staffAttendance: [{ id: 'd1', date: `${month}-01`, records: { p1: 'present' }, updatedAt: '' }],
      leaveRequests: [],
      profile: { name: 'Test Coaching', currencySymbol: '₹' }
    },
    auth: { users: [{ id: 'u1', name: 'Neha Gupta', email: 'neha@example.com', role: 'teacher', status: 'active', createdAt: '2026-01-05T10:00:00Z', phone: '9876543210', subject: 'Chemistry', batchIds: ['b1'] }] }
  };
});
vi.mock('../Context/InstituteContext', () => ({ useInstitute: () => data.institute }));
vi.mock('../Context/AuthContext', () => ({ useAuth: () => data.auth }));

import { TeachersView } from '../components/views/TeachersView';

afterEach(cleanup);

describe('Teachers page of the principal', () => {
  it('shows the teacher with batches, students, classes, salary and attendance', () => {
    render(<TeachersView onAddTeacher={() => {}} onOpenTeam={() => {}} />);
    const profile = within(screen.getByRole('complementary', { name: 'Teacher profile' }));
    expect(profile.getByText('Neha Gupta')).toBeTruthy();
    expect(profile.getByText('Chemistry')).toBeTruthy();
    expect(profile.getByText('₹40,000')).toBeTruthy();
    expect(profile.getByLabelText('Present 1')).toBeTruthy();
    expect(profile.getByLabelText('Half day 0')).toBeTruthy();
    expect(profile.getByText(/Mon · 08:00 AM/)).toBeTruthy();
    expect(profile.getByText('Botany · Other Person')).toBeTruthy(); // a class of the batch, taught by another person
    expect(profile.queryByText(/Other Batch/)).toBeNull();
    expect(profile.getByText('All details')).toBeTruthy();
  });

  it('does not list a name that is only on the salary list (no login), in any tab', () => {
    render(<TeachersView onAddTeacher={() => {}} onOpenTeam={() => {}} />);
    expect(screen.queryByText('Rakesh Verma')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Salaries' }));
    expect(screen.queryByText('Rakesh Verma')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Pay ₹50,000/ })).toBeNull();
    expect(screen.getByRole('button', { name: /^Pay ₹40,000/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Teacher attendance' }));
    expect(screen.queryByText('Rakesh Verma')).toBeNull();
    expect(screen.getAllByText('Neha Gupta').length).toBeGreaterThan(0);
  });

  it('shows the details and the batches of the teacher in the salary pop-up', () => {
    render(<TeachersView onAddTeacher={() => {}} onOpenTeam={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Salaries' }));
    fireEvent.click(screen.getByTitle('Edit'));
    const details = within(screen.getByRole('region', { name: 'Teacher details' }));
    expect(details.getByText('Chemistry')).toBeTruthy();
    expect(details.getByText('9876543210')).toBeTruthy();
    expect(details.getByText('neha@example.com')).toBeTruthy();
    expect(details.getByText('Batches (1)')).toBeTruthy();
    expect(details.getAllByText('NEET Batch').length).toBeGreaterThan(0);
    // the salary is the only thing to fill
    const pop = within(screen.getByRole('dialog'));
    expect(pop.getByRole('spinbutton')).toBeTruthy();
    expect(pop.queryByRole('textbox')).toBeNull();
    expect(pop.queryByRole('checkbox')).toBeNull();
  });

  it('puts the teacher added last on top', () => {
    data.auth.users.push({ id: 'u2', name: 'Zoya Khan', email: 'zoya@example.com', role: 'teacher', status: 'active', createdAt: '2026-03-01T10:00:00Z', phone: '', subject: 'Maths', batchIds: [] });
    render(<TeachersView onAddTeacher={() => {}} onOpenTeam={() => {}} />);
    const rows = screen.getAllByRole('row').slice(1);
    expect(rows[0].textContent).toContain('Zoya Khan');
    expect(rows[1].textContent).toContain('Neha Gupta');
    data.auth.users.pop();
  });

  it('has the salaries and the attendance of the teachers as its tabs', () => {
    render(<TeachersView onAddTeacher={() => {}} onOpenTeam={() => {}} />);
    expect(screen.getByRole('button', { name: 'Salaries' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Teacher attendance' })).toBeTruthy();
  });
});
