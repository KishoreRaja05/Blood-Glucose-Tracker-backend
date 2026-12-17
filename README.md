# Sweety – Blood Glucose Tracker

Sweety is a full-stack web application where a diabetes patient can record up to 4 blood glucose readings per day and view Daily, Month-to-date, and Monthly summary reports.

## Tech Stack

- **Backend:** Node.js, Express (`Blood-Glucose-Tracker-backend` on port `8003`)
- **Database:** PostgreSQL (`sweety` database)
- **Frontend:** React + Vite + Recharts (`Blood-Glucose-Tracker-frontend` on port `3003`)
- **Auth & Security:** JWT Bearer authentication + `bcrypt` password hashing
- **Testing:** Jest + Supertest (backend) and Vitest + React Testing Library (frontend)

## Features Implemented

### Core Features
1. **Authentication**
   - Register with name, email, and password (`bcrypt` hashed, never stored or returned in plain text).
   - Log in with email and password (`POST /api/auth/login`), verify session via `GET /api/auth/me`.
   - All readings and reports are strictly scoped to the authenticated user.

2. **Blood Glucose Readings (CRUD + Validation)**
   - Each reading has a `date` (`YYYY-MM-DD`), a `slot`, and a whole-number `value` in `mg/dl`.
   - Allowed slots: `Morning (fasting)`, `After breakfast`, `After lunch`, `After dinner`.
   - Validation rules and UI/API error messages:
     - **Value is required:** `"Please enter a glucose value."`
     - **Whole number between 40 and 600:** `"Value must be between 40 and 600 mg/dl."`
     - **One reading per slot per day:** `"You already have an <Slot> reading for this date."`
     - **Maximum 4 readings per day:** `"You can add only 4 readings per day."`
     - **Date cannot be in the future:** `"Date cannot be in the future."`

3. **Reports (`GET /api/reports?date=YYYY-MM-DD`)**
   - Displays **Highest**, **Lowest**, **Average** (rounded to 1 decimal place), and **Readings count**, with friendly empty states when no data exists.
   - Ranges (example for selected date `15 Oct 2026`):
     - **Daily:** Selected date (`15 Oct 2026`), plus the list of readings ordered by slot.
     - **Month-to-date:** 1st of the selected month to the selected date (`1 Oct – 15 Oct 2026`).
     - **Monthly:** The entire previous calendar month (`1 Sep – 30 Sep 2026`).

### Bonus Features Included
- **Pagination:** `GET /api/readings?page=1&limit=20` returns `{ readings, pagination: { page, limit, total, totalPages } }`.
- **Monthly Trend Chart:** Interactive Recharts line chart showing daily average glucose across the selected month-to-date range.
- **Docker Compose:** `docker-compose.yml` + `Dockerfile`s to start PostgreSQL, backend (`8003`), and frontend (`3003`).
- **Frontend Unit Tests:** Vitest + React Testing Library test suite for `ReadingForm` validation and submission.

## Project Structure

```text
e:\blood\
├── Blood-Glucose-Tracker-backend/   # Node.js + Express API, PostgreSQL schema/seed, Jest tests
├── Blood-Glucose-Tracker-frontend/  # React + Vite frontend, Recharts, Vitest + RTL tests
├── docker-compose.yml               # PostgreSQL + backend + frontend containers
├── .env.example                     # Reference environment variables (no real secrets)
├── agent.md                         # Phased build plan and architecture notes
└── README.md
```

## Setup & Running Locally

### 1. Prerequisites
- Node.js (v18+ / v20+)
- PostgreSQL (v15+ local install, or Docker)

### 2. Environment Variables
Copy `.env.example` in each folder if customizing defaults (no real secrets committed):
- **Backend (`Blood-Glucose-Tracker-backend/.env.example`):**
  - `PORT=8003`
  - `DATABASE_URL=postgres://postgres:postgres@localhost:5432/sweety`
  - `JWT_SECRET=replace_with_a_long_random_secret`
  - `JWT_EXPIRES_IN=7d`
  - `CLIENT_URL=http://localhost:3003`
- **Frontend (`Blood-Glucose-Tracker-frontend/.env.example`):**
  - `VITE_API_URL=http://localhost:8003/api`

### 3. Install, Migrate & Seed Database
```bash
# Install backend dependencies, create/migrate DB schema, and seed demo data
cd Blood-Glucose-Tracker-backend
npm install
npm run db:migrate
npm run db:seed

# Install frontend dependencies
cd ../Blood-Glucose-Tracker-frontend
npm install
```

**Demo Account Credentials (created by `npm run db:seed`):**
- **Email:** `demo@sweety.app`
- **Password:** `Password123!`
- Seed script populates **39 sample readings** across the current and previous months. (A **"Fill Demo"** button is also available on the Login screen.)

### 4. Run Servers
```bash
# Terminal 1 – Backend API (http://localhost:8003)
cd Blood-Glucose-Tracker-backend
npm run dev

# Terminal 2 – React Frontend (http://localhost:3003)
cd Blood-Glucose-Tracker-frontend
npm run dev
```

### 5. Run with Docker (Alternative)
```bash
docker compose up --build
```
This starts PostgreSQL (`5432`), runs migrations + seed and starts the API (`8003`), and starts the React frontend (`3003`).

### 6. Run Tests & Production Build
```bash
# Backend Jest + Supertest suite (6 suites, 31 tests)
cd Blood-Glucose-Tracker-backend
npm test

# Frontend Vitest + React Testing Library suite (1 file, 6 tests)
cd ../Blood-Glucose-Tracker-frontend
npm test

# Frontend production bundle
npm run build
```

## Notes

- **Assumptions:**
  - Readings are stored as PostgreSQL `DATE` (`YYYY-MM-DD`) and formatted with `TO_CHAR(reading_date, 'YYYY-MM-DD')` in SQL queries so timezone offsets do not shift calendar dates.
  - Validation runs on both the frontend (for instant feedback) and the backend + PostgreSQL `CHECK` / `UNIQUE (user_id, reading_date, slot)` constraints (as the source of truth).
  - "Today" and future-date checks use the user's local calendar date (`YYYY-MM-DD`).
  - Monthly averages are rounded to 1 decimal place (`ROUND(AVG(value)::numeric, 1)`).
- **What I'd Improve With More Time:**
  - Add Redis caching for report aggregates (invalidated on reading create/update/delete).
  - Add a BullMQ daily reminder background job for users with fewer than 4 readings.
  - Add a Doctor role with read-only patient report dashboards and E2E Playwright browser tests in CI.
