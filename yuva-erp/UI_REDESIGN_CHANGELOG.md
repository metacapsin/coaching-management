# AcademiaOS UI redesign: change log

Branch `design/final`. Compared: `f1675f6` (just before the 11 phases) with `2a9a97a` (end of Phase 10). Phase 11 changed no screen code; it added this file,
`UI_REDESIGN_QA_REPORT.md` and the screenshots. Two changes came after it, asked by the user on 30 November: the layout of the student and parent home, and the
"Getting started" box in dark mode. Work done 25-30 November 2026.

**Read this first.** `f1675f6` already had the clean look that was merged earlier on 25 November. The 11 phases therefore did not restyle the app from zero: they put one
design system under it, finished the screens that still had their old look (shell, Super Admin, sign-in pages), fixed phone, dark-mode and print problems, and made
pop-ups and forms usable with a keyboard and a screen reader. On a large computer screen several pages look almost the same as before.

**Not changed:** the server (`backend/` has no difference), the database, API calls, roles, calculations, the app's data layer (`src/Context`), types, `package.json`
and build settings, and every test that existed before.

## 1. What changed, phase by phase

| Phase | Commit | Work |
| --- | --- | --- |
| 1 Audit | `b755437` | `UI_REDESIGN_AUDIT.md`: screens, roles, server contracts, theme, measured problems, plan |
| 2 Design system | `28a57d8` | Light and dark colour tokens, type, buttons, inputs, tables, tabs, badges, pop-up frame, empty lists |
| 3 Shared frame | `0202af1` | Menu, top bar, phone drawer, notification bell, Gmail notice, content width and spacing |
| 4 Super Admin | `b8a5cbb` | The Super Admin screen and its pop-ups |
| 5 Principal | `89d7fe4` | All Principal pages and pop-ups; buttons cut off on a phone; pop-ups announced; fields named |
| 6 Teacher | `f80db67` | Roll call and exam ranks on a phone; report card; leave form |
| 7 Student | `571ecca` | Results on a phone; two unreadable lines; tall timetable on a computer |
| (asked by the user) | `bcf5471`, `79af438`, `1ecc9fa` | Menu rows use the screen height; the dashboard's "Show more details" button removed, all cards always shown |
| 8 Parent | `72175e9` | Parent sign-in page and role words |
| 9 Sign in, website, payment | `a381ce1` | Faint words, unnamed boxes, small targets, website texts that did not match the app |
| 10 Themes, widths, print | `2a9a97a` | Phone overflow in both themes; three older print faults |

## 2. Changes a person can notice (more than looks)

