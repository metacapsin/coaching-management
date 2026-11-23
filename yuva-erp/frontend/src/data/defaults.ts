// What every NEW coaching starts with. There is no sample data in the app: the students, fees, tests and the rest come from the server.
import type { InstituteProfile, NotificationTemplate } from '../types';

// The academic year starts in April: from April 2026 it is 2026-2027, before that 2025-2026
export const defaultAcademicYear = () => {
  const now = new Date();
  const start = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return `${start}-${start + 1}`;
};

// An empty profile (the principal writes the details in the Institute Profile)
export const emptyProfile = (): InstituteProfile => ({
  name: '',
  tagline: '',
  registrationNo: '',
  address: '',
  phone: '',
  email: '',
  website: '',
  currencySymbol: '₹',
  academicYear: defaultAcademicYear(),
  signatoryTitle: 'Principal'
});

// The messages the principal can send to the parents (the principal can edit them). __INSTITUTE__ is the name of the coaching.
export const DEFAULT_TEMPLATES: NotificationTemplate[] = [
  {
    id: "tpl-1",
    title: "Absent Alert (Immediate)",
    type: "attendance_absent",
    channel: "whatsapp",
    templateBody: "Dear {{parent_name}}, this is to inform you that your ward {{student_name}} (Roll No: {{roll_no}}) was absent from the {{batch_name}} lecture on {{date}}. Regular attendance is critical for exam preparation. Please connect with the academy if this absence was unexpected. - __INSTITUTE__",
    availableTags: ["parent_name", "student_name", "roll_no", "batch_name", "date"]
  },
  {
    id: "tpl-2",
    title: "Exam Scorecard & Batch Rank",
    type: "exam_result",
    channel: "whatsapp",
    templateBody: "Dear {{parent_name}}, the results for '{{exam_name}}' held on {{exam_date}} have been announced. {{student_name}} scored {{marks_obtained}} / {{max_marks}} (Rank: #{{batch_rank}} in batch). Teacher Remarks: {{remarks}}. Access full topic analysis on the student portal. - __INSTITUTE__",
    availableTags: ["parent_name", "student_name", "exam_name", "exam_date", "marks_obtained", "max_marks", "batch_rank", "remarks"]
  },
  {
    id: "tpl-3",
    title: "Tuition Fee Due Reminder",
    type: "fee_due",
    channel: "whatsapp",
    templateBody: "Dear {{parent_name}}, this is a friendly reminder that a pending installment of {{currency}}{{due_amount}} for {{student_name}}'s coaching program ({{batch_name}}) is due. Kindly clear the dues to ensure uninterrupted study material dispatch and portal access. Receipt will be generated instantly upon payment. - __INSTITUTE__ Accounts Desk",
    availableTags: ["parent_name", "student_name", "currency", "due_amount", "due_date", "batch_name"]
  },
  {
    id: "tpl-4",
    title: "Class Reschedule & Extra Lecture",
    type: "schedule_change",
    channel: "sms",
    templateBody: "Notice: An extra lecture of {{subject}} for batch {{batch_name}} is scheduled on {{date}} at {{time}} in {{classroom}}. Attendance is mandatory. - __INSTITUTE__",
    availableTags: ["subject", "batch_name", "date", "time", "classroom"]
  },
  {
    id: "tpl-5",
    title: "General Circular / Holiday Announcement",
    type: "general_announcement",
    channel: "whatsapp",
    templateBody: "Dear Parents and Students, the institute will remain closed on {{date}} on account of {{occasion}}. Regular batch timetable resumes the following day. Self-study assignments have been dispatched. - __INSTITUTE__",
    availableTags: ["date", "occasion"]
  }
];
