# AcademiaOS: sir ko kya aur kaise samjhana hai

AcademiaOS ek website hai jisme **bahut saare coaching apna poora kaam** (admission, fees, attendance, tests, homework, notices) ek jagah chalate hain. Har coaching ka data **alag** rehta hai, ek coaching dusre ka data nahi dekh sakti.

## 1. Kaun kaun use karta hai (5 role)

| Role | Kaun hai | Kya kar sakta hai | Kya NAHI kar sakta |
|---|---|---|---|
| **Super Admin** | Platform ka malik (aap / sir) | Nayi coaching ko approve ya reject karna, suspend ya activate karna, subscription payment likhna, leads aur activity dekhna | Kisi coaching ke andar ka data (students, fees) nahi dekh sakta |
| **Principal (Coaching Admin)** | Ek coaching ka malik | Apne coaching ka sab kuch: students, teachers, fees, attendance, tests, notices, expenses, salary, reports, backup, mail setup | Dusre coaching ka data nahi dekh sakta |
| **Teacher** | Coaching ka teacher | Apne batches ki attendance, tests aur marks, homework, notices, leave ki arzi | Fees, expenses, salary, naye students add karna, dusre batch ka data |
| **Student** | Coaching ka student | Apna data dekhna (attendance, fees, marks, homework), homework "done" karna, leave maangna | Kuch badalna, dusre students ka data |
| **Parent** | Student ke mata-pita | Bachche ka data **sirf dekhna**: attendance, fees, tests, homework (done hai ya nahi), notices | Kuch bhi badalna ya leave maangna |

**Login ke address:** Principal, teacher aur student website ke login box se; Parent `/parent` page se; **Super Admin apne alag page `/super` se** (sirf email aur password, koi doosra verification nahi).

Ye rules server par lagte hain. Koi website ko chhed kar bhi inhe tod nahi sakta.

## 2. Poora safar (demo ka order)

1. **Coaching register karti hai:** home page par "Add coaching" se naam, city, principal ki details, password. Principal ko abhi login nahi milta (approval pending). Principal ko aur Super Admin ko email jaati hai.
2. **Super Admin approve karta hai:** "Requests waiting for your approval" me Approve dabata hai. Principal ko email jaati hai, aur ab login chalta hai.
3. **Principal setup karta hai:** program (course), batches, teachers (login ban jaata hai, teacher ko pehle login par apna password chunna padta hai), students (admission), fees ki payment.
4. **Student aur parent apna login banate hain:** roll number aur admission ke waqt diye gaye mobile se check hota hai. Galat mobile par login nahi banta.
5. **Roz ka kaam:** teacher attendance lagata hai (absent bachche ke parent ko email), homework deta hai (students, parents, teachers ko email), test schedule karta hai aur marks bharta hai. Principal notice bhejta hai.
6. **Parent ka view:** bachche ka homework (aur "Your child has done this homework"), test, fees, attendance aur notices.

## 3. Har module kya karta hai aur kyun bana

| Module (menu) | Kaam | Kyun zaruri hai |
|---|---|---|
| Dashboard | Ek nazar me: total students, aaj ki attendance, collected fees, aane wale tests | Principal ko roz ka haal turant dikhta hai |
| Admissions & Students | Naya admission, student ki poori detail, search, filter, download | Sab students ka record ek jagah |
| Enquiries | Admission ke liye poochne wale logo (leads) ka record aur follow-up | Koi enquiry bhoolti nahi, ek click me admission ban jaata hai |
| Attendance | Teacher apne subject ki attendance lagata hai, principal history dekhta hai | Absent bachche ki turant jaankari parent tak |
| Fees & Invoicing | Fees ki payment, receipt, baaki raqam, receipt PDF email | Hisaab saaf, receipt parent ko email se |
| Exams & Results | Test banana, marks bharna, result, leaderboard, parent ko email | Bachche ki progress ka record |
| Batches & Timetable | Batch (seats, kitne students aur teachers), hafte ka time-table | Kaun si class kab aur kitne bachche, seat kitni bachi hai |
| Parent Broadcasts | Parents ko ek saath message ya email | Sabko ek click me jaankari |
| Notice Board | Principal ya teacher ka notice (sab ko, sirf teachers ko ya ek batch ko), email bhi jaata hai | Holiday, meeting jaisi baatein sab tak |
| Study Material & Homework | Notes, link, homework; student "done" karta hai | Parent ko pata chalta hai ki kya kaam mila |
| Apply for Leave | Student ya teacher chhutti maangta hai, principal approve karta hai | Chhutti ka record aur parent ki confirmation |
| Library | Kitaabein aur link | Study ki cheezein ek jagah |
| Rules & Regulations | Coaching ke niyam, student ya parent accept karte hain | Niyam likhit me, accept hone ka record |
| Reports | Fees, attendance, marks ke reports | Principal ke faisle ke liye |
| Expenses & Profit | Kharcha, salary, staff attendance; profit = fees minus kharcha | Coaching ki kamai ka hisaab (sirf principal) |
| Team & Access | Teachers aur students ke accounts, approve, password reset | Kaun kaun login kar sakta hai |
| Institute Profile (Settings) | Coaching ka naam, logo, backup, mail setup, "Delete all data" | Coaching ki settings |

## 4. Technical baat (agar sir poochen)

- **Frontend:** React + TypeScript (phone par bhi chalta hai, light aur dark mode).
- **Backend:** Node.js + Express + TypeScript, **database MongoDB Atlas**. Koi dummy ya sample data nahi, sab database se aata hai.
- **Har module ki apni API hai:** jaise `GET /api/students`, `POST /api/students`, `PUT /api/students/<id>`, `DELETE /api/students/<id>`. Isi tarah `/api/batches`, `/api/fees`, `/api/exams`, `/api/attendance`, `/api/notices`, `/api/materials`, `/api/library`, `/api/expenses` waghera. Rules wahi hain jo role ke hisaab se lagte hain.
- **Security:** har request par login aur role check hota hai. Bina login ke 401, galat role par 403. Har coaching ka data alag. Password server par safe tarah se rakha jaata hai.
- **Email:** har coaching apna Gmail jod sakti hai taaki mail us coaching ke naam se jaaye.
- **Testing:** automatic tests: backend 164, frontend 92, sab pass.
