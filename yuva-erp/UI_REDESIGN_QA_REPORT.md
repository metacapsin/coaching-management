# AcademiaOS UI redesign: QA report (Phase 11, final regression)

Code tested: branch `design/final`, commit `2a9a97a`. Dates: 27 and 30 November 2026 (the code did not change between them).
Browser tests ran on a **temporary database with made-up people** on its own port; emails were written to a file. No real data, mail account, payment or live site
was touched. The browser engine was Chromium (the in-app browser; Edge for the screenshots).

## 1. Result

No fault caused by the redesign was found in Phase 11, so no screen code was changed. All automated checks pass. What is still open is in sections 9 and 10; the
open items marked "older" exist in the code from before the redesign or were seen there.

## 2. Builds and automated tests (30 November 2026)

| Check | Command | Result |
| --- | --- | --- |
| Frontend type check | `npm run lint` | passed, 152 source files |
| Frontend screen tests | `npm run test:ui` | **142 passed** in 30 files, 0 failed |
| Frontend production build | `npm run build` | passed, 1806 modules; script 1,081.70 kB (271.84 kB gzip), styles 129.06 kB |
| Backend type check | `npm run lint` | passed |
| Backend tests | `npm test` | **166 passed**, 0 failed, 0 skipped |
| Backend build | none in `package.json` (Node runs the TypeScript files) | not applicable |

The build warns that the script is over 500 kB. It was about the same before (1,086.22 kB).

The number of test cases went from 259 to 295 (counted in the source, `it(` / `test(` lines). No test is skipped, and no older test file was edited.

## 3. Was anything but the look changed? (`f1675f6` against `2a9a97a`)

| Compared | Result |
| --- | --- |
| `backend/`, `package.json`, lock file, build and test settings, `index.html` | no difference |
| App data layer (`src/Context`), `src/types` | no difference |
| Server calls | 64 before, 64 now |
| Calls of data-layer actions from screens | 122 before, 122 now |
| Browser storage keys, outside links | same |
| Role checks | one more `isTeacher`, used for the spoken name of a note box |
| Calculating lines | same sums; added: the position of the Download menu and of the calendar; "teachers" now written with the right plural |
| Click handlers | 398 before, 395 now: four attendance buttons became one repeated button (-3), "Show more details" removed (-1), phone menu dim page added (+1) |

## 4. Roles and modules verified

| Role | Pages in the menu | Also opened by the full screen check | Actions filled in and sent, result |
| --- | --- | --- | --- |
| Super Admin | 1 screen | 1 pop-up, 1 list | approve, reject (cancelled and with a reason), search, delete with a wrong and the right password, activity, both downloads, password change and back |
| Principal | 16 | 24 tabs, 62 pop-ups, 66 lists | 30 actions, no error (27 Nov) |
| Teacher | 9 | 8 pop-ups, 15 lists | 28 results, **same as recorded in Phase 6** |
| Student | 7 | 2 pop-ups, 6 lists | 30 results, **same as recorded in Phase 7** |
| Parent | 5 | 2 pop-ups, 2 lists | 41 results, **same as recorded in Phase 8** |
| Signed out | website, sign in, parent and Super sign in, public rules, payment | | 25 results as in Phase 9: wrong password, wrong tab, kept / not kept sign in, add coaching, forced password, rules agreement, sign out |

Forgot password was also completed with the correct code (taken from the test mail file): the new password signs in, the old one is refused.

## 5. Light mode, dark mode, screen widths (27 November 2026)

All five experiences, both themes, at 1920, 1600, 1440, 1366, 1024, 768, 390 and 360 px; every page, tab, pop-up and list the check could open.

| Looked for | Light | Dark |
| --- | --- | --- |
| Hard-to-read words (under the contrast limit), letters under 11 px | none | none; one box the check skipped was unreadable and is fixed since (section 11) |
| A box that keeps the colour of the other theme | none | none |
| Sideways scroll of the page, cut-off or overlapping buttons | none | none |
| Buttons without a name, broken words ("undefined", "NaN"), console errors | none | none |

