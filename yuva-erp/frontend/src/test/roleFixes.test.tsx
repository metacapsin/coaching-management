// Faults found by using every role of a new coaching: the sign in hint of a parent, the signature of the report card, messages with
// {{tags}} left in them, results before the day of the test, editing an enquiry, the signature of a leave, the Institute Profile.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const student = { id: 's1', name: 'Aman Verma', rollNo: '01', grade: 'Class 12', targetExam: 'JEE', batchId: 'b1', courseId: 'c1', status: 'active', totalFees: 60000, discount: 0, feePaid: 0, parentName: 'Mr Verma', parentPhone: '9700000010', parentEmail: 'verma@x.com', email: 'aman@x.com', phone: '9800000010', photoUrl: '' };
const exam = { id: 'e1', code: 'T1', title: 'Unit Test', batchId: 'b1', batchName: 'Batch A', subject: 'Physics', date: '2999-01-01', maxMarks: 100, passMarks: 35, status: 'scheduled', syllabusTopics: [], results: {} };
const institute = {
  profile: { name: 'Demo Center', currencySymbol: '₹', academicYear: '2026-2027', signatoryName: 'Anita Verma', signatoryTitle: 'Director' },
  students: [student],
  batches: [{ id: 'b1', name: 'Batch A', classroom: 'Room 4', scheduleDays: [] }],
  courses: [],
  templates: [{ id: 't1', title: 'Extra Lecture', type: 'schedule_change', channel: 'sms', templateBody: 'Extra class of {{subject}} for {{batch_name}} in {{classroom}}.', availableTags: [] }],
  notificationLogs: [],
  enquiries: [{ id: 'q1', name: 'Kavya Joshi', phone: '+91 98290 88888', grade: 'Class 11', status: 'new', createdAt: '2026-01-01T10:00:00Z', followUpDate: '2026-01-05', notes: '' }],
  leaveRequests: [],
  sendNotification: vi.fn(),
  updateEnquiry: vi.fn(),
  askLeave: vi.fn(async () => undefined),
  updateExamMarks: vi.fn()
};
let user: { id: string; name: string; role: string } = { id: 'u1', name: 'Anita Verma', role: 'admin' };
vi.mock('../Context/InstituteContext', () => ({ useInstitute: () => institute }));
vi.mock('../Context/AuthContext', () => ({
  useAuth: () => ({ user, isAdmin: user.role === 'admin', addUser: vi.fn(), users: [{ id: 'u2', studentId: 's1', isParent: true, email: 'verma@x.com' }, { id: 'u3', studentId: 's1', email: 'aman@x.com' }] })
}));

import { ExamMarksModal } from '../components/modals/ExamMarksModal';
import { PrintableReportCardModal } from '../components/modals/PrintableReportCardModal';
import { StudentLoginCard } from '../components/modals/StudentLoginCard';
import { profileProblems } from '../components/utils/profileRules';
import { EnquiriesView } from '../components/views/EnquiriesView';
import { LeavePage } from '../components/views/LeavePage';
import { NotificationsView } from '../components/views/NotificationsView';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  user = { id: 'u1', name: 'Anita Verma', role: 'admin' };
});

describe('what a person is told and shown', () => {
  it('a parent is sent to the Parent login page, a student to the Teacher / Student tab', () => {
    const parent = render(<StudentLoginCard student={student as never} parent />);
    expect(parent.container.textContent).toContain('They sign in on the Parent login page');
    expect(parent.container.textContent).not.toContain('Teacher / Student');
    cleanup();
    expect(render(<StudentLoginCard student={student as never} />).container.textContent).toContain('They sign in on the Teacher / Student tab');
  });

  it('the report card carries the signature and the title of the Institute Profile', () => {
    render(<PrintableReportCardModal exam={{ ...exam, results: { s1: { marksObtained: 80 } } } as never} student={student as never} onClose={vi.fn()} />);
    expect(screen.getByText('Anita Verma')).not.toBeNull();
    expect(screen.getByText('Director')).not.toBeNull();
    expect(screen.queryByText('Academic Director')).toBeNull();
  });
});

