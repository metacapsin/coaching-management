import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const students = [
  { id: 's1', name: 'Riya Malhotra', rollNo: '02', grade: 'Class 11', phone: '+91 98100 12345', email: 'riya@x.com', parentName: 'Sunil Malhotra', courseId: 'c1' },
  { id: 's2', name: 'Karan Bhatia', rollNo: '03', grade: 'Class 12', phone: '+91 99110 45678', email: '', parentName: 'Rajesh Bhatia' }
];
const enquiries = [{ id: 'q1', name: 'Rina Shah', phone: '+91 97000 77889', email: '', parentName: '', grade: 'Class 9' }];
vi.mock('../Context/InstituteContext', () => ({
  useInstitute: () => ({ courses: [{ id: 'c1', name: 'NEET Medical' }], students, enquiries, addEnquiry: vi.fn(), updateEnquiry: vi.fn() })
}));

import { EnquiryModal } from '../components/modals/EnquiryModal';

afterEach(cleanup);

describe('New enquiry: the name box suggests the names that are already in the institute', () => {
  it('suggests an admitted student and fills the form with one click', () => {
    render(<EnquiryModal onClose={() => {}} />);
    const name = screen.getByPlaceholderText('e.g. Riya Malhotra') as HTMLInputElement;
    expect(screen.queryByRole('listbox')).toBeNull();
    fireEvent.change(name, { target: { value: 'ri' } });
    const list = screen.getByRole('listbox');
    expect(list.textContent).toContain('Riya Malhotra');
    expect(list.textContent).toContain('Already a student');
    expect(list.textContent).toContain('Rina Shah');
    expect(list.textContent).toContain('Already asked');
    expect(list.textContent).not.toContain('Karan');
    fireEvent.click(screen.getByText('Riya Malhotra'));
    expect(name.value).toBe('Riya Malhotra');
    expect((screen.getByPlaceholderText('10-digit mobile number') as HTMLInputElement).value).toBe('+91 98100 12345');
    expect((screen.getByDisplayValue('Sunil Malhotra') as HTMLInputElement).value).toBe('Sunil Malhotra'); // the parent
    expect((screen.getByDisplayValue('riya@x.com') as HTMLInputElement).value).toBe('riya@x.com'); // the email
    expect(screen.getAllByText('NEET Medical').length).toBeGreaterThan(0); // the program is chosen
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('the box is a dropdown: clicking it lists the students and the enquiries; typing narrows the list; a name nobody has shows nothing', () => {
    render(<EnquiryModal onClose={() => {}} />);
    const name = screen.getByPlaceholderText('e.g. Riya Malhotra');
    expect(screen.queryByRole('listbox')).toBeNull();
    fireEvent.focus(name);
    const all = screen.getByRole('listbox').textContent as string;
    expect(all).toContain('Riya Malhotra');
    expect(all).toContain('Karan Bhatia');
    expect(all).toContain('Rina Shah');
    fireEvent.change(name, { target: { value: 'kar' } });
    expect(screen.getByRole('listbox').textContent).toContain('Karan Bhatia');
    expect(screen.getByRole('listbox').textContent).not.toContain('Riya');
    fireEvent.change(name, { target: { value: 'Zzz' } });
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});
