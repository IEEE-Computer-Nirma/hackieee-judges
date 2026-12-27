/**
 * Sample data for `npm run dev` before the Supabase keys are added: a real Postgres in
 * memory running the real judging SQL. lib/db.ts never loads this in production.
 * Projects and people are made up; the links point at public stand-ins.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { DEMO_SECRET } from "@/lib/auth";
import { fromDatabase } from "@/lib/errors";
import { encryptPassword } from "@/lib/password";
import type { Board } from "@/lib/types";

const JUDGES = [
  "Meera Iyer", "Anil Kapadia", "Farah Sheikh",
  "Rohan Deshmukh", "Sunita Rao", "Vikram Nair",
  "Ishita Banerjee", "Karan Malhotra", "Leela Thomas",
];

const NOT_SUBMITTED = [
  { team: "Half Built", leader: "Asha Menon" },
  { team: "Last Commit", leader: "Dev Trivedi" },
  { team: "Open Tabs", leader: "Zoya Qureshi" },
  { team: "Works Locally", leader: "Nikhil Rane" },
];

interface Sample {
  team: string;
  title: string;
  tagline: string;
  description: string;
  stack: string;
  repo: string;
  demo: string | null;
}

const SAMPLES: Sample[] = [
  {
    team: "Signal Dunes",
    title: "SignBridge",
    tagline: "Live captions for sign language on video calls",
    description:
      "Deaf participants on video calls depend on an interpreter being free. Most calls happen without one, so people are left out or fall back to typing in the chat.\n\nSignBridge runs in the browser next to any video call. It reads hand and face landmarks from the camera, turns common Indian Sign Language phrases into captions, and speaks them for the hearing side. Replies are captioned back.\n\nWe built the landmark pipeline, a 120-phrase classifier and the browser extension during the event. To test it, open the website, allow the camera and try the greeting cards on the first screen.",
    stack: "TypeScript, React, MediaPipe, TensorFlow.js, WebRTC",
    repo: "https://github.com/pmndrs/zustand",
    demo: "https://example.com",
  },
  {
    team: "Ward Eleven",
    title: "PillPath",
    tagline: "Medicine reminders a grandparent can actually use",
    description:
      "Older patients on four or more medicines miss doses because the box labels are small and phone reminders are easy to dismiss.\n\nPillPath prints one large sticker per medicine. Tapping it with any phone reads the dose aloud in Gujarati, Hindi or English and logs it. A family member sees a missed dose after thirty minutes.",
    stack: "Kotlin, NFC, Supabase, Whisper",
    repo: "https://github.com/sindresorhus/ky",
    demo: null,
  },
  {
    team: "Kerb Appeal",
    title: "RampMap",
    tagline: "Step-free routes mapped by the people who need them",
    description:
      "Map apps don't know about a missing ramp or a broken lift. Wheelchair users find out when they arrive.\n\nRampMap lets anyone photograph an obstacle. A model checks the photo, places it on OpenStreetMap data and reroutes other users around it.",
    stack: "Next.js, PostGIS, PyTorch, MapLibre",
    repo: "https://github.com/expressjs/express",
    demo: "https://github.com",
  },
  {
    team: "Quiet Room",
    title: "Calmcast",
    tagline: "A classroom noise guide for students with sensory needs",
    description:
      "Bright lights and sudden noise make some classrooms unusable for autistic students, and teachers rarely notice until it is too late.\n\nCalmcast uses an old phone as a room sensor and gives the teacher one gentle colour cue before the room gets too loud.",
    stack: "React Native, Web Audio, Firebase",
    repo: "https://github.com/honojs/hono",
    demo: "https://example.com",
  },
  {
    team: "Second Opinion",
    title: "LabLens",
    tagline: "Lab reports explained in plain language",
    description:
      "Patients receive a PDF full of numbers and search each one online. LabLens reads the report, marks what is outside the normal range and explains it in plain words, with questions to ask the doctor.\n\nIt never gives a diagnosis, and every explanation links to its source.",
    stack: "Python, FastAPI, Tesseract, Vue",
    repo: "https://github.com/sindresorhus/ky",
    demo: null,
  },
  {
    team: "Carbon Copy",
    title: "LedgerLeaf",
    tagline: "Turns purchase invoices into a carbon report",
    description:
      "Small manufacturers are asked for emissions data by their buyers and have nobody to prepare it.\n\nLedgerLeaf reads their existing GST invoices, matches each line to an emission factor and produces a scope 3 estimate with the five purchases worth changing first.",
    stack: "Python, Django, PostgreSQL, LayoutLM",
    repo: "https://github.com/honojs/hono",
    demo: "https://example.com",
  },
  {
    team: "Night Shift",
    title: "GridNudge",
    tagline: "Moves factory loads to cleaner hours",
    description:
      "The grid is much cleaner at some hours than others, but factory schedules ignore it. GridNudge forecasts the cleanest window for the next day and suggests which batch jobs to move, with the savings in rupees and kilograms of CO2.",
    stack: "Go, TimescaleDB, Prophet, Svelte",
    repo: "https://github.com/pmndrs/zustand",
    demo: "https://example.com",
  },
  {
    team: "Loop Theory",
    title: "Offcut",
    tagline: "A marketplace for fabric waste between tailors",
    description:
      "Garment units throw away usable offcuts daily. Offcut lets a unit list a bag by photo; the app estimates fabric, colour and area, and matches it with small makers nearby.",
    stack: "Flutter, Firebase, OpenCV",
    repo: "https://github.com/expressjs/express",
    demo: null,
  },
  {
    team: "Tidewatch",
    title: "DripCheck",
    tagline: "Finds water leaks from the sound of a pipe",
    description:
      "Housing societies lose water for weeks before a leak shows. DripCheck listens to a pipe for ten seconds through a phone and says how likely a leak is, and roughly how far away.",
    stack: "Rust, WebAssembly, React, ONNX",
    repo: "https://github.com/sindresorhus/ky",
    demo: "https://example.com",
  },
  {
    team: "Basis Point",
    title: "CalmTrade",
    tagline: "Shows why a stock moved before you react",
    description:
      "Retail investors sell on a red day without knowing what happened. CalmTrade lines up price moves with filings, news and sector moves, and says plainly when there is no clear reason.",
    stack: "Next.js, Kafka, ClickHouse, spaCy",
    repo: "https://github.com/pmndrs/zustand",
    demo: "https://example.com",
  },
  {
    team: "Odd Lot",
    title: "SpikeSense",
    tagline: "Flags unusual trading in small caps",
    description:
      "Pump-and-dump groups target thinly traded shares. SpikeSense scores each day's volume and price pattern against the share's own history and explains each flag with the three signals behind it.",
    stack: "Python, Polars, scikit-learn, Streamlit",
    repo: "https://github.com/honojs/hono",
    demo: "https://example.com",
  },
  {
    team: "Paper Trail",
    title: "Khata",
    tagline: "Cash flow forecasts from a shopkeeper's notebook",
    description:
      "Shopkeepers keep credit in a paper notebook, so banks see no history and refuse loans. Khata photographs the pages, reads the entries and builds a forecast a bank can check.",
    stack: "Kotlin, PaddleOCR, FastAPI, DuckDB",
    repo: "https://github.com/expressjs/express",
    demo: null,
  },
  {
    team: "Margin Call",
    title: "FeeFinder",
    tagline: "Every hidden charge on a loan, added up",
    description:
      "Loan offers advertise a rate and hide the fees. FeeFinder reads the offer letter and shows the real yearly cost next to two public benchmarks.",
    stack: "TypeScript, Remix, Postgres",
    repo: "https://github.com/sindresorhus/ky",
    demo: "https://example.com",
  },
];

const SAMPLE_SCORES = [
  [4, 4, 3, 5, 4],
  [3, 4, 4, 3, 5],
  [5, 3, 4, 4, 3],
  [3, 3, 2, 4, 3],
  [4, 5, 4, 3, 5],
];

async function create(): Promise<PGlite> {
  const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
  const pg = await PGlite.create();
  await pg.exec(read("dev/main-site-tables.sql"));

  for (const [i, s] of SAMPLES.entries()) {
    await pg.query(
      `WITH t AS (
         INSERT INTO teams (team_code, name, track_id, track_preference, leader_name, leader_university, member_count)
         VALUES ($1, $2, (SELECT id FROM tracks WHERE slug = 'swe'), 'SWE', 'Sample Leader', 'Sample University', $3)
         RETURNING id
       )
       INSERT INTO project_submissions
         (team_id, track_slug, project_title, tagline, description, tech_stack, github_url, youtube_url, live_demo_url, submitted_at, updated_at)
       SELECT id, 'swe', $4, $5, $6, $7, $8, $9, $10,
              now() - make_interval(mins => $11), now() - make_interval(mins => $11)
       FROM t`,
      [
        `DEMO${i + 1}`, s.team, (i % 4) + 1, s.title, s.tagline, s.description, s.stack, s.repo,
        i % 2 ? "https://youtu.be/M7lc1UVf-VE" : "https://www.youtube.com/watch?v=aqz-KE-bpKQ",
        s.demo, 200 - i * 7,
      ]
    );
  }

  for (const [i, { team, leader }] of NOT_SUBMITTED.entries()) {
    await pg.query(
      `INSERT INTO teams (team_code, name, track_id, track_preference, leader_name, leader_university, member_count)
       VALUES ($1, $2, (SELECT id FROM tracks WHERE slug = 'swe'), 'SWE', $3, 'Sample University', 3)`,
      [`WAIT${i + 1}`, team, leader]
    );
  }

  await pg.exec(read("supabase/judging-schema.sql"));
  await pg.exec("INSERT INTO admin_users (email, full_name) VALUES ('organizer@example.com', 'Tara Joshi')");
  for (const [i, name] of JUDGES.entries()) {
    // The last one has no email yet, to show how that looks.
    const email = i < JUDGES.length - 1 ? `${name.toLowerCase().replace(" ", ".")}@example.com` : "";
    const password = email && encryptPassword(`${name.split(" ")[0].toLowerCase()}-dunes-${i + 21}`, DEMO_SECRET);
    await pg.query("SELECT judging_save_person(NULL, $1, $2, false, $3)", [name, email, password || null]);
  }

  // The latest submissions still wait for judges, and one judge has teams that haven't submitted.
  await pg.exec("SELECT judging_fill()");
  await pg.exec("DELETE FROM judge_assignments WHERE team_id IN (SELECT team_id FROM project_submissions ORDER BY submitted_at DESC LIMIT 4)");
  await pg.exec("INSERT INTO judge_assignments (team_id, judge_id) SELECT t.id, j.id FROM teams t, judge_profiles j WHERE t.team_code IN ('WAIT1', 'WAIT3') AND j.name = 'Meera Iyer'");
  const { rows } = await pg.query<{ board: Board }>("SELECT judging_state() AS board");
  for (const [i, { judgeId, teamId }] of rows[0].board.assignments.entries()) {
    if (i % 5 > 1) continue;
    await pg.query("SELECT judging_submit_score($1, $2, $3, $4, $5, $6, $7, $8)", [
      judgeId, teamId, ...SAMPLE_SCORES[(i * 3) % 7 % 5], "The demo works end to end and the problem is real. The pitch could say sooner who pays for it.",
    ]);
  }
  return pg;
}

const globals = globalThis as { __demoDb?: Promise<PGlite> };

export async function callDemoDb<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const pg = await (globals.__demoDb ??= create());
  const slots = Object.keys(args)
    .map((name, i) => `${name} => $${i + 1}`)
    .join(", ");
  try {
    const { rows } = await pg.query<{ result: T }>(`SELECT public.${fn}(${slots}) AS result`, Object.values(args));
    return rows[0].result;
  } catch (error) {
    throw fromDatabase(error instanceof Error ? error.message : String(error));
  }
}
