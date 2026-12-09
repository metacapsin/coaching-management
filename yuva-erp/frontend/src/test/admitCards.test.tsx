import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('../Context/AuthContext', async original => ({ ...(await original<object>()), useAuth: () => ({ user: { id: 'a', role: 'admin', name: 'Khatim' } }) }));
vi.mock('../Context/InstituteContext', () => ({
  useInstitute: () => ({
    profile: { name: 'Demo', address: 'Kota', signatoryTitle: 'Director' },
    batches: [{ id: 'b1', classroom: 'Hall A' }],
    students: [
      { id: 's1', name: 'Karan', rollNo: '03', batchId: 'b1', status: 'active', photoUrl: '' },
      { id: 's2', name: 'Sahil', rollNo: '01', batchId: 'b1', status: 'active', photoUrl: '' },
      { id: 's3', name: 'Other batch', rollNo: '09', batchId: 'b2', status: 'active', photoUrl: '' }
    ]
  })
}));

import { PrintableAdmitCardModal } from '../components/modals/PrintableAdmitCardModal';

const exam = { id: 'e1', title: 'Mock', subject: 'Physics', date: '2026-10-05', batchId: 'b1', batchName: 'A1', maxMarks: 180, passMarks: 72 } as never;

describe('Admit card', () => {
  afterEach(cleanup);

  it('shows the card of ONE student, the one chosen in the list', () => {
    const { container } = render(<PrintableAdmitCardModal exam={exam} onClose={() => {}} />);
    const sheet = () => container.ownerDocument.getElementById('printable-sheet')!;
    // the first student at first, and only one card
    expect(sheet().querySelectorAll('dl')).toHaveLength(1);
    expect(sheet().textContent).toContain('Karan');
    expect(sheet().textContent).not.toContain('Sahil');
    expect(sheet().textContent).toContain('Signature of student');
    // the student's name is written as the signature of the student, like the signature of the principal
    expect(sheet().textContent!.match(/Karan/g)!.length).toBeGreaterThanOrEqual(2);

    fireEvent.click(screen.getByRole('button', { name: 'Student' }));
    fireEvent.click(screen.getByRole('option', { name: /Sahil/ }));
    expect(sheet().querySelectorAll('dl')).toHaveLength(1);
    expect(sheet().textContent).toContain('Sahil');
    expect(sheet().textContent).not.toContain('Karan');
    expect(screen.queryByRole('option', { name: /Other batch/ })).toBeNull(); // only the students of the batch
  });
});
