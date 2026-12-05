# Draksha Mitra (ದ್ರಾಕ್ಷಿ ಮಿತ್ರ)

Spray and fertiliser planner for grape growers. Works on phone and desktop browsers and can be added to the home screen. English and Kannada.

**Stack:** Node.js + Express + MongoDB (Mongoose). The frontend is served by the same Express service from `public/`; no separate frontend deployment or build step is needed.

## Deploy on Render + MongoDB Atlas (free tiers)

### 1. Create a MongoDB Atlas database

1. Create a free MongoDB Atlas cluster at <https://www.mongodb.com/atlas>.
2. Create a database user and use a strong password. This is separate from your Atlas website login.
3. In Atlas Network Access, add an IP access rule that permits your Render service to connect. For a beginner/demo deployment, `0.0.0.0/0` is the broad allow-list option; protect the database with a strong unique database password.
4. Select **Connect → Drivers → Node.js** and copy the connection string. Use database name `draksha_mitra`.
5. If the password contains special characters, URL-encode them before putting the password in the URI.

### 2. Create the Render web service

1. Push this project to GitHub.
2. In Render, choose **New → Web Service** and connect the repository.
3. Use these settings:

| Setting | Value |
|---|---|
| Runtime | Node |
| Branch | `main` (or your actual deployment branch) |
| Root Directory | Leave blank (repository root) |
| Build Command | `npm ci` |
| Start Command | `npm start` |
| Health Check Path | `/api/health` |

4. Under **Environment**, add the variables below. Never commit real values to GitHub.

| Key | Value | Required? |
|---|---|---|
| `NODE_ENV` | `production` | Yes |
| `MONGODB_URI` | Your complete Atlas connection string | Yes |
| `JWT_SECRET` | A random secret generated with the command below | Yes |
| `TZ_NAME` | `Asia/Kolkata` | Recommended |
| `GEMINI_API_KEY` | Your Google AI Studio API key | Optional; AI features only |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Optional; free-tier model default |
| `VAPID_PUBLIC_KEY` | Public VAPID key | Optional; push reminders |
| `VAPID_PRIVATE_KEY` | Private VAPID key | Optional; push reminders |
| `VAPID_SUBJECT` | `mailto:you@example.com` | Optional; push reminders |

Generate `JWT_SECRET` on your computer using Node.js:

```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

Copy the generated value directly into Render's `JWT_SECRET` value field. Do not share it or add it to GitHub.

5. Click **Create Web Service** and wait for deployment.

### 3. Verify deployment

Open your Render service URL, for example `https://your-service.onrender.com`. The app should load. Then open:

`https://your-service.onrender.com/api/health`

Expected response after MongoDB connects:

```json
{ "ok": true, "db": true }
```

If the deployment fails, inspect Render **Logs**. A missing `MONGODB_URI` or a URI containing `localhost` is intentionally reported as a configuration error instead of silently attempting to connect to the host's local MongoDB.

## Run locally

1. Install Node.js 20.19+ and have MongoDB running locally or use an Atlas cluster.
2. Copy `.env.example` to `.env` and set `MONGODB_URI` and `JWT_SECRET`. For local MongoDB, set `MONGODB_URI=mongodb://127.0.0.1:27017/draksha_mitra`.
3. Run `npm ci` and then `npm start`.
4. Open <http://localhost:3000>.

## Optional phone reminders

Run `npm run vapid` to generate a VAPID key pair. Add `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT` to Render. Users enable reminders in **Settings → Turn on reminders**. Push notifications require HTTPS and a browser that supports web push.

## Optional AI features

Set `GEMINI_API_KEY` in Render to enable the Gemini-powered AI product explainer and plant doctor. Create a key at <https://aistudio.google.com/app/apikey>. The default model is `gemini-3.5-flash-lite`; Google lists standard input and output for this model as free of charge, subject to free-tier quotas and availability. The rest of the planner works without this key. Keep the key only in Render Environment variables, never in frontend code or GitHub.

The spray/fertiliser form accepts multiple products separated by commas or new lines and an optional bill amount. The History tab shows the total recorded bill amount across all plots. Existing MongoDB data remains compatible; older tasks are treated as having no bill amount until new bills are recorded.

## What is included

- Register / log in with email or Indian mobile number and password
- Multiple vineyard plots
- Spray and fertiliser schedules
- Task status and activity history
- Weather information
- Optional Gemini AI product explainer and plant doctor
- Multiple spray/fertiliser products per date and bill amount tracking
- Optional web push reminders
- English and Kannada interface

MongoDB stores users, plots, tasks, activity history, and AI logs.

## Other farm expenses
The Expenses tab records labour and other farm costs separately from spray/fertiliser tasks. Add a category, work description, amount, date, optional worker count/work days, optional plot, payment status (paid or pending), and note. The summary shows paid and pending other expenses plus combined farm expenses (spray/fertiliser bills + other expenses). Records are private to the signed-in user and can be marked paid/pending or deleted.
