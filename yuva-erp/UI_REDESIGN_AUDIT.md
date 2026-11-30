# AcademiaOS: UI redesign audit (Phase 1)

Date: 25 November 2026. Code audited: commit `f1675f6` (branch `design/final` was made from it).
**Nothing in the application was changed in this phase.** This file is the only addition.

How it was checked: the source was scanned file by file (page and pop-up headings, actions, roles, colours, labels), key parts were read, the server routes and access
rules were listed, all existing checks were run, and a throwaway copy of the app with a temporary in-memory database was measured in a browser. Real data was not touched.

Short names: **SA** Super Admin, **P** Principal, **T** Teacher, **S** Student, **Pa** Parent, **Out** not signed in. **B** = browser check in light and dark.

## 1. Where the project stands

Already done before this audit (do not rebuild): light theme by default with a dark switch, one blue accent for buttons and links, white sidebar on a soft grey page, one page
heading on every page, one number strip on module pages, flat cards, the approved Principal dashboard, calm home pages for Teacher / Student / Parent, one mobile drawer.

Still to do: the findings in section 6, shared form and pop-up consistency, dark mode readability, sign-in and public pages, and the final reports.

## 2. Roles and pages

| Experience | How the code knows it | Sign in | Pages |
| --- | --- | --- | --- |
| Super Admin | `role = super` | `/super` | One screen of its own (`SuperAdminApp`) |
| Principal | `role = admin` | `/` tab "Coaching Admin" | Dashboard, Students, Enquiries, Attendance History, Fees, Exams, Batches, Parent Broadcasts, Notice Board, Study Material, Library, Rules, Reports, Expenses, Team, Settings (16; leave requests are inside Notice Board) |
| Teacher | `role = teacher` | `/` tab "Teacher / Student" | Dashboard, Daily Attendance, Exams, Notices, Material, Leave, Library, Rules, My Account |
| Student | `role = student`, not `isParent` | `/` tab "Teacher / Student" | Portal, Notices, Material, Leave, Library, Rules, My Account |
| Parent | `role = student` with `isParent` | `/parent` | Portal, Notices, Material, Rules, My Account (no Library, no Leave in the menu; `/leave` only shows a note) |

Page addresses: `/dashboard /admissions /enquiries /attendance /fees /exams /batches /broadcasts /notices /study-material /leave /library /reports /expenses /team /rules /settings`.
Public addresses: `/` (website and sign in), `/parent`, `/super`, `/pay?...`, `/rules/<coaching id>`.
Order after sign in: forced password change, then rules agreement (teacher, student, parent), then the app.

## 3. Server contracts the screens depend on (must not change)

- Coaching data: read with `GET /api/sync`, saved with `PUT /api/institute`. The server decides what each role may read and write (`backend/src/scope.ts`).
- Accounts: `/api/auth/*`, `/api/users/*`, `/api/rules`, `/api/leaves`, `/api/homework/<id>`.
- Emails: fee notice, broadcast, exam notice and result, attendance, homework, receipt; `/api/mail-settings`.
- Backups: `/api/backup`, `/api/backups`. Public: `/api/public/*`, `/api/logo/...`, `/api/photos/...`.
- Per-module routes (`/api/students`, `/api/fees`, ...) exist and are tested; the screens do not call them.
- Super Admin routes with **no screen today**: add a coaching, edit it, record a payment, suspend, reset the principal password, demo requests (`superApi.ts` has the calls).

Parent limits on the server: no library books, no leave requests, homework "done" only for a student, student-channel messages and teacher notices are filtered out.

## 4. Theme behaviour today

- Saved in `localStorage` key `academia_os_theme_v1`; `index.html` applies dark before drawing; no saved value means light.
- Dark mode works by turning the slate scale around plus broad selectors such as `[class*="bg-white"]` (67 attribute selectors and 13 `!important` in `index.css`).
  This is fragile: a class like `print:bg-white` also matches. It already caused one bug (fixed on 25 November).
- Light mode inside the app uses darker text and borders (`.app-shell`), added because the pages were hard to see.
- Printing switches to the light theme.
- Colour names `blue`, `indigo`, `sky` and `orange` all show blue; `violet`, `teal`, `pink`, `purple` still show their own colours in a few places.

## 5. Measured now

Widths 1920, 1600, 1440, 1366, 1024, 768, 390 and 360; every menu page of all five experiences.

| Experience | Sideways scroll or chart label overlap | Text below contrast guideline, light | Text below contrast guideline, dark | Script errors |
| --- | --- | --- | --- | --- |
| Principal | none | few (green, "Not decided", "No notes") | muted text on most pages (Fees 30, Team 24) | none seen |
| Teacher | none | few (green "Joined", "No notes") | muted text | none seen |
| Student | none | 1 (green amount) | home page 15, including one unreadable card | none seen |
| Parent | none | 1 (green amount) | home page 15, including one unreadable card | none seen |
| Super Admin | none | none | 2 | none seen |
| Public pages | none | hints on parent, super and payment pages | the same hints | not measured |

Pop-ups (Principal, 20 tried): the colours of the 19 measured ones were readable in both themes (the fee receipt was checked for size only); the problems found are F1-F3, F8, F9 and F11.

## 6. Existing problems (found, not yet fixed)

