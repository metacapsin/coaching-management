// The student screens: the student asks for leave and marks the homework; a parent only reads. The fee link shows when something is due.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const markHomework = vi.fn(async () => undefined);
let isParent = false;
let classes = 1;
let submissions: { materialId: string; studentId: string }[] = [];
const student = { id: 's1', name: 'Aman Verma', rollNo: '01', grade: 'Class 12', targetExam: 'JEE', batchId: 'b1', courseId: 'c1', status: 'active', totalFees: 60000, discount: 5000, feePaid: 40000 };
const homework = { id: 'm1', type: 'homework', title: 'Motion worksheet', description: '', subject: 'Physics', batchId: 'b1', batchName: 'Batch A', createdAt: '2026-01-01', authorName: 'Ravi', confirmed: true };
const institute = {
  profile: { name: 'Demo Center', currencySymbol: '₹', academicYear: '2026-2027', upiId: 'demo@upi' },
  students: [student],
  batches: [{ id: 'b1', name: 'Batch A', scheduleDays: [] }],
  courses: [],
  timetable: [],
  attendance: [{ id: 'a1', date: '2026-01-05', batchId: 'b1', records: { s1: 'absent' } }],
  transactions: [{ id: 't1', receiptNo: 'R-1', date: '2026-01-02', amount: 40000, paymentMethod: 'Cash', studentId: 's1' }],
  exams: [] as unknown[],
  notificationLogs: [],
  leaveRequests: [],
  announcements: [],
  materials: [homework],
  get submissions() {
    return submissions;
  },
  getStudentAttendanceStats: () => ({ total: classes, present: 0, absent: classes, late: 0, excused: 0, percentage: classes ? 0 : 100 }),
  markHomework,
  deleteMaterial: vi.fn(),
  notifyHomework: vi.fn(),
  confirmMaterial: vi.fn(),
  mayTellAbout: () => false
};
vi.mock('../Context/InstituteContext', () => ({ useInstitute: () => institute }));
vi.mock('../Context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', role: 'student', isParent, name: 'Aman Verma' } }) }));

import { StudentPortalView } from '../components/views/Studentportalview';
import { MaterialView } from '../components/views/MaterialView';

afterEach(() => {
  cleanup();
  markHomework.mockClear();
  isParent = false;
  classes = 1;
  submissions = [];
});

describe('the home page of a student', () => {
  it('shows the fee that is due, the link to pay it and the receipt', () => {
    render(<StudentPortalView />);
    expect(screen.getByText('Fee not fully paid')).not.toBeNull();
    expect(screen.getByRole('link', { name: 'Pay now' }).getAttribute('href')).toContain('/pay?pa=demo%40upi');
    expect(screen.getByRole('button', { name: /Receipt/ }).getAttribute('title')).toBe('Open the receipt to print or save as PDF');
    expect(screen.getByText('absent').className).toContain('ui-badge-danger');
  });

  // two side by side columns of their own left half the page empty when one side had little in it
  it('keeps the cards in one grid, two by two, so that no side stays empty', () => {
    render(<StudentPortalView />);
    const card = (name: string) => screen.getByRole('heading', { name }).closest('.rounded-xl') as HTMLElement;
    const names = ['My Classes Today', 'Upcoming Tests', 'My Test Results', 'My Weekly Timetable', 'My Fees', 'Recent Attendance', 'Messages from the Institute'];
    const grid = card(names[0]).parentElement as HTMLElement;
    expect(grid.className).toContain('lg:grid-cols-2');
    expect([...grid.children]).toEqual(names.map(card));
    // the results take the whole row
    expect(card('My Test Results').className).toContain('lg:col-span-2');
  });

  it('a parent reads about the child: no heading says "My"', () => {
    isParent = true;
    institute.exams.push({ id: 'e1', title: 'Unit Test', subject: 'Physics', batchId: 'b1', date: '2026-01-04', maxMarks: 100, passMarks: 35, status: 'published', results: { s1: { marksObtained: 70 } } });
    render(<StudentPortalView />);
    institute.exams.length = 0;
    for (const name of ['Classes Today', 'Test Results', 'Weekly Timetable', 'Fees']) expect(screen.getByRole('heading', { name })).not.toBeNull();
    expect(screen.queryAllByText(/^My /)).toEqual([]);
    expect(screen.getByRole('button', { name: 'Print results' })).not.toBeNull();
  });

  it('shows no percentage before the first class is marked', () => {
    classes = 0;
    render(<StudentPortalView />);
    const card = screen.getByText('My Attendance').closest('.rounded-xl') as HTMLElement;
    expect(card.textContent).toContain('—');
    expect(card.textContent).not.toContain('%');
  });

  it('the student can ask for leave, a parent cannot', () => {
    const go = vi.fn();
    render(<StudentPortalView onNavigate={go} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ask for leave' }));
    expect(go).toHaveBeenCalledWith('leave');
    cleanup();
    isParent = true;
    render(<StudentPortalView />);
    expect(screen.queryByRole('button', { name: 'Ask for leave' })).toBeNull();
  });
});

describe('the homework of a student', () => {
  it('the student marks it done and can undo it', () => {
    render(<MaterialView />);
    const mark = screen.getByRole('button', { name: 'Mark as done' });
    expect(mark.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(mark);
    expect(markHomework).toHaveBeenLastCalledWith('m1', true);
    cleanup();
    submissions = [{ materialId: 'm1', studentId: 's1' }];
    render(<MaterialView />);
    const undo = screen.getByRole('button', { name: 'Done (tap to undo)' });
    expect(undo.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(undo);
    expect(markHomework).toHaveBeenLastCalledWith('m1', false);
  });

  it('a parent only reads whether it is done, and nobody but the staff changes the material', () => {
    isParent = true;
    render(<MaterialView />);
    expect(screen.getByText('Not done yet')).not.toBeNull();
    expect(screen.queryByRole('button', { name: /Mark as done|Add Homework|Edit|Delete/ })).toBeNull();
  });
});
