# ProctoAI — Online Exam & Integrity Monitoring Platform

## Run Locally (Zero-Config Setup)

Anyone cloning this repository can run it immediately with no manual `.env` or external PostgreSQL installation required:

```bash
npm install
npm run dev
```

Open `http://localhost:3000`:

- An embedded local PostgreSQL database (`.local-db/`) is initialized automatically on first run with all tables and default settings ready.
- Visit `/admin/login` to create your first Administrator account, then add courses, exams, teachers, or students (students can also register at `/register`).

## Production / Hosted Cloud SQL

When `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, and `SQL_DB_NAME` are provided in the runtime environment (such as Google Cloud SQL in AI Studio), the app automatically uses the hosted PostgreSQL cluster.