| ID | Level | Problem | Evidence | Phase |
| --- | --- | --- | --- | --- |
| F1 | High | Phone (360 px): the student dossier header is cut; the print, ID card and close buttons are off screen | browser, screenshot | 5 |
| F2 | High | Phone: in "Fee Received from Parent" the Cancel button is off screen and the WhatsApp button is cut | browser, screenshot | 5 |
| F3 | High | Phone: in marks entry the "Publish Scorecard" button is cut | measured | 5 |
| F4 | High | Dark: the "next test" card of Student and Parent home is unreadable (1.4 : 1) | measured | 2 / 7 |
| F5 | High | Dark: in the message preview of Parent Broadcasts the recipient name is invisible (1 : 1) | measured | 2 / 5 |
| F6 | Medium | Dark: small grey text is weak (3.1 : 1), "No notes" and "Not decided" weaker (1.9 : 1) | measured | 2 |
| F7 | Medium | Light: green amounts and labels 3.1-3.7 : 1, "Not decided" / "No notes" 2.0, "Connected to server" 2.5, sign-in page hints 2.5-2.6 | measured | 2 / 9 |
| F8 | Medium | Not announced as a dialog to screen readers: new admission, edit student, dossier, record payment, fee receipt, schedule exam, marks, new batch, class period, add teacher, teacher details | measured | 5 |
| F9 | Medium | Fields with no connected label, for example Settings 12, Edit student 11, Add teacher 8, My account 3-5 | measured | 2 / 5 |
| F10 | Low | A button with only an icon and no name on Parent Broadcasts, Team and in Add teacher | measured | 5 |
| F11 | Low | Esc does not close "Add teacher" and "Teacher details" (for the long form this may be on purpose) | measured | 5 |
| F12 | Low | Violet, purple, teal and pink are still used in the bell, notices, dossier, enquiries, exams, expenses, team, admit card, dashboard extras, website | source | 5 / 9 |
| F13 | Decision | Website and sign-in texts promise "CSV" downloads and Super Admin subscription records; the screens give PDF / Excel and have no subscription screen | source | ask user |
| F14 | Low | `PROJECT_STATUS.md` is out of date (for example the subscription screen) | read | 11 |
| F15 | Info | The built script is one file of 1,086 kB; the build warns | build | not UI |
| F16 | Info | A comment in `SuperLoginPage.tsx` still mentions an email code that was removed | source | 9 |

## 7. Existing tests and today's result

| Check | Command | Result |
| --- | --- | --- |
| Frontend types | `npm run lint` | pass |
| Frontend tests | `npm run test:ui` | 103 passed, 23 files (jsdom prints "scrollTo not implemented", harmless) |
| Frontend build | `vite build` | pass, with the size warning (F15) |
| Backend types | `npm run lint` | pass |
| Backend tests | `npm test` | 166 passed, 0 failed |

Frontend tests cover: access rules, page addresses, website and sign in, theme, search, bell, add coaching, coaching list, enquiry picker, name fields, passwords, pickers,
library, progress charts, payment page, PDF, Excel, file saving, countries, parent texts. Backend tests cover: roles and permissions, coachings kept apart, the main flows, module routes.
**Not covered by automated tests:** most page layouts, most pop-ups, dark mode, screen widths, printing. These need browser checks.

## 8. File inventory and plan

### 8.1 Shell, routing and data

The frame of the app. Data files are listed so that nobody touches them in a UI phase.

| File | What it does now | Planned UI change | Must stay the same | Theme | Roles | Test |
| --- | --- | --- | --- | --- | --- | --- |
| `App.tsx` | Sidebar, mobile drawer, page switch, sign-in gate, global pop-ups | Phase 3: dark muted text in the menu; drawer look only | `mayOpen`, parent has no Library or Leave menu, gate order (password, rules, super), drawer behaviour | Both | All | routes, screens, B |
| `main.tsx` | Starts React inside ErrorBoundary | None | All | - | All | build |
| `index.css` | Colour scales, dark mode, print, landing and app overrides | Phase 2: named light/dark tokens; remove broad `[class*=]` rules step by step | Print on white, landing look, current readable light colours | Both (core) | All | landingTheme, B |
| `Context/Access.ts` | Which role opens which page | None | `ROLE_TABS`, `canAccessTab`, `canManageInstitute` | - | All | access |
| `Context/AuthContext.tsx` | Sign in, sessions, accounts | None | Everything | - | All | screens, password |
| `Context/InstituteContext.tsx` | All coaching data: loads from `/api/sync`, saves to `/api/institute` | None | Everything (calculations, saving, queue) | - | P T S Pa | backend tests, noticebell |
| `types/index.ts` | Data types | None | All fields | - | All | tsc |
| `data/defaults.ts` | Empty starting values | None | No sample data is added | - | P | tsc |
| `data/siteInfo.ts` | Texts and pictures of the website | Only if finding F13 is approved | Layout data | - | Out | landing |
| `i18n/LangContext.tsx` | English text pass-through | None | All | - | All | tsc |

### 8.2 Layout

| File | What it does now | Planned UI change | Must stay the same | Theme | Roles | Test |
| --- | --- | --- | --- | --- | --- | --- |
| `layout/Navbar.tsx` | Search, theme, save state, date, add buttons, bell, profile | Phase 3: spacing, dark text | Search keys, `/` shortcut, add buttons, profile menu | Both | All | navbarSearch, B |
| `layout/NoticeBell.tsx` | Notification bell and list | Phase 3: teal/violet type colours to the palette; dark text | What each role sees, read memory, jump to item | Both | P T S Pa | noticebell, B |
| `layout/MailBanner.tsx` | Principal: connect own Gmail | Phase 3: smaller, calmer | Shown rule, dismiss, link to settings | Both | P | B |
| `layout/ConnectionScreen.tsx` | Server connecting / not reachable | Phase 9: tokens | Retry | Both | All | B |
| `layout/ErrorBoundary.tsx` | Crash message | Phase 9: tokens | Reload | Both | All | tsc |
| `layout/Rolescope.tsx` | Type of the scoped exam result | None | All | - | S Pa | tsc |

### 8.3 Super Admin

| File | What it does now | Planned UI change | Must stay the same | Theme | Roles | Test |
| --- | --- | --- | --- | --- | --- | --- |
| `super/SuperAdminApp.tsx` | Own shell: numbers, approval requests, coaching cards, search, filter, download list, activity, account, delete | Phase 4: dark muted text, label for search/filter | Approve, reject, switch on, delete with password, PDF/Excel list; no coaching pages | Both | SA | coachingsList, backend coachings, B |
| `super/superApi.ts` | Super Admin calls | None | All endpoints (also those with no screen) | - | SA | backend |

### 8.4 Pages (views)

All pages already use one page heading and (module pages) one number strip.

