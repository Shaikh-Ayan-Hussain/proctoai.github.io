// Consistent fictional university dataset from ProctoAI Master UI/UX Spec (Part 13)
// Used for the Landing Page live dashboard preview and the read-only /demo interactive tour.

export const DEMO_USERS = {
  student: { name: "Alex Johnson", code: "STU-1024", email: "alex.johnson@apex.edu", department: "Computer Science", semester: "Semester 6" },
  teacher: { name: "Dr. Sarah Williams", code: "TCH-204", email: "sarah.williams@apex.edu", department: "School of Computing" },
  admin: { name: "Dr. Eleanor Vance", code: "ADM-001", email: "eleanor.vance@apex.edu", department: "School Administration" },
};

export const DEMO_EXAMS = [
  { id: "cs-401", title: "Database Management Systems", code: "CS-401", subject: "Computer Science", teacher: "Dr. Sarah Williams", date: "Nov 28, 2026", time: "10:00 AM", duration: 90, totalMarks: 100, questions: 45, status: "Available", enrolled: 248 },
  { id: "se-302", title: "Software Engineering", code: "SE-302", subject: "Software Engineering", teacher: "Dr. Sarah Williams", date: "Dec 01, 2026", time: "02:00 PM", duration: 120, totalMarks: 100, questions: 50, status: "Upcoming", enrolled: 184 },
  { id: "cs-405", title: "Computer Networks", code: "CS-405", subject: "Systems", teacher: "Prof. David Ross", date: "Dec 04, 2026", time: "11:30 AM", duration: 60, totalMarks: 60, questions: 30, status: "Upcoming", enrolled: 142 },
  { id: "cs-408", title: "Artificial Intelligence", code: "CS-408", subject: "AI & ML", teacher: "Dr. Sarah Williams", date: "Nov 18, 2026", time: "09:00 AM", duration: 90, totalMarks: 100, questions: 40, status: "Completed", enrolled: 210 },
  { id: "cs-301", title: "Data Structures and Algorithms", code: "CS-301", subject: "Computer Science", teacher: "Prof. K. Patel", date: "Nov 10, 2026", time: "01:00 PM", duration: 90, totalMarks: 100, questions: 40, status: "Completed", enrolled: 196 },
];

export const DEMO_PERFORMANCE = [
  { subject: "AI", student: 92, cohort: 78 },
  { subject: "DSA", student: 86, cohort: 74 },
  { subject: "DBMS", student: 88, cohort: 79 },
  { subject: "SE", student: 81, cohort: 75 },
  { subject: "Networks", student: 78, cohort: 72 },
];

export const DEMO_CONCURRENCY = [
  { time: "08:00", candidates: 64, alerts: 1 },
  { time: "09:30", candidates: 148, alerts: 2 },
  { time: "11:00", candidates: 248, alerts: 6 },
  { time: "12:30", candidates: 210, alerts: 4 },
  { time: "14:00", candidates: 176, alerts: 3 },
  { time: "15:30", candidates: 112, alerts: 1 },
];

export const DEMO_LIVE_SESSIONS = [
  { id: "sess-1", name: "Marcus Chen", code: "STU-1042", exam: "Database Management Systems", camera: "Active", internet: "Connected", activity: "Active", risk: 74, alert: "Multiple Faces Detected", severity: "high" as const },
  { id: "sess-2", name: "Elena Rostova", code: "STU-1090", exam: "Database Management Systems", camera: "Active", internet: "Unstable", activity: "Active", risk: 42, alert: "Tab Switch Detected (3x)", severity: "medium" as const },
  { id: "sess-3", name: "Alex Johnson", code: "STU-1024", exam: "Database Management Systems", camera: "Active", internet: "Connected", activity: "Active", risk: 6, alert: "Normal", severity: "low" as const },
  { id: "sess-4", name: "Priya Kapoor", code: "STU-1055", exam: "Software Engineering", camera: "Active", internet: "Connected", activity: "Active", risk: 12, alert: "Normal", severity: "low" as const },
  { id: "sess-5", name: "Liam Vance", code: "STU-1088", exam: "Computer Networks", camera: "Permission Required", internet: "Connected", activity: "Idle", risk: 38, alert: "Fullscreen Exit", severity: "medium" as const },
];

export const DEMO_SAMPLE_QUESTIONS = [
  {
    id: "q1",
    topic: "Relational Algebra & SQL Constraints",
    marks: 2,
    text: "Which SQL constraint ensures that all values in a column are distinct, and how does it differ from a PRIMARY KEY in handling NULL values?",
    options: [
      "CHECK ensures uniqueness and rejects all NULL occurrences unconditionally.",
      "UNIQUE guarantees distinctness; unlike PRIMARY KEY (which enforces NOT NULL), UNIQUE permits NULL entries.",
      "FOREIGN KEY guarantees distinctness and cascades NULL resets during tuple inserts.",
      "DEFAULT validates non-repetition while PRIMARY KEY allows one NULL per partition.",
    ],
  },
  {
    id: "q2",
    topic: "Transaction Isolation & ACID",
    marks: 2,
    text: "Which transaction isolation level in ANSI SQL prevents both dirty reads and non-repeatable reads, while still permitting phantom reads in some engines?",
    options: ["READ UNCOMMITTED", "READ COMMITTED", "REPEATABLE READ", "SERIALIZABLE"],
  },
  {
    id: "q3",
    topic: "Indexing & B+ Trees",
    marks: 2,
    text: "Why are B+ Trees preferred over standard B-Trees for range queries in relational database storage engines?",
    options: [
      "B+ Trees store data pointers in every internal node for constant-time jumps.",
      "B+ Trees store all record pointers in leaf nodes linked sequentially for fast range scans.",
      "B+ Trees eliminate the need for node splitting during bulk inserts.",
      "B+ Trees use hash buckets at the root level to avoid tree traversal.",
    ],
  },
  {
    id: "q4",
    topic: "Normalization",
    marks: 2,
    text: "A relation in Second Normal Form (2NF) is also in Third Normal Form (3NF) if and only if it contains no:",
    options: [
      "Multivalued dependencies",
      "Partial dependencies on a composite key",
      "Transitive dependencies of non-prime attributes on a candidate key",
      "Join dependencies across three or more projections",
    ],
  },
];