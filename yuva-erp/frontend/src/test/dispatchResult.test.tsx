import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const m = vi.hoisted(() => ({
  send: vi.fn(),
  email: vi.fn(),
  results: {} as Record<string, { marksObtained: number; absent?: boolean }>
}));

vi.mock('../components/utils/api', async original => ({ ...(await original<object>()), emailTestResult: m.email }));
vi.mock('../Context/AuthContext', async original => ({ ...(await original<object>()), useAuth: () => ({ user: { id: 'a', role: 'admin' } }) }));
vi.mock('../Context/InstituteContext', () => ({
  useInstitute: () => ({
    exams: [{ id: 'e1', code: 'T1', title: 'Mock Test', date: '2026-10-05', batchId: 'b1', batchName: 'A1', subject: 'Physics', maxMarks: 100, passMarks: 40, status: 'published', results: m.results, syllabusTopics: [] }],
    students: [{ id: 's1', name: 'Aarav', batchId: 'b1', status: 'active', parentName: 'Ramesh', parentPhone: '9829012345', rollNumber: '1' }],
    templates: [{ id: 't', type: 'exam_result', templateBody: '{{student_name}}' }],
    sendNotification: m.send,
    profile: { name: 'Demo', currencySymbol: '₹' },
    mayTellAbout: () => true,
    deleteExam: vi.fn(),
    notifyTest: vi.fn(),
    confirmExam: vi.fn()
  })
}));

import { ExamsView } from '../components/views/ExamsView';

const button = () => screen.getByRole('button', { name: /^(Dispatch|Sending)/ });

describe('Dispatch the result to the parents', () => {
  afterEach(cleanup);
  beforeEach(() => {
    m.send.mockReset();
    m.email.mockReset();
    m.results = {};
  });

  it('is off while the test has no marks', () => {
    render(<ExamsView />);
    expect(button()).toHaveProperty('disabled', true);
    expect(screen.getByText(/Enter the marks first, then/)).toBeTruthy();
  });

  it('says what was sent', async () => {
    m.results = { s1: { marksObtained: 80 } };
    m.email.mockResolvedValue({ sent: 1, noEmail: 0 });
    render(<ExamsView />);
    fireEvent.click(button());
    expect((await screen.findByRole('status')).textContent).toContain('1 WhatsApp message waits in Parent Broadcasts');
    expect(screen.getByRole('status').textContent).toContain('emailed to 1 parent');
    expect(button().textContent).toContain('Dispatched to Parents!');
    expect(m.send).toHaveBeenCalledTimes(1);
    expect(m.send.mock.calls[0][0].subject).toBe('Physics');
  });

  it('does not say "Dispatched" when nothing was sent', async () => {
    m.results = { s1: { marksObtained: 0, absent: true } };
    m.email.mockResolvedValue({ sent: 0, noEmail: 1 });
    render(<ExamsView />);
    fireEvent.click(button());
    expect((await screen.findByRole('status')).textContent).toContain('No email was sent');
    expect(button().textContent).toContain('Dispatch to Parents (and email)');
    expect(m.send).not.toHaveBeenCalled();
  });
});
