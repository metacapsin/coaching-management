// Faults of the second role check: the admission and the date of a published test.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const addStudent = vi.fn();
const updateExam = vi.fn();
const institute = {
  profile: { name: 'Demo Center', currencySymbol: '₹', academicYear: '2026-2027' },
  batches: [{ id: 'b1', name: 'Batch A', courseId: 'c1', scheduleDays: [] }],
  courses: [{ id: 'c1', name: 'JEE', code: 'JEE', standardFee: 60000 }],
  students: [{ id: 's1', name: 'Aman Verma', rollNo: '01', email: '', phone: '+91 98000 00010', parentPhone: '+91 97000 00010', status: 'active' }],
  exams: [],
  addStudent,
  addCourse: vi.fn(),
  addBatch: vi.fn(),
  updateExam
};
vi.mock('../Context/InstituteContext', () => ({ useInstitute: () => institute, DEFAULT_PHOTO: '' }));
vi.mock('../Context/AuthContext', () => ({ useAuth: () => ({ user: { id: 'u1', role: 'admin' }, users: [{ id: 't1', name: 'Meena Kapoor', email: 'meena@x.com', role: 'teacher' }], addUser: vi.fn() }) }));

import { AdmissionModal } from '../components/modals/AdmissionModal';
import { EditExamModal } from '../components/modals/EditExamModal';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const type = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const admit = (values: { first: string; phone: string; email: string }) => {
  render(<AdmissionModal isOpen onClose={vi.fn()} />);
  type(/^First Name/, values.first);
  type(/^Last Name/, 'Verma');
  type(/^Student Mobile/, values.phone);
  type(/^Student Email/, values.email);
  type(/^Parent \/ Guardian Name/, 'Suresh Verma');
  type(/^Parent WhatsApp/, '9700000099');
  type(/^Parent Email/, 'suresh@x.com');
  fireEvent.click(screen.getByRole('button', { name: /Complete Admission/ }));
};

describe('an admission', () => {
  it('refuses the sign in email of a teacher as the email of the student', () => {
    admit({ first: 'Riya', phone: '9800000055', email: 'Meena@x.com' });
    expect(screen.getAllByText(/already the sign in email of Meena Kapoor/).length).toBeGreaterThan(0);
    expect(addStudent).not.toHaveBeenCalled();
  });

  it('refuses the same name with the same mobile number a second time', () => {
    admit({ first: ' aman ', phone: '9800000010', email: 'new@x.com' });
    expect(screen.getAllByText(/Aman Verma \(Roll no\. 01\) is already admitted with this mobile number/).length).toBeGreaterThan(0);
    expect(addStudent).not.toHaveBeenCalled();
  });
});

describe('the steps beside the admission form', () => {
  const ticked = () => screen.getByText('Form filled').parentElement!.textContent;

  it('start without a tick, though a batch and a fee are filled in; they come after the student and the parent', () => {
    render(<AdmissionModal isOpen onClose={vi.fn()} />);
    expect(ticked()).toContain('0 / 4');
    type(/^First Name/, 'Riya');
    type(/^Student Mobile/, '9800000055');
    expect(ticked()).toContain('1 / 4');
    type(/^Parent \/ Guardian Name/, 'Suresh Verma');
    type(/^Parent WhatsApp/, '9700000099');
    expect(ticked()).toContain('4 / 4');
  });
});

describe('the date of a published test', () => {
  const exam = { id: 'e1', code: 'T1', title: 'Unit Test', batchId: 'b1', batchName: 'Batch A', subject: 'Physics', date: '2026-01-10', maxMarks: 100, passMarks: 35, status: 'published' as const, syllabusTopics: [], results: {} };
  const days = (status: 'published' | 'scheduled') => {
    render(<EditExamModal exam={{ ...exam, status, date: new Date().toISOString().slice(0, 10) } as never} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Test date/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    const calendar = screen.getByRole('dialog', { name: 'Choose a date' });
    return [...calendar.querySelectorAll('button')].filter(b => b.textContent === '15').map(b => (b as HTMLButtonElement).disabled);
  };

  it('offers no day after today; a test that is only scheduled can be moved there', () => {
    expect(days('published')).toEqual([true]);
    cleanup();
    expect(days('scheduled')).toEqual([false]);
  });
});
