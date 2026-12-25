# HackIEEE 2027 judges portal

Everyone signs in with Google. Judges open a team and score it on five criteria from 0 to 5, 25 points in total. Organizers group the judges, assign teams and watch the scores come in.

| Page | Who | What |
| --- | --- | --- |
| `/` | Everyone | Sign in with Google. Judges go on to their teams, organizers to the admin portal. |
| `/judge/<id>` | That judge | Submission and scores on the left; GitHub, website and video on the right. Admins can look at any judge's panel, but not score for them. |
| `/admin` | Admins | Live scores, teams, and judges with their groups and roles. |

## Try it locally

```bash
npm install
npm run dev
```

Open http://localhost:3000. Without keys it runs on sample data in memory, using the same SQL as the real database, and the sign-in screen offers a sample organizer and a sample judge. Restarting resets it. Sample data and sample accounts never work in production.

## Go live

### 1. Database

In Supabase, open the main site's project, then SQL Editor > New query. Paste all of `supabase/judging-schema.sql` and press Run.

It only adds `judging_*` and `judge_*` objects. It reads the main site's tables and never changes them. It is safe to run again, and it upgrades a database that has the first version of the portal (0 to 10 scores are halved).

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
2. Under Judges, edit the nine placeholders: real name and Google email. A judge without an email can't sign in.
3. Send judges the link. They sign in with that account and see only their own teams.

## Who gets in

| Account | Opens |
| --- | --- |
| Active in the main site's `admin_users` table | Admin portal |
| Added under Judges with the role Judge | Their own judging panel |
| Added under Judges with the role Admin | Admin portal, and a judging panel of their own |
| Anyone else | Nothing. They see which email they used and can switch account. |

Roles set here count only for this portal. They never give anyone access to the main site's admin.

**To test both sides with one account:** open `/admin`, press **Join as a judge**, pick a group, then use the Admin / Judging switch. To see what someone else sees, press the eye next to their name under Judges. Remove yourself from Judges before the real judging starts.

## Groups and teams

- A group has up to 4 judges, and everyone in it scores all of its teams. It starts with one group of 3 per theme.
- A new submission joins the group for its theme on its own. With several groups for one theme, it joins the one with the fewest teams.
- Under Teams you can move one team, or tick several and assign them together. **Change** picks other judges for one team, up to 4.
- A judge who has already scored a team stays on it, so no score is lost.
- A team's result is the average of the judges who have scored it.
- Removing a person takes away their unscored teams. Scores they gave still count.

## How it stays inside the free plans

Browsers never read data from Supabase. They ask this app, which answers from memory, then Redis, then the database.

| Data | Database is read |
| --- | --- |
| Board (groups, judges, teams, scores) | At most about once a minute, however many people are watching. A save updates the cache straight away. |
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
