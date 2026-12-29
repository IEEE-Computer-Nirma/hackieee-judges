# HackIEEE 2027 judges portal

Judges sign in with Google or with a password an organizer sets. They open a team and score its video, demo and repository on five criteria from 0 to 5, 25 points in total, with a short written review. Organizers see who has submitted, allocate judges to each team and watch the scores come in.

Teams submit on the main site on 2 and 3 January 2027 (IST). Judging is on 4 January.

| Page | Who | What |
| --- | --- | --- |
| `/` | Everyone | Sign in with Google or a password. Judges go on to their teams, organizers to the admin portal. |
| `/judge/<id>` | That judge | Submission and scores on the left; video, website and GitHub on the right. Admins can look at any judge's panel, but not score for them. |
| `/admin` | Admins | Every software engineering team, whether it has submitted, and its judges, next to every judge's load. Live scores. Judges and their roles. |

## Try it locally

```bash
npm install
npm run dev
```

Open http://localhost:3000. Without keys it runs on sample data in memory, using the same SQL as the real database, and the sign-in screen offers a sample organizer and a sample judge. Restarting resets it. Sample data and sample accounts never work in production.

## Go live

### 1. Database

In Supabase, open the main site's project, then SQL Editor > New query. Paste all of `supabase/judging-schema.sql` and press Run.

It only adds `judging_*` and `judge_*` objects. It reads the main site's tables and never changes them. It is safe to run again, and it upgrades a database that has an earlier version of the portal: groups and themes are removed, while judges, their teams and their scores stay (0 to 10 scores are halved).

Run it again whenever this file changes, together with the matching deploy. If the sign-in page says the database needs an update or the portal isn't set up yet, this or a missing key is why.

### 2. Keys

Copy `.env.example` to `.env.local` and fill it in. The file says where each value is. The first five are the main site's own values.

### 3. Vercel

1. Import this repository in Vercel. The defaults are right.
2. Under Settings > Environment Variables, add the same variables as in `.env.local`.
3. Deploy, and note the address, such as `https://<your-project>.vercel.app`. After changing a variable, deploy again.

### 4. Callback URL

In Supabase, open Authentication > URL Configuration. Under Redirect URLs, add these two and keep everything that is already there:

- `https://<your-project>.vercel.app/auth/callback`
- `http://localhost:3000/auth/callback`

Leave the Site URL as it is, because the main site uses it. Nothing changes in Google Cloud: Google sends people back to Supabase, and Supabase sends them here.

If signing in lands you on the main site instead of the portal, the address in this list doesn't match exactly.

### 5. People

1. Sign in with an account that is an active admin on the main site. You land in `/admin`.
2. Under Judges, add each judge with their name, email and a password you choose.
3. Under Teams, allocate judges to each team.
4. Send judges the link, their email and their password. They see only their own teams.

## Who gets in

| Account | Opens |
| --- | --- |
| Active in the main site's `admin_users` table | Admin portal |
| Added under Judges with the role Judge | Their own judging panel |
| Added under Judges with the role Admin | Admin portal, and a judging panel of their own |
| Anyone else | Nothing. They see which email they used and can switch account. |

Roles set here count only for this portal. They never give anyone access to the main site's admin.

**To test both sides with one account:** open `/admin`, press **Join as a judge**, allocate yourself to a team, then use the Admin / Judging switch. To see what someone else sees, press the eye next to their name under Judges. Remove yourself from Judges before the real judging starts.

### Passwords

- An admin gives each judge a password when adding them, and can look it up at any time with **Show** under Judges. Judges can't change it, and there is no reset: if one gets lost, an admin looks it up.
- Every admin can see these passwords, so make up new ones and never use a judge's own.
- Changing one, when editing a judge, signs them out everywhere.
- These passwords belong to this portal only. Passwords from the main site don't work here.
- After ten tries in ten minutes, password sign-in for that email waits. Google keeps working, and setting a new password ends the wait.
- A password sign-in lasts seven days. It is signed with `SUPABASE_SERVICE_ROLE_KEY`, and the passwords are encrypted with it. Changing that key signs everyone out, and the passwords have to be set again.

## Teams and judges

- **Teams** lists every software engineering team, with the time it submitted or "Not submitted". Only admins see this list. Machine learning teams submit on Kaggle and aren't judged here, and a team appears once it has picked its track.
- Press **Allocate** or **Change** next to a team. You can do this before it submits. The right side then lists every judge with their load, and each tick is saved straight away. 3 or 4 judges per team, 4 at most.
- **Auto-fill** brings every submission up to 3 judges, always picking whoever has the fewest teams. It only adds, and skips people with the Admin role.
- New submissions have no judges until you allocate them. A red dot next to Teams shows that some are waiting.
- Pressing a judge on the right shows only their teams.
- Every judge's list starts with an example project, so they can learn the portal before judging. It opens, scores and saves like a real submission, but its scores stay in their browser and are never counted. It is in `lib/example.ts`.
- After signing in, judges land on **Your teams**: every team they were given, which ones have submitted, and their scores. From there they open a team, or edit scores they already gave.
- Judges see the names of teams that haven't submitted yet, and can score a team once it has.
- Every score needs a review of at least 20 characters. Admins read them by opening a team under **Live scores**.
- A judge who has already scored a team stays on it, so no score is lost.
- A team's result is the average of the judges who have scored it.
- Removing a person takes away their unscored teams. Scores they gave still count.

## How it stays inside the free plans

Browsers never read data from Supabase. They ask this app, which answers from memory, then Redis, then the database.

| Data | Database is read |
| --- | --- |
| Board (judges, teams, scores) | At most about once a minute, however many people are watching. A save updates the cache straight away. |
| A team's submission | Once per saved version, then kept for 24 hours. |
| Repository file list | Never. GitHub is asked once per 15 minutes; file contents load from GitHub in the browser. |

Judge pages check for news every 30 seconds and admin pages every 10, only while the tab is visible and signed in. Twelve judges and three admins with the portal open for ten hours make about 25,000 small requests.

Without the Upstash keys it still works, but each server instance keeps its own cache and rereads the board every 15 seconds.

## Good to know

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
