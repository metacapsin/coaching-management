import type { AuthUser } from '../../Context/AuthContext';
import type { Salary } from '../../types';

// One person who can be paid and marked present. A teacher counts only with a login.
export interface PayPerson {
  key: string; // the attendance of a day is written under this
  name: string;
  note: string;
  role: Salary['role'];
  account?: AuthUser;
  salary?: Salary;
}

export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export const salaryOf = (salaries: Salary[], name: string) => salaries.find(s => s.role === 'teacher' && sameName(s.name, name));

// the teacher added last stands on top
export const newestFirst = (a: AuthUser, b: AuthUser) => (b.createdAt || '').localeCompare(a.createdAt || '');

// The teachers with an approved login, then the staff / other people of the salary list (they never had a login)
export const payPeople = (users: AuthUser[], salaries: Salary[]): PayPerson[] => [
  ...users
    .filter(u => u.role === 'teacher' && u.status === 'active')
    .sort(newestFirst)
    .map(account => {
      const salary = salaryOf(salaries, account.name);
      return { key: salary?.id ?? account.id, name: account.name, note: account.subject || salary?.notes || '', role: 'teacher' as const, account, salary };
    }),
  ...salaries.filter(s => s.role !== 'teacher').map(salary => ({ key: salary.id, name: salary.name, note: salary.notes || '', role: salary.role, salary }))
];
