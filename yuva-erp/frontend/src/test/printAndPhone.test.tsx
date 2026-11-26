// Printing starts on a white page with only the sheet; on a narrow screen the menus stay on the screen.
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const student = { id: 's1', name: 'Aman Verma', rollNo: '01', grade: 'Class 12', targetExam: 'JEE', batchId: 'b1', courseId: 'c1', status: 'active', totalFees: 60000, discount: 5000, feePaid: 40000, parentName: 'Mr Verma', parentPhone: '9700000010', phone: '9800000010', photoUrl: '', dateOfAdmission: '2026-01-01' };
const institute = {
  profile: { name: 'Demo Center', tagline: '', phone: '', currencySymbol: '₹', academicYear: '2026-2027' },
  batches: [{ id: 'b1', name: 'Batch A', scheduleDays: [] }],
  courses: [],
  transactions: [],
  exams: [],
  attendance: [],
  notificationLogs: [],
  getStudentAttendanceStats: () => ({ total: 0, present: 0, absent: 0, late: 0, excused: 0, percentage: 0 }),
  sendNotification: vi.fn()
};
vi.mock('../Context/InstituteContext', () => ({ useInstitute: () => institute }));
vi.mock('../Context/AuthContext', () => ({ useAuth: () => ({ users: [], addUser: vi.fn(), isAdmin: false }) }));

import { StudentDetailModal } from '../components/modals/StudentDetailModal';
import { DownloadMenu } from '../components/ui/ExportMenu';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('printing', () => {
  const css = readFileSync('src/index.css', 'utf8');

  it('the student file prints alone, and gives way to the ID card when that is open', () => {
    render(<StudentDetailModal student={student as never} onClose={vi.fn()} onCollectPayment={vi.fn()} onViewReceipt={vi.fn()} />);
    expect(css).toContain('body:has(#printable-dossier) #root > *');
    const file = document.getElementById('printable-dossier');
    expect(file?.textContent).toContain('Aman Verma');
    // the buttons of the header are not printed
    expect(screen.getByRole('button', { name: 'Close' }).parentElement?.className).toContain('print:hidden');

    fireEvent.click(screen.getByRole('button', { name: 'Print ID Card' }));
    expect(document.getElementById('printable-dossier')).toBeNull();
    expect(file?.className).toContain('print:hidden');
    // one sheet only, of the size of a card
    expect(document.querySelectorAll('#printable-sheet')).toHaveLength(1);
    expect(document.getElementById('printable-sheet')?.className).toContain('print:w-80!');
  });

  it('a printed pop-up does not hold its sheet in a small box in the middle of the page', () => {
    render(<StudentDetailModal student={student as never} onClose={vi.fn()} onCollectPayment={vi.fn()} onViewReceipt={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Print ID Card' }));
    const popup = screen.getByRole('dialog', { name: 'Student ID Card' });
    for (const rule of ['print:static', 'print:overflow-visible', 'print:backdrop-blur-none']) expect(popup.className).toContain(rule);
  });
});

describe('the Download menu', () => {
  // where the menu starts on the screen, for a button that stands from `left` to `right` on a phone 360 wide
  const startsAt = (left: number, right: number) => {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(360);
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left, right } as DOMRect);
    render(<DownloadMenu onPdf={vi.fn()} onExcel={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: /Download/ }));
    return left + parseFloat(screen.getByRole('menu').style.left);
  };

  it('stays on the screen for a button at the left', () => {
    expect(startsAt(16, 132)).toBe(8);
  });

  it('opens under the right end of a button at the right', () => {
    expect(startsAt(250, 340)).toBe(84);
  });
});