| File | What it does now | Planned UI change | Must stay the same | Theme | Roles | Test |
| --- | --- | --- | --- | --- | --- | --- |
| `views/DashboardView.tsx` | Principal dashboard: 4 cards, 2 charts, 3 lists, "Show more details" | Phase 5: dark muted text; pink accents in the extra cards | Numbers, chart data, shortcuts, extra cards stay | Both | P | screens, B |
| `views/AdmissionsView.tsx` | Students: search, filters, table, profile side panel | Phase 5: green text contrast, label for search | No row actions added; panel actions, notice, WhatsApp, export | Both | P | B |
| `views/EnquiriesView.tsx` | Enquiries list and follow-ups | Phase 5: "Not decided" contrast, violet badge | WhatsApp, one-click admit, delete, export | Both | P | enquirySuggest, B |
| `views/AttendanceHistoryView.tsx` | Principal attendance history and charts | Phase 5: filter row labels | Filters, counts, export | Both | P | backend, B |
| `views/AttendanceView.tsx` | Teacher marks attendance | Phase 6: contrast of the selected "Joined" button | Per subject marking, save, alerts only for class teacher, export | Both | T | backend roles, B |
| `views/FeesView.tsx` | Numbers, chart, receipts, overdue, programs | Phase 5: dark muted text in tables | Fee maths, receipts, cancel, reminders, export | Both | P | backend flow, B |
| `views/ExamsView.tsx` | Tests, marks, ranks, cards | Phase 5/6: violet admit-card button, "No notes" contrast | Marks, ranks, teacher confirm, notices, print | Both | P T | backend, B |
| `views/BatchesTimetableView.tsx` | Batches and weekly timetable | Phase 5: dark muted text | Assignments, clash checks, delete rules | Both | P | backend, B |
| `views/NotificationsView.tsx` | Message composer, templates, log | Phase 5: fix dark preview (F5), label fields | WhatsApp links, queue, email send | Both | P | parentNotices, B |
| `views/NoticesView.tsx` | Notice board, activity, principal leave requests | Phase 5-8: teal/violet marks, dark text | Visibility per role, pin, delete, leave decisions | Both | P T S Pa | noticebell, backend, B |
| `views/MaterialView.tsx` | Study material and homework | Phase 5-8: dark text | Teacher confirm, student "Mark as done", parent read only | Both | P T S Pa | backend, B |
| `views/LeavePage.tsx` | Leave form and own requests | Phase 6/7: dark text | Rules of dates and reason, certificate optional, parent sees message only | Both | T S | backend, B |
| `views/LeaveSection.tsx` | Principal: approve or reject leave, proof | Phase 5: teal badge | Proof only for the principal | Both | P | backend, B |
| `views/LibraryView.tsx` | Books by link | Phase 5-7: labels | Add/edit/delete rules, no parent access | Both | P T S | library, B |
| `views/ReportsView.tsx` | Report tables, export, print | Phase 5: tabs look | Calculations, PDF/Excel, print | Both | P | B |
| `views/ExpensesView.tsx` | Expenses and profit, three tabs | Phase 5: category colours | Profit maths, export | Both | P | backend, B |
| `views/SalariesPanel.tsx` | Teacher salaries | Phase 5: table consistency | Pay writes an expense; only teachers are added | Both | P | backend, B |
| `views/StaffAttendancePanel.tsx` | Teacher attendance by day and month | Phase 5: table consistency | Status types, counts, export | Both | P | backend, B |
| `views/Teamview.tsx` | Accounts, requests, add teacher, passwords, my account | Phase 5/6: labels (F9), purple role badge, dark text, split nothing | All account actions and permissions, identity number hidden | Both | P T S Pa | password, countries, backend, B |
| `views/SettingsView.tsx` | Institute profile, logo, backup, restore | Phase 5: labels (F9), section spacing | Backup/restore, confirmations | Both | P | backend, B |
| `views/MailSettings.tsx` | Own Gmail for emails | Phase 5: labels | Save, test, remove; password never shown | Both | P | backend, B |
| `views/RulesView.tsx` | Rules text | Phase 5-8: reading width | RulesGate and public page use the same text | Both | P T S Pa Out | B |
| `views/Teacherhomeview.tsx` | Teacher home | Phase 6: green label contrast, dark text | Only own batches | Both | T | screens, B |
| `views/Studentportalview.tsx` | Student and parent home | Phase 7/8: fix dark next-test card (F4), green text | Own data only, pay button, receipts, `isParent` checks | Both | S Pa | progress, backend roles, B |

### 8.5 Pop-ups (modals)

Common plan in Phase 5: same frame, labelled fields, announced as dialog (F8), Esc, fits a 360 px phone.

| File | What it does now | Planned UI change | Must stay the same | Theme | Roles | Test |
| --- | --- | --- | --- | --- | --- | --- |
| `modals/AdmissionModal.tsx` | New admission | Dialog role, labels | Validation, logins, documents, emails | Both | P | nameInput, B |
| `modals/AdmissionDocuments.tsx` | Document pictures | Look only | Only the principal reads them | Both | P | B |
| `modals/EditstudentModal.tsx` | Edit / confirm student | Dialog role, labels | Fee and batch rules | Both | P | B |
| `modals/StudentDetailModal.tsx` | Student dossier with tabs | Fix phone header (F1), dialog role, violet tab colour | All tabs and actions | Both | P | B |
| `modals/StudentLoginCard.tsx` | Create student/parent login | Look only | Temporary password rules | Both | P | B |
| `modals/EnquiryModal.tsx` | Add/edit enquiry | Labels | Name picker fills fields | Both | P | enquirySuggest, B |
| `modals/RecordPaymentModal.tsx` | Record a fee | Fix phone buttons (F2), dialog role | Amount rules, receipt, WhatsApp, email | Both | P | backend, B |
| `modals/PrintableFeeReceiptModal.tsx` | Receipt view, PDF, email | Dialog role | Print and PDF layout | Screen both, paper white | P S Pa | simplePdf, B |
| `modals/CancelReceiptModal.tsx` | Cancel a receipt | Look only | Reason required | Both | P | backend, B |
| `modals/CourseModal.tsx` | Program and fee | Labels | Validation | Both | P | B |
| `modals/CreateExamModal.tsx` | Schedule test | Dialog role, labels | Validation | Both | P T | B |
| `modals/EditExamModal.tsx` | Edit test | Labels | Entered marks stay valid | Both | P T | B |
| `modals/ExamMarksModal.tsx` | Marks entry | Fix phone publish button (F3), dialog role | Enter key moves on, absent, publish | Both | P T | backend, B |
| `modals/PrintableAdmitCardModal.tsx` | Admit cards | Violet to palette | Print layout | Paper white | P | B |
| `modals/PrintableReportCardModal.tsx` | Report card | Dialog role | Ranks, print, WhatsApp | Paper white | P T | B |
| `modals/PrintableMyResultsModal.tsx` | Own results to print | Look only | No classmate marks | Paper white | S Pa | B |
| `modals/PrintableIdCardModal.tsx` | ID card | Look only | Print size | Paper white | P | B |
| `modals/CreateBatchModal.tsx` | New batch | Dialog role | Class teacher rule | Both | P | B |
| `modals/EditbatchModal.tsx` | Edit batch | Dialog role, labels | Same | Both | P | B |
| `modals/CreateTimetableModal.tsx` | New class period | Dialog role, labels | Clash check | Both | P | B |
| `modals/EdittimetableModal.tsx` | Edit class period | Dialog role, labels | Clash check | Both | P | B |
| `modals/AttendanceAbsentAlertModal.tsx` | Tell parents | Dialog role | Class teacher / principal only | Both | P T | backend, B |
| `modals/NoticeModal.tsx` | Write a notice | Labels | Audience rules | Both | P T | B |
| `modals/MaterialModal.tsx` | Material / homework | Labels | Teacher batches only | Both | P T | B |
| `modals/ExpenseModal.tsx` | Expense | Labels | Validation | Both | P | B |
| `modals/TeacherDetailsModal.tsx` | Teacher registration details | Dialog role, Esc (F11) | Principal only, number hidden | Both | P | B |