describe('what cannot be sent or published too early', () => {
  it('a message with {{tags}} left in it cannot be sent; written out, it goes without them', () => {
    render(<NotificationsView />);
    const send = screen.getByRole('button', { name: 'Send to Parent' }) as HTMLButtonElement;
    const whatsapp = screen.getByRole('button', { name: 'Launch WhatsApp to Parent' }) as HTMLButtonElement;
    expect(send.disabled).toBe(true);
    expect(whatsapp.disabled).toBe(true);
    // only the tag the app cannot know is asked for: the batch and its room are filled in
    expect(screen.getByRole('alert').textContent).toContain('{{subject}}');
    expect(screen.getByRole('alert').textContent).not.toContain('{{classroom}}');
    fireEvent.change(screen.getByDisplayValue(/Extra class of/), { target: { value: 'Extra class of Maths for {{batch_name}} in {{classroom}}.' } });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(whatsapp.isConnected ? whatsapp : screen.getByRole('button', { name: 'Launch WhatsApp to Parent' }));
    expect(institute.sendNotification).toHaveBeenCalledWith(expect.objectContaining({ content: 'Extra class of Maths for Batch A in Room 4.' }));
  });

  it('the marks of a test that has not happened can be kept as a draft, not published', () => {
    render(<ExamMarksModal exam={exam as never} onClose={vi.fn()} />);
    expect((screen.getByRole('button', { name: /Publish Scorecard/ }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Save as Draft' }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByText(/the marks can be published on that day or after it/)).not.toBeNull();
    cleanup();
    render(<ExamMarksModal exam={{ ...exam, date: '2026-01-01' } as never} onClose={vi.fn()} />);
    expect((screen.getByRole('button', { name: /Publish Scorecard/ }) as HTMLButtonElement).disabled).toBe(false);
  });
});

describe('forms', () => {
  it('an enquiry can be opened again and changed', () => {
    render(<EnquiriesView />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit the enquiry of Kavya Joshi' }));
    const box = screen.getByRole('dialog', { name: 'Edit Enquiry' });
    expect((within(box).getByLabelText(/Student name/) as HTMLInputElement).value).toBe('Kavya Joshi');
  });

  it('a leave is signed with the own name', async () => {
    user = { id: 't1', name: 'Rahul K. Mehta', role: 'teacher' };
    render(<LeavePage />);
    fireEvent.click(screen.getByRole('button', { name: /Type of Leave/ }));
    fireEvent.click(screen.getByRole('option', { name: 'Casual' }));
    fireEvent.change(document.querySelector('textarea') as HTMLTextAreaElement, { target: { value: 'A family function in another city.' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /Declaration/ }));
    const sign = screen.getByLabelText(/Signature \(type your full name\)/);
    fireEvent.change(sign, { target: { value: 'Someone Else' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Application' }));
    expect(screen.getByRole('alert').textContent).toContain('The signature must be your own name: Rahul K. Mehta');
    expect(institute.askLeave).not.toHaveBeenCalled();
    fireEvent.change(sign, { target: { value: ' rahul k mehta ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Application' }));
    await vi.waitFor(() => expect(institute.askLeave).toHaveBeenCalledTimes(1));
  });

  it('the Institute Profile: only a changed value is checked', () => {
    const saved = { name: 'Demo', academicYear: 'old words', phone: '', currencySymbol: '₹' };
    expect(profileProblems({ ...saved, tagline: 'x' }, saved)).toEqual({});
    expect(Object.keys(profileProblems({ ...saved, name: ' ', academicYear: 'abc', phone: 'hello', email: 'a@', upiId: 'abc', website: 'no site' }, saved)).sort()).toEqual(['academicYear', 'email', 'name', 'phone', 'upiId', 'website']);
    expect(profileProblems({ ...saved, academicYear: '2026-27', phone: '0744-2345678', email: 'a@b.co', upiId: 'a.b@okaxis', website: 'https://x.example.com/a' }, saved)).toEqual({});
  });
});