The only sideways scroll is **a wide table inside its own box** (allowed by the brief). Widest at 360 px: Team 429 px, message log 678 px, overdue fees 411 px,
batch comparison report 331 px. Principal only; the other roles had none.

Theme memory: for all five roles the chosen theme stayed after reload, on every page, after sign out and after signing in again; the parent and Super sign-in pages
follow it. If nobody chose, the website opens dark (the user's decision) and the app light.

Empty states (a new coaching with no data, all roles) were checked in Phase 10 on 26 November and not repeated.

## 6. Search, filters, downloads, backup, permissions (30 November 2026)

| Check | Result |
| --- | --- |
| 20 search boxes (Principal 10, Teacher 4, Student 3, Parent 2, Super 1) | a word that matches nothing changes the list, an empty box brings it back; a known word is found where one was tried (not on Enquiries) |
| Filters: 26 choosing lists, 95 choices (Parent has none) | no error, no broken text |
| Downloads: 9 lists as PDF and Excel, 3 fee receipts (Principal, Student, Parent), backup file | 22 files, each a real file of its kind and not empty |
| Delete questions: student, account, batch | Cancel keeps everything; a batch with students is refused; an empty batch is deleted only after the tick |
| "Delete all data" | button off until `DELETE` is typed; Cancel keeps everything; then 0 students, batches, receipts and tests; the 4 accounts stay |
| Restore from a file and from a stored server backup | button off until `RESTORE` is typed; the same counts came back |
| Pages of another role typed in the address bar | Teacher (8 pages), Student (10) and Parent (11) go to their home page; the parent's `/leave` shows a note; Principal's `/leave` goes home; Super stays on its one screen |
| Server: 162 routes, 387 calls made without the needed sign in | **all refused** (401 or 403) |

## 7. Printing (27 November 2026)

Ten cases: fee receipt (Principal, Student, Parent), report card (Principal, Teacher), admit cards, ID card, student file, reports page, My results. With the print
styles shown on screen, each starts on white, shows only its own sheet, and the dark theme returns afterwards.

## 8. Screenshots

1440 x 900, first screen of the page, same test data. "Before" is `f1675f6`, which already had the clean look, so several pairs differ only in details.

| Screen | Before light | After light | Before dark | After dark |
| --- | --- | --- | --- | --- |
| Super Admin | [open](ui-redesign-screenshots/before/01-super-admin-light.jpg) | [open](ui-redesign-screenshots/after/01-super-admin-light.jpg) | [open](ui-redesign-screenshots/before/01-super-admin-dark.jpg) | [open](ui-redesign-screenshots/after/01-super-admin-dark.jpg) |
| Principal dashboard | [open](ui-redesign-screenshots/before/02-principal-dashboard-light.jpg) | [open](ui-redesign-screenshots/after/02-principal-dashboard-light.jpg) | [open](ui-redesign-screenshots/before/02-principal-dashboard-dark.jpg) | [open](ui-redesign-screenshots/after/02-principal-dashboard-dark.jpg) |
| Students | [open](ui-redesign-screenshots/before/03-students-light.jpg) | [open](ui-redesign-screenshots/after/03-students-light.jpg) | [open](ui-redesign-screenshots/before/03-students-dark.jpg) | [open](ui-redesign-screenshots/after/03-students-dark.jpg) |
| Attendance | [open](ui-redesign-screenshots/before/04-attendance-light.jpg) | [open](ui-redesign-screenshots/after/04-attendance-light.jpg) | [open](ui-redesign-screenshots/before/04-attendance-dark.jpg) | [open](ui-redesign-screenshots/after/04-attendance-dark.jpg) |
| Fees | [open](ui-redesign-screenshots/before/05-fees-light.jpg) | [open](ui-redesign-screenshots/after/05-fees-light.jpg) | [open](ui-redesign-screenshots/before/05-fees-dark.jpg) | [open](ui-redesign-screenshots/after/05-fees-dark.jpg) |
| Teacher dashboard | [open](ui-redesign-screenshots/before/06-teacher-dashboard-light.jpg) | [open](ui-redesign-screenshots/after/06-teacher-dashboard-light.jpg) | [open](ui-redesign-screenshots/before/06-teacher-dashboard-dark.jpg) | [open](ui-redesign-screenshots/after/06-teacher-dashboard-dark.jpg) |
| Student portal | [open](ui-redesign-screenshots/before/07-student-portal-light.jpg) | [open](ui-redesign-screenshots/after/07-student-portal-light.jpg) | [open](ui-redesign-screenshots/before/07-student-portal-dark.jpg) | [open](ui-redesign-screenshots/after/07-student-portal-dark.jpg) |
| Parent portal | [open](ui-redesign-screenshots/before/08-parent-portal-light.jpg) | [open](ui-redesign-screenshots/after/08-parent-portal-light.jpg) | [open](ui-redesign-screenshots/before/08-parent-portal-dark.jpg) | [open](ui-redesign-screenshots/after/08-parent-portal-dark.jpg) |

## 9. Open issues (not changed; each needs a decision)

| # | Issue | Since |
| --- | --- | --- |
| 1 | F17, corrected on 30 November: a coaching gets the message templates when its principal first opens the app, so a normally registered coaching has them. Only a coaching whose data was written before that first visit (as in the test data used earlier) has none; there is still no screen to add one | older, rare |
| 2 | A test or homework that the teacher has not confirmed yet is already shown to the student | older |
| 3 | Super Admin "Forgot your password?" opened a second time still says "Password changed" until reload | older |
| 4 | On Notice Board and Study Material a search with no match says "No notices yet" / "Nothing here yet" | older |
| 5 | Pages hidden behind a printed sheet keep their height, so a printer may add empty pages after it | older |
| 6 | Wide tables scroll sideways inside their box on phones and tablets | allowed; could be improved |
| 7 | Some numbers appear in more than one dashboard card | kept at the user's request |
| 8 | Server actions without a screen (add or edit a coaching, record a payment, suspend, reset a principal's password, demo requests); no subscription screen | older, decision D1 |
| 9 | Teacher and student registration forms exist but no button opens them | older, decision D2 |
| 10 | One website test (`coachingsList`) once failed on its 1 second wait on a busy computer (Phase 8); it has passed since | test timing |

## 10. Not tested, and why

| Not tested | Why |
| --- | --- |
| A real phone or tablet, Safari, Firefox | only a Chromium browser with set screen sizes was available |
| A screen reader | not available; only names, roles and focus were checked in the page |
| A real printer or a saved PDF of a printed page | print styles were shown on screen only |
| What is written inside the PDF and Excel files | only the file type and size were checked by program |
| Real email delivery, connecting a Gmail account | the test server writes emails to a file; no mail account was used |
| A real UPI payment, WhatsApp | no real money or messages |
| Choosing a photo, logo or certificate file in the screens | not part of the automated actions |
| The live site (Render) and the real database | nothing was deployed; real data is not used for testing |
| Speed under many users or much data | not part of this work |

## 11. After this report

**Student and parent home, 30 November (asked by the user).** With little data the right column ended early and left a large empty area (caused by the Phase 7
layout). The cards now stand two by two, "My Test Results" across both. Checked: type check, 143 frontend tests, build; the home with little and with much data at
1920, 1366, 1024 or 768, and 390 or 360 px; student and parent screen check in light and dark at the 8 widths (clean); the 30 student and 41 parent results are the
same as before. The "after" screenshots of the student and parent portal were taken again.

**"Getting started" box, 30 November (asked by the user).** In dark mode, for a new coaching, the box stayed pale and the step names could not be read (older than
the redesign). The screen check does not measure words on a colour fade, so it missed this; it was seen on a screenshot. The fade is replaced by one flat colour.
Words in the box measured in light and dark at 1366 and 360 px, also with the mouse on a step: lowest contrast 7.2 to 1. A test now refuses pale fades.

The work is on `design/final`. The branch that the live site is built from (`feature/node-backend`) does not have these phases: merging and deploying are separate
steps, to be done only when asked.
