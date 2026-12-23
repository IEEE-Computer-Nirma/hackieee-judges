# HackIEEE 2027 judges portal

Judges pick their name, open a team, and score it on five criteria from 0 to 10. Organizers watch it live at `/admin`.

| Page | Who | What |
| --- | --- | --- |
| `/` | Judges | Pick a name. No sign-in. |
| `/judge/<id>` | Judges | Submission and scores on the left; GitHub, website and video on the right. |
| `/admin` | Organizers | Teams per judge, live scores, allocation, and the judge list. Google sign-in, limited to active accounts in the main site's `admin_users` table. |

## Try it locally

```bash
npm install
npm run dev
```

Without keys it runs on sample data in memory, using the same SQL as the real database. Restarting resets it. Sample data is never used in production.

## Go live

1. **Database.** In the main site's Supabase project, open the SQL editor and run `supabase/judging-schema.sql`. It only adds `judging_*` and `judge_*` objects. It doesn't change the main site's tables, and it is safe to run again.
2. **Keys.** Copy `.env.example` to `.env.local` and fill it in with the main site's values.
3. **Vercel.** Push this folder to a GitHub repository, import it in Vercel, and add the same variables under Settings > Environment Variables. Deploy.
4. **Google sign-in.** In Supabase, open Authentication > URL Configuration and add these redirect URLs. Keep the ones already there.
   - `https://<your-project>.vercel.app/auth/callback`
   - `http://localhost:3000/auth/callback`
5. **Judges.** Open `/admin`, go to Judges, and rename the nine placeholders.

## How allocation works

- Every theme starts with 3 judges. Add, rename, move or remove them under Judges.
- A new submission goes to the judge in its theme with the fewest teams, on its own.
- If numbers drift apart, the header offers **Even out teams**. It moves as few teams as possible and never moves a scored one.
- **Judges per team** starts at 1. With more, a team's result is the average of its judges.
- Removing a judge passes their unscored teams on. Scores they gave still count.

## How it stays light on the database

Browsers never talk to Supabase. They ask this app, which answers from memory, then Redis, then the database.

| Data | Database is read |
| --- | --- |
| Board (judges, allocation, scores) | At most about once every 20 seconds, however many people are watching. A save updates the cache straight away. |
| A team's submission | Once per saved version, then kept for 24 hours. |
| Repository file list | Never. GitHub is asked once per 15 minutes; file contents load from GitHub in the browser. |

Without the Upstash keys it still works, but each server instance keeps its own cache and rereads the board every 5 seconds.

## Good to know

- Anyone with the link can score as any judge. Share it only with the panel.
- Unsaved picks stay in that browser until they are saved.
- Some websites refuse to be shown inside another page. Judges get an "Open in a new tab" button for those.
- Private repositories can't be shown. Ask teams to make theirs public.

## Checks

```bash
npm test
npm run typecheck
npm run lint
npm run build
```