### 8.6 Shared parts (ui)

Phase 2 starts here: pages follow when these are right.

| File | What it does now | Planned UI change | Must stay the same | Theme | Roles | Test |
| --- | --- | --- | --- | --- | --- | --- |
| `ui/PageHeader.tsx` | Heading of a page | Keep | API | Both | All | B |
| `ui/StatStrip.tsx` | Numbers of a page | Keep | Click cells | Both | All | B |
| `ui/HomeBlocks.tsx` | Cards, home top, area and ring charts | Dark chart labels | Chart maths | Both | P T S Pa | progress, B |
| `ui/HomeCards.tsx` | Notices, material, follow-ups, getting started | Tokens | Links | Both | P T S Pa | B |
| `ui/ProgressCharts.tsx` | Marks and attendance bars | Dark text | Values | Both | S Pa | progress |
| `ui/ModalShell.tsx` | Pop-up frame (dialog, Esc, close) | Become the one frame of all pop-ups | Esc and close | Both | All | B |
| `ui/Pickers.tsx` | Own select and date picker | One height, radius, focus; connect labels | Keyboard behaviour | Both | All | pickers |
| `ui/DialCodePicker.tsx` | Country phone code | Same as pickers | Validation | Both | P | countries |
| `ui/TeacherSelect.tsx` | Teacher choice | Same as pickers | List rule | Both | P T | B |
| `ui/ExportMenu.tsx` | PDF / Excel button | Keep | Files | Both | All | xlsx, simplePdf |
| `ui/Pager.tsx` | Page buttons | Keep | Paging | Both | P | B |
| `ui/NameInput.tsx` | Name field with red warning | Same input look | No numbers or symbols rule | Both | All | nameInput, names |
| `ui/PasswordInput.tsx` | Password with eye | Same input look | Show / hide | Both | All | password |
| `ui/ThemeToggle.tsx` | Light / dark button | Keep | Key `academia_os_theme_v1`, light default, white print | Core | All | landingTheme |
| `ui/OrgLogo.tsx` | Coaching logo | Keep | Fallback letter | Both | All | B |
| `ui/StudentAvatar.tsx` | Photo or initials | Use in the 3 pages that still have their own copy | Broken photo fallback | Both | P T | B |
| `ui/NeedFirst.tsx` | "Add this first" note | Tokens | Links | Both | P T | B |
| `ui/TypedSignature.tsx` | Signature on printed papers | None | Print | Paper | P S Pa | B |
| `ui/useEscape.ts` | Esc key | Use where Esc is missing | Behaviour | - | All | B |

### 8.7 Sign in, website and payment

Phase 9 (parent in Phase 8).

| File | What it does now | Planned UI change | Must stay the same | Theme | Roles | Test |
| --- | --- | --- | --- | --- | --- | --- |
| `auth/AuthPage.tsx` | Sign in (2 tabs), register coaching, forgot password, Super Admin look | Contrast of hints (F7), labels | Tabs, guards, codes by email | Both | Out | screens, landing, B |
| `auth/SuperLoginPage.tsx` | `/super` page | Old comment (F16) | Super only | Both | SA | screens |
| `auth/ParentLoginPage.tsx` | `/parent` page | Contrast (F7), labels | Parent only sign in, create account | Both | Pa | landing, B |
| `auth/ParentSignup.tsx` | Parent creates account | Labels | Roll number + phone check | Both | Pa | backend |
| `auth/CoachingForms.tsx` | Choose coaching | Labels | Rule | Both | Pa | B |
| `auth/AddCoachingModal.tsx` | Add coaching, 3 steps | Labels, tokens | Required fields gate | Both | Out | addCoaching |
| `auth/ForcePasswordChange.tsx` | Own password first | Tokens | Gate | Both | All | password |
| `auth/RulesGate.tsx` | Agree to rules | Tokens | Gate | Both | T S Pa | backend |
| `auth/ChangeEmailForm.tsx` | Change sign-in email | Labels | Password needed | Both | SA P T Pa | backend |
| `auth/MemberSignup.tsx` | Teacher / student sign-up. **No button opens it today** | Not linked again (decision D2) | Code stays | - | - | tsc |
| `auth/StudentsignupForm.tsx` | Student sign-up form (only inside MemberSignup) | Same | Code stays | - | - | tsc |
| `landing/LandingPage.tsx` | Website and sign in | Own marketing layout stays; pink mark | All links and forms | Both | Out | landing, landingTheme |
| `landing/Carousel.tsx` | Website slides | None unless needed | Behaviour | Both | Out | landing |
| `landing/LandingMotion.tsx` | Website movement | Check "unnecessary animation" | Reduced motion | Both | Out | landing |
| `landing/PublicRulesPage.tsx` | Public rules | Tokens | Address `/rules/<id>` | Both | Out | B |
| `pay/PayPage.tsx` | Fee payment page | Contrast (F7) | UPI link, no sign in | Both | Out Pa | pay |

