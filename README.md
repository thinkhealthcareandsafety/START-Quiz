# START Triage assessment

Training assessment for Think Health Care and Safety, presented by Mr. Sumit A Shah. The participant quiz contains 20 questions in four rounds. The answer key stays in `lib/_quiz.js` and is never returned by the public quiz endpoint. Server-side scoring awards a pass at 15/20 or above with at least 4/5 in the third round.

## Local development

Requires Node.js 18 or newer. No package installation, Vercel CLI, Redis account, or external credentials are needed.

```powershell
npm run dev
```

Open [http://localhost:3001](http://localhost:3001) for participants or [http://localhost:3001/admin](http://localhost:3001/admin) for the facilitator dashboard. The local-only dashboard passcode is `9999`. Local scores live in memory and are cleared when the server stops. The server binds to 127.0.0.1 and defaults to port 3001; set `PORT` to use a different port. It does not stop or modify another process on port 3000.

The local adapter serves the same API handler files used by Vercel. For a Vercel CLI installation that fails on Windows with a symlink `EPERM`, use this local server while diagnosing Windows Developer Mode or symlink privileges. This project does not need Vercel CLI for local assessment testing.

## Vercel deployment

Deploy this directory as a Vercel project with no build command and `public` as the output directory. Configure these environment variables in Vercel:

- `KV_REST_API_URL` and `KV_REST_API_TOKEN` for a dedicated Upstash Redis database (or the supported `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` names).
- `ADMIN_KEY` as a unique, randomly generated secret of at least 32 characters.

The local passcode and memory store are enabled only by `local-server.js`; they are not used by Vercel functions. Never commit secrets. The `.env.local` file is ignored by Git.

## Operational and safety notes

- Names are not verified identities. One submission per normalized name is duplicate protection, not identity authentication.
- Attempt tokens expire after 24 hours. The browser stores an attempt in session storage so a refresh in the same tab can resume.
- Clear all deletes saved scores. Outstanding attempt tokens expire on their own; use a fresh dedicated Redis database for each training event.
- Export and remove results according to the organization's agreed retention period. Do not share the repository publicly.
- Configure provider-side rate limiting for public submission and admin endpoints before launch.
- Confirm the medical lead's approval of all questions, answer keys, and scoring, and confirm rights to use the training images before production use. No separate source training deck or answer-validation document is included in this repository; the existing questions and answers have been retained without edits.
- Validate `/lib/_quiz.js` and `/api/_quiz` return 404 after deployment. Test duplicate names, reload and retry, incorrect admin passcode, CSV export, and reset before the event.
