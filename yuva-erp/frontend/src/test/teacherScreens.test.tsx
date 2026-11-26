// The teacher screens: the four marks say which one is chosen, the roll call saves what was chosen, and only the class teacher tells the parents.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const markAttendance = vi.fn();
const students = [
  { id: 's1', name: 'Aman Verma', rollNo: '01', grade: 'Class 12', batchId: 'b1', status: 'active', parentName: 'Mr Verma', parentPhone: '9700000001' },
  { id: 's2', name: 'Esha Khan', rollNo: '02', grade: 'Class 12', batchId: 'b1', status: 'active', parentName: 'Mr Khan', parentPhone: '9700000002' }
];
let classTeacherId = 't1';
const institute = {
  get batches() {
    return [{ id: 'b1', name: 'Batch A', subjects: ['Physics'], classTeacherId }];
  },
  students,
  attendance: [],
  profile: { name: 'Demo Center' },
  markAttendance,
  getAttendanceForBatchAndDate: () => undefined
};
vi.mock('../Context/InstituteContext', () => ({ useInstitute: () => institute }));
vi.mock('../Context/AuthContext', () => ({ useAuth: () => ({ user: { id: 't1', role: 'teacher', name: 'Meena Kapoor', subject: 'Physics' } }) }));

import { AttendanceView } from '../components/views/AttendanceView';

afterEach(() => {
  cleanup();
  markAttendance.mockClear();
  classTeacherId = 't1';
});

const marks = (name: string) => within(screen.getByRole('group', { name: `Attendance of ${name}` }));
const pressed = (name: string) =>
  marks(name)
    .getAllByRole('button')
    .filter(b => b.getAttribute('aria-pressed') === 'true')
    .map(b => b.textContent);

describe('the roll call of a teacher', () => {
  it('every student has the four marks, and exactly the chosen one says it is chosen', () => {
    render(<AttendanceView />);
    expect(marks('Aman Verma').getAllByRole('button').map(b => b.textContent)).toEqual(['Joined', 'Not joined', 'Late join', 'Excused']);
    expect(pressed('Aman Verma')).toEqual(['Joined']);
    fireEvent.click(marks('Aman Verma').getByRole('button', { name: 'Excused' }));
    expect(pressed('Aman Verma')).toEqual(['Excused']);
    expect(pressed('Esha Khan')).toEqual(['Joined']);
  });

  it('Save Attendance saves the marks of the batch for the subject of the teacher', () => {
    render(<AttendanceView />);
    fireEvent.click(marks('Aman Verma').getByRole('button', { name: 'Not joined' }));
    fireEvent.click(marks('Esha Khan').getByRole('button', { name: 'Late join' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save Attendance' }));
    expect(markAttendance).toHaveBeenCalledOnce();
    expect(markAttendance.mock.calls[0].slice(1)).toEqual(['b1', { s1: 'absent', s2: 'late' }, 'Physics']);
  });

  it('Mark all joined puts everybody back to Joined', () => {
    render(<AttendanceView />);
    fireEvent.click(marks('Aman Verma').getByRole('button', { name: 'Not joined' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mark all joined' }));
    expect(pressed('Aman Verma')).toEqual(['Joined']);
  });

  it('the button to tell the parents is for the class teacher of the batch only', () => {
    render(<AttendanceView />);
    expect(screen.queryByRole('button', { name: /Tell Parents/ })).toBeNull();
    fireEvent.click(marks('Aman Verma').getByRole('button', { name: 'Not joined' }));
    expect(screen.getByRole('button', { name: 'Tell Parents: Absent / Late (1)' })).not.toBeNull();
    cleanup();
    classTeacherId = 'somebody else';
    render(<AttendanceView />);
    fireEvent.click(marks('Aman Verma').getByRole('button', { name: 'Not joined' }));
    expect(screen.queryByRole('button', { name: /Tell Parents/ })).toBeNull();
    expect(screen.getByRole('status').textContent).toContain('Only the class teacher');
  });
});