### 8.8 Logic helpers (utils)

No UI phase changes these. PDF and Excel colours stay as they are unless asked.

| File | What it does now | Planned UI change | Must stay the same | Theme | Roles | Test |
| --- | --- | --- | --- | --- | --- | --- |
| `utils/Imageutils.ts` | Shrinks uploaded pictures | None | All | - | All | existing tests / tsc |
| `utils/api.ts` | All server calls and the saved session | None | All | - | All | existing tests / tsc |
| `utils/bellMemory.ts` | Read marks of the bell | None | All | - | All | existing tests / tsc |
| `utils/countries.ts` | Country list | None | All | - | All | existing tests / tsc |
| `utils/focusItem.ts` | Scrolls to an item opened from the bell | None | All | - | All | existing tests / tsc |
| `utils/helpers.ts` | Dates, money, CSV cell, WhatsApp links | None | All | - | All | existing tests / tsc |
| `utils/names.ts` | Name rules | None | All | - | All | existing tests / tsc |
| `utils/parentNotices.ts` | Texts to parents | None | All | - | All | existing tests / tsc |
| `utils/receiptPdf.ts` | Receipt PDF | None | All | - | All | existing tests / tsc |
| `utils/rollNo.ts` | Roll numbers | None | All | - | All | existing tests / tsc |
| `utils/saveFile.ts` | Saves a file | None | All | - | All | existing tests / tsc |
| `utils/simplePdf.ts` | Table PDF (has own colours) | None | All | - | All | existing tests / tsc |
| `utils/smallImage.ts` | Document pictures | None | All | - | All | existing tests / tsc |
| `utils/useFeeNotice.ts` | Fee notice send | None | All | - | All | existing tests / tsc |
| `utils/usePaged.ts` | Paging | None | All | - | All | existing tests / tsc |
| `utils/useTabRoute.ts` | Page addresses | None | All | - | All | existing tests / tsc |
| `utils/xlsx.ts` | Excel file | None | All | - | All | existing tests / tsc |

## 9. Decisions that change the original prompt

| ID | Prompt says | Real project | Followed |
| --- | --- | --- | --- |
| D1 | Super Admin subscription, paid / due | Server only, no screen | No new screen |
| D2 | Teacher and student registration | Forms exist, no button opens them | No new button |
| D3 | CSV export | Screens give PDF and Excel | Unchanged |
| D4 | Principal "Leave Requests" page | Inside Notice Board | Unchanged |
| D5 | Staff list and staff attendance | Staff was removed on request; teachers only | Staff does not come back |
| D6 | Background `#F8FAFC`, borders `#E2E8F0`, muted `#64748B` | These were reported as hard to see | Keep page `#EEF2F7`, borders `#CFD8E5`, darker second text |
| D7 | Do everything without stopping | The user asked for one phase at a time | Stop after every phase |

## 10. Phases

| Phase | Work | Main findings |
| --- | --- | --- |
| 1 | This audit | done |
| 2 | Tokens (light, dark), type, spacing, buttons, inputs, tables, tabs, badges, pop-up frame, empty states | F4-F7, F9 |
| 3 | Sidebar, navbar, content area, drawer look, theme persistence, role menus | F6, F12 |
| 4 | Super Admin | F6 |
| 5 | Principal pages and pop-ups | F1-F3, F8-F12 |
| 6 | Teacher | F6, F7 |
| 7 | Student | F4 |
| 8 | Parent and parent login | F4, F7 |
| 9 | Sign in, registration, public and payment pages | F7, F13, F16 |
| 10 | Both themes at all widths for all roles | - |
| 11 | Full tests, `UI_REDESIGN_CHANGELOG.md`, `UI_REDESIGN_QA_REPORT.md` | F14 |

Test after every phase: both type checks, frontend and backend tests, build, and a browser check of the screens of that phase in light and dark on desktop and phone.
Work stays on branch `design/final` and is merged into `feature/node-backend` only when the user says so.

## 11. Not checked in Phase 1

Delete-confirmation pop-ups; the add-coaching steps, parent sign-up, forgot-password, forced password and rules screens; pop-ups of Teacher and Student; printed pages and the content of PDF / Excel files;
switched-off or inactive coaching cards; a screen reader; real phones and other browsers. "Before" screenshots are not stored: commit `f1675f6` is the "before" and can be built again at any time.

## 12. Progress

### Phase 2: design system (25 November 2026)

Added: `frontend/src/theme.css` (light and dark tokens `--ui-*`, type, radius, shadow, input height, focus line, and the classes `ui-btn`, `ui-input`, `ui-card`, `ui-table`,
`ui-tabs`, `ui-badge`), `ui/Field.tsx`, `ui/EmptyState.tsx`, `test/designSystem.test.tsx`. Changed: `index.css` (old decoration removed, the dark rule for white boxes names its classes),
`ModalShell` (takes and returns the keyboard focus), `PageHeader`, `StatStrip`, `Pickers`. No page was redesigned.

Seen on every app page at once: typing and choosing boxes are 40 px high, table text is one step larger, a blue line shows the focused control, no glow on dark pop-ups.

| Finding | Status |
| --- | --- |
| F4 dark "next test" card | fixed |
| F5 dark message preview name | fixed |
| F6 weak grey text in dark | fixed in the app |
| F7 weak colours in light | fixed in the app; sign-in and payment page hints wait for Phase 9 |
| F9 unlabelled fields | not yet: `Field` is ready, the forms use it in Phases 5-8 |
| F1-F3, F8, F10, F11 | not yet (Phase 5) |

Checked: type check, 113 frontend tests, build, 166 backend tests. Browser, all five experiences: no sideways scroll at the 8 widths; weak contrast in the app is down to one item
(the small time inside the message preview, light and dark); the 19 measured pop-ups have none. Not re-checked: print preview on paper, and the website's own pages (their look was not meant to change).

Change to a plan item: in dark mode buttons keep the blue `#2563EB` (white text on `#3B82F6` is too weak); `#3B82F6` is the dark accent for lines and the focus.
The dark sidebar colour (`#111827`) is a token now and is applied in Phase 3.