- Phone menu: the page behind the open menu is dimmed; a tap there or Esc closes it.
- Dashboard: no "Show more details" button; every card is always there.
- "Server not reachable" is red (it was green).
- Super Admin: "My account" is available on a phone; a search without a result says so; an older message no longer hides a newer one early; "1 teacher".
- Esc closes the teacher details and the delete questions. "Add teacher" still does not close with Esc, so that a long form is not lost.
- Attendance on a phone or tablet: each student is a block with the four buttons under the name.
- A parent is called "Parent" (My Account and the principal's password requests), not "Student".
- Website and sign-in texts say "PDF / Excel" and only what the app does. The website still opens dark for a first visit (the user's decision).
- Printing: the student file, the ID card, admit cards and "My results" start at the top of a white page.
- Student and parent home (after Phase 11): the cards stand two by two, the results across both, so neither side stays empty; long lists of receipts,
  attendance and tests scroll inside their card.
- Principal of a new coaching (after Phase 11): the "Getting started" box can be read in dark mode.

## 3. Components

**New:** `ui/Dialog.tsx` (a pop-up that is announced and takes and returns the keyboard focus, used in 27 files), `ui/EmptyState.tsx` (one empty-list message, 15
files), `ui/Field.tsx` (a label joined to its box, 1 file so far; other forms join the label directly), `theme.css` (design tokens and shared classes).

**Existing and reused** (number of files that use them): `Pickers` 32, `PageHeader` 20, `NameInput` 18, `ModalShell` 13, `StatStrip` 9, `ExportMenu` 9,
`PasswordInput` 9, `ThemeToggle` 7, `StudentAvatar` 6, `HomeBlocks` 6, `Pager` 5, `HomeCards` 3, `TeacherSelect` 2, `ProgressCharts` 1.

## 4. Modules redesigned

| Experience | Modules |
| --- | --- |
| Super Admin | Coachings screen, approve / reject, delete, my account, activity, sign-in page |
| Principal | Dashboard, Students, Enquiries, Attendance History, Fees, Exams, Batches and Timetable, Parent Broadcasts, Notice Board, Study Material, Library, Rules, Reports, Expenses and Profit, Team and Access, Institute Profile, all their pop-ups |
| Teacher | Home, Daily Attendance, Exams and report card, Apply for Leave. Notice Board, Study Material, Library, Rules and My Account got the shared changes |
| Student | Home portal, results sheet, Study Material. Other pages got the shared changes |
| Parent | Parent sign-in. Home, results and receipt share the student changes |
| Public | Sign in, add your coaching, forced new password, rules agreement, public rules, payment page, connection screen, website texts |

## 5. Every changed file (`frontend/src/`, lines added and removed)

### Shared frame and design system

| File | + / - | Change |
| --- | --- | --- |
| `theme.css` | 262 / 0 | New. Light and dark tokens `--ui-*` and the shared classes (buttons, inputs, cards, tables, tabs, badges) |
| `index.css` | 24 / 84 | Old decoration removed; dark rule names its boxes; two website rules; print rule for the student file |
| `App.tsx` | 52 / 34 | Menu, phone bar and drawer on the tokens; dim page and Esc; named buttons; menu rows use the height; dashboard button removed |
| `components/layout/Navbar.tsx` | 19 / 16 | Top bar on the tokens; named buttons |
| `components/layout/NoticeBell.tsx` | 27 / 18 | Colour only for meaning; the box fits a phone |
| `components/layout/MailBanner.tsx` | 11 / 11 | Smaller Gmail notice, one accent colour |
| `components/layout/ConnectionScreen.tsx` | 2 / 2 | Shared button and tokens |
| `components/ui/Dialog.tsx` | 30 / 0 | New |
| `components/ui/EmptyState.tsx` | 12 / 0 | New |
| `components/ui/Field.tsx` | 31 / 0 | New |
| `components/ui/ModalShell.tsx` | 11 / 19 | Announced pop-up with focus handling; printed sheet starts at the top of the page |
| `components/ui/PageHeader.tsx` | 2 / 2 | Shared title and subtitle style |
| `components/ui/StatStrip.tsx` | 6 / 6 | Tokens |
| `components/ui/Pickers.tsx` | 6 / 4 | One accent colour; calendar and lists stay on a small screen; day names 11 px |
| `components/ui/ExportMenu.tsx` | 9 / 2 | The Download menu stays on the screen |
| `components/ui/TeacherSelect.tsx` | 4 / 3 | Label joined to the list |
| `components/ui/HomeBlocks.tsx` | 1 / 1 | 9-10 px words are 11 px |
| `components/ui/HomeCards.tsx` | 13 / 13 | Larger small buttons, one accent colour; "Getting started" can be read in dark |
| `components/ui/ProgressCharts.tsx` | 4 / 4 | Larger chart names |

### Sign in, website, payment, Super Admin

| File | + / - | Change |
| --- | --- | --- |
| `components/auth/AuthPage.tsx` | 64 / 66 | Readable hints, named boxes, announced mistakes, one accent colour |
| `components/auth/ParentLoginPage.tsx` | 42 / 55 | Plain design-system page, one blue button, named boxes, announced error, no scroll on a low screen |
| `components/auth/SuperLoginPage.tsx` | 1 / 1 | An outdated code comment |
| `components/auth/ForcePasswordChange.tsx` | 23 / 13 | Named boxes, announced mistakes, shared controls |
| `components/auth/AddCoachingModal.tsx` | 11 / 7 | Named boxes, announced mistakes, quiet "Cancel" and "Back" |
| `components/auth/RulesGate.tsx` | 8 / 8 | Shared card and button |
| `components/auth/ChangeEmailForm.tsx` | 10 / 6 | Named boxes, shared controls |
| `components/landing/LandingPage.tsx` | 13 / 12 | Texts match the app; no tiny letters |
| `components/landing/PublicRulesPage.tsx` | 4 / 4 | Shared card and button, main heading |
| `components/pay/PayPage.tsx` | 7 / 7 | Readable hint, shared card and buttons |
| `components/super/SuperAdminApp.tsx` | 274 / 238 | New frame and cards, one blue for Approve and red only for Reject and Delete, named fields, phone account button, search and message fixes |
| `data/siteInfo.ts` | 1 / 1 | "CSV download" is "PDF or Excel download" |

### Pages (`components/views/`)

| File | + / - | Change |
| --- | --- | --- |
| `DashboardView.tsx` | 12 / 57 | "Show more details" removed (cards stay), two tablet rows fixed |
| `AdmissionsView.tsx` | 18 / 33 | Shared tabs, buttons and empty list; delete question announced; close button named |
| `EnquiriesView.tsx` | 14 / 14 | Shared buttons and empty list; pop-up announced |
| `AttendanceHistoryView.tsx` | 11 / 11 | Filters and search named |
| `AttendanceView.tsx` | 82 / 121 | Phone and tablet layout; the chosen mark is readable and announced |
| `FeesView.tsx` | 27 / 37 | Shared tabs, buttons, empty lists |
| `ExamsView.tsx` | 35 / 34 | Ranks and numbers fit a phone; shared buttons |
| `BatchesTimetableView.tsx` | 20 / 23 | Shared tabs and buttons; delete questions announced; close button named |
| `NotificationsView.tsx` | 28 / 30 | Shared tabs; named fields; message log controls wrap on a phone |
| `NoticesView.tsx` | 11 / 11 | Shared buttons and empty list |
| `MaterialView.tsx` | 17 / 20 | Shared buttons; "Mark as done" announces its state |
| `LibraryView.tsx` | 23 / 25 | Named fields, shared buttons and empty list |
| `LeavePage.tsx` | 13 / 12 | Wider date boxes on a phone, one accent colour |
| `LeaveSection.tsx` | 2 / 2 | Note box named |
| `ReportsView.tsx` | 5 / 6 | Shared tabs |
| `ExpensesView.tsx` | 17 / 20 | Shared tabs, buttons, empty list |
| `SalariesPanel.tsx` | 17 / 19 | Named fields, shared buttons |
| `StaffAttendancePanel.tsx` | 5 / 6 | Named field, shared card and empty list |
| `Teamview.tsx` | 90 / 84 | Named fields, announced pop-ups, shared buttons, "Parent" role word, close button named |
| `SettingsView.tsx` | 17 / 10 | Named fields, shared buttons, question announced |
| `MailSettings.tsx` | 5 / 5 | Named fields, shared button |
| `RulesView.tsx` | 5 / 3 | Shared tabs, heading level on the public page |
| `Studentportalview.tsx` | 270 / 278 | Results fit a phone, readable lines, cards two by two with no empty side |
| `Teacherhomeview.tsx` | 19 / 22 | Students table fits 360 px, shared badges and empty lists |

### Pop-ups (`components/modals/`)

| File | + / - | Change |
| --- | --- | --- |
| `AdmissionModal.tsx` | 67 / 65 | Announced, fields named, phone fit, photo buttons wrap |
| `EditstudentModal.tsx` | 42 / 41 | Announced, fields named, phone fit |
| `StudentDetailModal.tsx` | 18 / 14 | Announced, tabs visible on a phone, prints alone on white |
| `ExamMarksModal.tsx` | 23 / 17 | Each student is a block on a phone |
| `RecordPaymentModal.tsx` | 20 / 17 | Announced, fields named, phone fit |
| `CancelReceiptModal.tsx` | 4 / 4 | Field named, shared buttons |
| `CourseModal.tsx` | 14 / 14 | Fields named, shared buttons |
| `CreateBatchModal.tsx`, `EditbatchModal.tsx` | 23 / 22, 27 / 26 | Announced, fields named |
| `CreateExamModal.tsx`, `EditExamModal.tsx` | 21 / 20, 18 / 18 | Fields named, shared buttons |
| `CreateTimetableModal.tsx`, `EdittimetableModal.tsx` | 19 / 18, 19 / 18 | Announced, fields named |
| `EnquiryModal.tsx`, `ExpenseModal.tsx`, `MaterialModal.tsx`, `NoticeModal.tsx` | 10-18 each side | Fields named, shared buttons |
| `AttendanceAbsentAlertModal.tsx` | 6 / 5 | Announced, shared buttons |
| `TeacherDetailsModal.tsx` | 4 / 3 | Announced, Esc closes |
| `StudentLoginCard.tsx` | 7 / 6 | Fields named |
| `AdmissionDocuments.tsx` | 1 / 1 | Document name box named |
| `PrintableFeeReceiptModal.tsx` | 5 / 4 | Announced, shared buttons |
| `PrintableReportCardModal.tsx` | 16 / 15 | Fits a phone, readable remark in dark |
| `PrintableMyResultsModal.tsx` | 28 / 21 | Fits a phone; prints with all columns |
| `PrintableIdCardModal.tsx` | 2 / 2 | Prints at card size |
| `PrintableAdmitCardModal.tsx` | 2 / 2 | Shared button |

### Tests (new files, `frontend/src/test/`)

`designSystem`, `superAdmin`, `teacherScreens`, `studentScreens`, `parentScreens`, `signinScreens`, `printAndPhone` (`.test.tsx`): 670 lines, no older test edited.
