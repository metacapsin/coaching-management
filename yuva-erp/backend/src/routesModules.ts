// One set of routes for EVERY module of the institute (students, batches, fees, exams, ...).
//
//   GET    /api/<module>         the list (what the person may see)
//   GET    /api/<module>/<id>    one record
//   POST   /api/<module>         add a record (the id is made by the server when it is not sent; an id that exists gives 409)
//   PUT    /api/<module>/<id>    replace a record (404 when it does not exist)
//   DELETE /api/<module>/<id>    remove a record
//
// The rules are the SAME as in the rest of the app: every write goes through saveInstituteChanges (applyChanges), so what a teacher, a student or
// the principal may do is decided in one place only (scope.ts). Everything comes from and goes to the database of the coaching: there is no
// sample data anywhere in the server.

import { route } from './http.ts';
import { HttpError } from './errors.ts';
import { isDict, scopeInstitute } from './scope.ts';
import { saveInstituteChanges } from './routes.ts';
import { newId } from './validate.ts';

interface Module {
  list: string; // the name of the list in the database
  prefix: string; // the start of a new id
  readOnly?: boolean; // written by its own routes only
}

/** The address of a module -> its list in the database. */
export const MODULES: Record<string, Module> = {
  courses: { list: 'courses', prefix: 'c' },
  batches: { list: 'batches', prefix: 'b' },
  students: { list: 'students', prefix: 'st' },
  attendance: { list: 'attendance', prefix: 'att' },
  fees: { list: 'transactions', prefix: 'tx' }, // the fee receipts
  exams: { list: 'exams', prefix: 'ex' },
  timetable: { list: 'timetable', prefix: 'tt' },
  templates: { list: 'templates', prefix: 'tpl' },
  'notification-logs': { list: 'notificationLogs', prefix: 'nl' },
  enquiries: { list: 'enquiries', prefix: 'enq' },
  notices: { list: 'announcements', prefix: 'ann' },
  materials: { list: 'materials', prefix: 'mat' }, // study material and homework
  expenses: { list: 'expenses', prefix: 'exp' },
  salaries: { list: 'salaries', prefix: 'sal' },
  'staff-attendance': { list: 'staffAttendance', prefix: 'sa' },
  library: { list: 'books', prefix: 'bk' },
  submissions: { list: 'submissions', prefix: 'sub', readOnly: true }, // the student marks the homework done: PUT /api/homework/<id>
};

// a record has to be an object with something in it (a text or an empty object is not a record)
const isRecord = (v: any): boolean => isDict(v) && Object.keys(v).some((k) => k !== 'id');

const listOf = async (c: any, list: string): Promise<any[]> => {
  const view = await scopeInstitute(c.user, c.store);
  return Array.isArray(view[list]) ? view[list] : [];
};

function register(name: string, m: Module): void {
  const base = `/api/${name}`;

  route(base, ['GET'], 'user', async (c) => {
    const items = await listOf(c, m.list);
    return { module: name, count: items.length, items };
  });

  route(`${base}/<id>`, ['GET'], 'user', async (c) => {
    const id = String(c.req.params.id);
    const item = (await listOf(c, m.list)).find((x) => x?.id === id);
    if (!item) throw new HttpError(404, 'Not found.');
    return { module: name, item };
  });

  if (m.readOnly) return;

  const write = async (c: any, item: any, mustExist: boolean) => {
    if (!isRecord(item)) throw new HttpError(400, 'Send the record as an object with its fields.');
    const id = String(item.id);
    const exists = (await c.store.find(m.list, { _id: id })).length > 0;
    if (mustExist && !exists) throw new HttpError(404, 'Not found.');
    if (!mustExist && exists) throw new HttpError(409, 'A record with this id already exists.');
    const result = await saveInstituteChanges(c, { [m.list]: { upsert: [item] } });
    // the record as the person sees it now (the server may have changed it: a roll number, a receipt number)
    const now = (await listOf(c, m.list)).find((x) => x?.id === id) ?? item;
    return { module: name, item: now, ...result };
  };

  route(base, ['POST'], 'user', async (c) => {
    const b = c.body();
    if (!isRecord(b)) throw new HttpError(400, 'Send the record as an object with its fields.');
    const item = { ...b, id: typeof b.id === 'string' && b.id.trim() ? b.id.trim() : newId(m.prefix) };
    return write(c, item, false);
  });

  route(`${base}/<id>`, ['PUT'], 'user', async (c) => {
    const b = c.body();
    if (!isRecord(b)) throw new HttpError(400, 'Send the record as an object with its fields.');
    return write(c, { ...b, id: String(c.req.params.id) }, true);
  });

  route(`${base}/<id>`, ['DELETE'], 'user', async (c) => {
    const id = String(c.req.params.id);
    const exists = (await c.store.find(m.list, { _id: id })).length > 0;
    if (!exists) throw new HttpError(404, 'Not found.');
    const result = await saveInstituteChanges(c, { [m.list]: { remove: [id] } });
    return { module: name, removed: id, ...result };
  });
}

for (const [name, m] of Object.entries(MODULES)) register(name, m);

// The profile of the institute (one record).
route('/api/profile', ['GET'], 'user', async (c) => {
  const view = await scopeInstitute(c.user, c.store);
  return { profile: view.profile ?? null };
});

route('/api/profile', ['PUT'], 'user', async (c) => {
  const b = c.body();
  if (!isRecord(b)) throw new HttpError(400, 'Send the profile as an object with its fields.');
  const result = await saveInstituteChanges(c, { profile: b });
  const view = await scopeInstitute(c.user, c.store);
  return { profile: view.profile ?? b, ...result };
});

// Leave: asked by the student / teacher and decided by the principal on their own routes (routes.ts); here it can be read like every module.
// (the same parameter name as the route that exists, so that both share one address)
route('/api/leaves', ['GET'], 'user', async (c) => {
  const items = await listOf(c, 'leaveRequests');
  return { module: 'leaves', count: items.length, items };
});

route('/api/leaves/<leave_id>', ['GET'], 'user', async (c) => {
  const id = String(c.req.params.leave_id);
  const item = (await listOf(c, 'leaveRequests')).find((x) => x?.id === id);
  if (!item) throw new HttpError(404, 'Not found.');
  return { module: 'leaves', item };
});