### Phase 3: shared shell (25 November 2026)

Changed: `App.tsx` (menu, mobile bar, drawer, content spacing and width), `Navbar.tsx`, `NoticeBell.tsx`, `MailBanner.tsx`. Role menus, page addresses and all click handlers are the same.

- Menu and top bar use the tokens: white in light, `#111827` in dark. Links 13 px; on a phone each link is 40 px high and the menu scrolls.
- The drawer is the same one. New small behaviour: the page behind it is dimmed, and a tap there or Esc closes it (before, the tap went to the page behind).
- The menu button, the account button and the two add buttons have names for screen readers.
- "Server not reachable" now shows in red (it showed in green).
- Bell labels use colour only for meaning (absent red, waiting amber, information blue). The Gmail notice is a smaller bar.
- Content: 16 / 20 / 24 px padding for phone / tablet / desktop; widest content 1440 px (was 1280 px).

Checked: type check, 113 frontend tests, build, 166 backend tests. Browser: the top bar is one row of 65 px with nothing overlapping at 360-1920 px; the menu fits as before
(a short 1366 x 650 screen scrolls it by 11 px); drawer open, tap outside, Esc, menu choice; forbidden addresses go to the dashboard (parent `/leave` shows the note, as before);
the theme stays after refresh, page change, sign out and sign in; all five experiences: no sideways scroll at 8 widths.

Open for Phase 9 (needs the user's choice): a first-time visitor sees the **website** in dark mode (kept from an earlier decision, with a test), while the app starts light.
The prompt asks for light as the first-time default.

### Phase 4: Super Admin (25 November 2026)

Changed: `super/SuperAdminApp.tsx`, `auth/ChangeEmailForm.tsx` (also used by Team / My Account). Added: `test/superAdmin.test.tsx` (9 tests; the first 7 behaviours were run
against the old screen before it was changed). The same server calls are made; no page of a coaching can be reached; no subscription screen was added (decision D1).

- Frame on the new tokens; cards without a box inside a box and without faded text; one blue for Approve, red only for Reject and Delete; labelled fields in both pop-ups.
- Fixed, found during the work:
  1. On a phone the "My account" button was not there, so email and password could not be changed.
  2. A search with no result said "No coaching yet" although coachings existed.
  3. The timer of an older message could hide a newer one early.
  4. "1 teachers".

Checked: type check, 122 frontend tests, build, 166 backend tests. Browser, on the temporary database: reject cancelled, approve, reject with a reason, switch on, delete with a wrong
and then the right password, password change and back, activity, the PDF / Excel menu (files not downloaded), search, empty result; `/fees` shows the Super Admin screen;
no sideways scroll at the 8 widths and no weak contrast on the screen, the two pop-ups and the activity list in light and dark.

Not changed here: the Super Admin sign-in page (`/super`, Phase 9). Server actions without a screen (add or edit a coaching, record a payment, suspend, reset the principal
password, demo requests) are still without one.

### Phase 5: Principal pages and pop-ups (25 November 2026)

Changed: the page files under `views/` and the pop-ups under `modals/`, `ui/ModalShell.tsx`, `ui/TeacherSelect.tsx`. Added: `ui/Dialog.tsx`. (Teacher, student and parent pages use some of the same files, so they received the same changes; their own phases still come.)

| Finding | Status |
| --- | --- |
| F1-F3 cut buttons on a phone (student window, fee window, marks window) | fixed |
| F5 message preview time and name | fixed |
| F8 pop-ups announced as dialog (30), take and return the keyboard focus | fixed |
| F9 fields joined to their names | fixed on the Principal screens and their pop-ups |
| F10 icon buttons without a name | fixed (print buttons, show-password button) |
| F11 Esc on teacher details and delete boxes | fixed. "Add teacher" still does not close on Esc, on purpose (a long form would be lost) |
| F12 violet, purple, teal, pink, orange | replaced in `views/` and `modals/` (the website keeps its own colours until Phase 9) |

Also: one kind of page switch (receipts / overdue / programs, batches / timetable, expenses, messages, reports, rules, fee state), one empty-list message, 135 buttons on the shared button style, one student picture, and three more places that did not fit narrow screens (Exams chart, "Send to Parent", material card).

Checked: type check, 123 frontend tests, build, 166 backend tests. Browser, temporary database: **the same 30 actions were filled in and sent before and after the change, with the same result**
(admission, edit student, dossier tabs, add and delete enquiry, payment, cancel receipt, view receipt, add program, schedule test, publish marks, new batch, add and delete class period,
add and delete notice, material, book, expense, teacher, teacher details, salary and pay, teacher attendance, settings, message tabs, reports, export menus). Principal, teacher, student and parent:
no sideways overflow at the 8 widths and no weak contrast in light or dark; 19 pop-ups measured (dialog, Esc, names, phone fit). PDF / Excel files were not downloaded, printing was not tried,
backup restore and "delete all data" were not run.

### Phase 6: Teacher screens (26 November 2026)

Changed: `views/AttendanceView.tsx`, `views/Teacherhomeview.tsx`, `views/LeavePage.tsx`, `views/ExamsView.tsx`, `modals/PrintableReportCardModal.tsx`. Added: `test/teacherScreens.test.tsx`.
(The exams page and the report card are also used by the principal and the student; the leave page also by the student.) Notice Board, Study Material, Library, Rules and My Account
were looked at and not changed.

| Found on the teacher screens | Status |
| --- | --- |
| Roll call on a phone or tablet: the four marks were off screen, the list had to be scrolled sideways | fixed: below 672 px of room each student is a block with the four buttons under the name |
| Chosen "Late join" could not be read (2.1 : 1); chosen "Excused" would be white on pale grey in dark | fixed (both themes measured for all four marks) |
| The chosen mark was shown by colour only to a screen reader | fixed: `aria-pressed`, each group is named after the student |
| Exam ranks on a phone: the report card button was off screen | fixed the same way; the four test numbers are two by two on a phone |
| Report card on a phone: "Print Report" did not fit; in dark the mentor's remark could not be read | fixed |
| Home: students table 17 px too wide at 360 px; leave form: narrow date boxes on a phone | fixed |
| Buttons, badges, empty lists, indigo icons that did not follow the design system | changed |

Checked: type check, 127 frontend tests, build, 166 backend tests. Browser, temporary database, signed in as a teacher: **27 results recorded before the change and the same after it**
(home shortcuts, mark and save attendance, tell parents about absent / late, confirm a test, tell parents about a test, schedule, publish marks, report card, post and delete an own
notice, confirm homework, add material and homework, tell parents about homework, apply for leave and take it back, library read only, rules, own details, password change and back,
bell; no principal-only button seen). The principal's 30 actions were run again. Teacher: no sideways page overflow at the 8 widths, no weak contrast in light or dark; 7 pop-ups
measured (dialog, Esc, names, contrast, 360 px). Not tried: printing, downloaded PDF / Excel files, a real phone.

For Phase 7: on the student and parent home page one line in a box about the coming test ("Covers: ...") is at 4.1 : 1 in light.

### Phase 7: Student screens (26 November 2026)

Changed: `views/Studentportalview.tsx`, `ui/ProgressCharts.tsx`, `ui/HomeCards.tsx`, `views/MaterialView.tsx` (the student's button), `modals/PrintableMyResultsModal.tsx`.
Added: `test/studentScreens.test.tsx`. (The home page and the results sheet are also the parent's; the home cards are also used by the teacher and the principal.)
Notice Board, Apply for Leave, Library, Rules, My Account and the fee receipt were measured and not changed.

| Found on the student screens | Status |
| --- | --- |
| Two lines on the home page that could hardly be read in light ("Covers: ..." 4.1 : 1, "pending for you" 4.4 : 1) | fixed |
| Home on a phone: the results table had to be scrolled sideways | fixed: each test is a small block |
| "My Results" pop-up on a phone: the right side of the table was cut off | fixed: date and remark stand under the name on a phone; printed as before |
| Home on a computer: each day of the weekly timetable was stretched very tall (to match the long right column) | fixed; Upcoming Tests and Messages moved under the timetable |
| Very small chart names, small "Receipt" and "View all" buttons | larger |
| Badges, empty lists, "Mark as done" button, one accent colour | design system; "Mark as done" says its state to a screen reader |

F4 (the unreadable next-test card in dark) was already fixed in Phase 2 and was measured again.

Checked: type check, 131 frontend tests, build, 166 backend tests. Browser, temporary database, signed in as a student: **the same results before and after the change** (numbers on the home
page, pay link, leave button, "View all", receipt, results sheet, notices, homework done and undone, apply for leave and take it back, library read only, rules, password change and back,
bell). Own data only: the server sent one student record and only the own marks; no other student's name and no staff button was seen on the 7 pages; 8 addresses of other roles led back
to the home page. No sideways scroll (page or inner box) at the 8 widths, no weak contrast in light or dark, receipt and results pop-ups fit 390 and 360 px. The principal's and teacher's
pages were measured again (clean). Not tried: printing, the downloaded receipt PDF, a real payment, a real phone.

### Phase 8: Parent screens and parent sign-in (26 November 2026)

(Before it, asked by the user: the rows of the side menu now share the screen height, 24-44 px, in `App.tsx`.)

Changed: `auth/ParentLoginPage.tsx`, `auth/AuthPage.tsx` (only the "Forgot your password?" box), `views/Teamview.tsx` (two role words). Added: `test/parentScreens.test.tsx`.
The parent home, results sheet and receipt got their changes in Phase 7; Notice Board, Study Material, Rules, My Account and the `/leave` note were measured and not changed.

| Found on the parent screens | Status |
| --- | --- |
| Sign-in page: the button faded from blue into orange (white words weak on the orange end), blurred blobs, very round card, heavy shadow | plain design system page, one blue button, a quiet left side in both themes |
| Sign-in page: email and password boxes had no connected name, "Not a parent?" 2.6 : 1 (F7), the error was not announced | fixed; the forgotten-password boxes have names too |
| Sign-in page scrolled on a low screen (620 px) | fits; the name is not written twice on a wide screen |
| My Account called a parent "Student" (also in the principal's list of password requests) | says "Parent" |

Checked: type check, 134 frontend tests, build, 166 backend tests. In one full run a test of the website's coaching list (`coachingsList`) failed on its 1 second wait; it passed alone and
in the next full run. Browser, temporary database, signed in as a parent: **the same results before and after** (home numbers, pay link, receipt, results sheet, notices and material read
only, rules, own details, password change and back, bell, sign out; sign-in page: wrong email, empty password, wrong password, a student account refused, forgotten-password box, show
password, kept and not-kept sign in). Server, asked directly: a parent receives one child, no leave requests, no certificate address, no library, no teacher notice, and is refused (403)
when trying to mark homework, ask for leave, write a notice or change the fee. No principal, teacher or student button and no other student's name on the 5 pages; no weak contrast and no
sideways scroll at the 8 widths. Not tried: sending a forgotten-password code, printing, a real payment, a real phone.

For Phase 9: the main sign in still has its old look (the parent page now differs from it until then).

### After Phase 8: the Principal dashboard shows every card, without the "Show more details" button (26 November 2026, asked by the user)

The user asked to remove the button; the first change removed the cards behind it too, which was not what was meant, and it was taken back. Now only the button is gone and all cards are
always on the dashboard. In `views/DashboardView.tsx` and `ui/HomeBlocks.tsx` two rows that were squeezed on a tablet were fixed and 9-10 px words are 11 px. Some numbers appear in more
than one card (as they did when the details were opened). Checked: type check, 134 frontend tests, build; the Principal's 30 actions; dashboard contrast in light and dark and 7 widths
from 360 to 1920 px.

### Phase 9: sign in, registration, password, payment and public pages (26 November 2026)

Decided by the user: the website **stays dark** for a first visit; website and sign-in texts must say what the app does.

Changed: `auth/AuthPage.tsx`, `auth/AddCoachingModal.tsx`, `auth/ForcePasswordChange.tsx`, `auth/RulesGate.tsx`, `auth/SuperLoginPage.tsx` (comment), `landing/LandingPage.tsx`,
`landing/PublicRulesPage.tsx`, `pay/PayPage.tsx`, `layout/ConnectionScreen.tsx`, `views/RulesView.tsx` (heading level on the public page), `data/siteInfo.ts`, `index.css` (two
website rules). Added: `test/signinScreens.test.tsx`. The website keeps its own layout. The sign-up forms that no button opens (teacher, student, parent) were not touched (D2).

| Finding | Status |
| --- | --- |
| F7 faint words: sign-in hints and links 2.5-3.1 : 1, payment page hint 2.6, website "Owner" and initials, dark hints in "Add your coaching" 3.8 | fixed |
| F13 "CSV" downloads and Super Admin subscription records; also "switch a coaching on or off" and "six kinds of people" (five are listed) | texts say PDF / Excel and only what the Super Admin screen does |
| F16 old comment about an email code | fixed |
| Boxes without a connected name (sign in, Super Admin, forgot password, forced password, Add your coaching) | named; mistakes are announced and tied to their box |
| Small things to press (show password 20 px, "Sign out" and "Forgot your password?" 16 px, 28 px buttons) | 28 px or more |
| Super Admin sign-in page: dark gradient, blurred blobs, very round card | same plain page as the parent sign in |
| "Cancel" and "Back" in "Add your coaching" looked like the main button | quiet buttons |
| Public rules page had no main heading | has one |

Checked: type check, 138 frontend tests, build, 166 backend tests. Browser, temporary database: **the same 25 results before and after** (website look and its memory, tabs and
questions, sign-in checks, wrong password and wrong tab, kept and not-kept sign in, the signed-in note of an email link, forgot password with a wrong code, "Add your coaching" three
steps sent and an email already in use, forced password change and its errors, rules agreement, Super Admin forgot password, sign in and out, public rules, payment link, QR and copy,
bad link). Creating the first Super Admin was tried on an empty database. 13 screens in light and dark: no weak contrast, no box or button without a name, no sideways scroll at the
8 widths, nothing smaller than 11 px. Not tried: a real email arriving, a correct emailed code, a real UPI app, a real phone.

Older, not changed: on the Super Admin page, "Forgot your password?" opened a second time still shows "Password changed" until the page is loaded again.

### Phase 10: light and dark, all screen widths, printing (26 November 2026)

Checked in the browser, temporary database, all five roles in light and dark at 1920, 1600, 1440, 1366, 1024, 768, 390 and 360 px: every page, tabs, pop-ups and lists; empty states of
a new coaching; the chosen look after reload, on every page, after sign out and sign in; ten print cases. Result after the fixes: nothing off the screen, no cut-off button, no weak
contrast, no unnamed button; the only sideways scroll left is a wide table inside its own box (widest on a phone: Team, the message log, overdue fees, reports).

| Found | Fixed in |
| --- | --- |
| Phone: the bell's box was 34 px off the left side; the "Download" menu was off the screen for a button at the left | `layout/NoticeBell.tsx`, `ui/ExportMenu.tsx` |
| Small phone: the calendar ran past the bottom of the screen; day names 10 px | `ui/Pickers.tsx` |
| Phone: tabs of the student file hidden at the side; photo buttons of two forms too wide | `modals/StudentDetailModal.tsx`, `AdmissionModal.tsx`, `EditstudentModal.tsx` |
| Phone: percentage and remark cut off while entering marks; report card signature lines and the message log's controls too wide | `modals/ExamMarksModal.tsx`, `PrintableReportCardModal.tsx`, `views/NotificationsView.tsx` |
| Three close buttons without a name | `views/AdmissionsView.tsx`, `BatchesTimetableView.tsx`, `Teamview.tsx` |
| Print, same code before the redesign: the student file printed with the page behind it and the dim layer | `index.css`, `modals/StudentDetailModal.tsx` |
| Print, same code before the redesign: the ID card came out as a narrow strip with only the coaching's name | `ui/ModalShell.tsx`, `modals/StudentDetailModal.tsx`, `PrintableIdCardModal.tsx` |
| Print, same code before the redesign: admit cards and "My results" started far down, after empty paper | `ui/ModalShell.tsx` |

Printing was checked by showing the print styles on screen (position, size, colours, nothing else visible), not on a real printer or a saved PDF. The pages behind a printed sheet are
hidden but keep their height, so a printer may add empty pages **after** the sheet (older, not changed).

Actions done again after the fixes: Principal (30, no error), Teacher (28), Student (30) and Parent (41) with the same results as before, and the 25 public and sign-in results.
Checks: type check, 142 frontend tests (new: `test/printAndPhone.test.tsx`), build, 166 backend tests. Not tried: a real phone, tablet or printer.

### Phase 11: final regression and reports (27 and 30 November 2026)

No screen code changed. Added `UI_REDESIGN_CHANGELOG.md`, `UI_REDESIGN_QA_REPORT.md` and `ui-redesign-screenshots/` (before and after, light and dark). All checks passed;
open issues and what was not tested are listed in the QA report.

### After Phase 11: student and parent home without an empty side (30 November 2026, asked by the user)

The Phase 7 layout left the right column mostly empty when a student had little data. `views/Studentportalview.tsx`: one grid of two columns, results across both, long
lists scroll inside their card; one test added in `test/studentScreens.test.tsx`.

### After Phase 11: "Getting started" readable in dark (30 November 2026, asked by the user)

Older fault: the pale colour fade of the box did not turn dark. `ui/HomeCards.tsx`: flat blue ground, steps on the card colour. One test added in `test/designSystem.test.tsx`.

### Found during Phase 7, older than this redesign, not changed (needs the user's decision)

A test or homework that the principal wrote for a teacher and that the teacher **has not confirmed yet** is already shown to the student (home page, Study Material); the server sends it.
The confirmation only holds back the messages and emails. It is not clear whether students should see it before the teacher confirms.

### Found during Phase 5, older than this redesign, not changed (needs the user's decision)

**F17. A coaching without message templates cannot send parent messages.** A newly registered coaching has no templates and no screen to add one. Then, on Parent Broadcasts,
"Send to Parent" and "Launch WhatsApp to Parent" do nothing and say nothing; on Fees, "Queue reminders for all" answers "No account to remind." although accounts are overdue;
automatic fee reminders need a fee template too. Seen on the temporary database (both before and after Phase 5). The user's own coaching was not looked at.
