# Mishnayos Sukkah Animated Videos — Fundraising Site

A full-stack fundraising website using **Netlify** (hosting + serverless functions), **Neon** (PostgreSQL database), and **Authorize.net** (credit card processing).

---

## Setup Guide

### 1. Neon Database

1. Go to [neon.tech](https://neon.tech) → create a free account and a new project
2. Copy your **Connection String** (looks like `postgresql://user:password@host/dbname?sslmode=require`)
3. Once the site is deployed, call `https://your-site.netlify.app/api/init-db` once in your browser to create the donations table

### 2. Authorize.net

1. Log in to your [Authorize.net](https://www.authorize.net) account
2. Go to **Account → Settings → API Credentials & Keys**
3. Copy your **API Login ID** and generate a **Transaction Key**
4. For testing, use Sandbox credentials and set `AUTHORIZENET_ENV=sandbox`
5. When ready for real payments, set `AUTHORIZENET_ENV=production`

### 3. Netlify

1. Push this folder to a GitHub repository
2. Go to [netlify.com](https://netlify.com) → **Add new site → Import from GitHub**
3. Set the **Publish directory** to `public` and **Functions directory** to `netlify/functions`
4. Go to **Site settings → Environment variables** and add:

| Variable | Value |
|---|---|
| `DATABASE_URL` | Your Neon connection string |
| `AUTHORIZENET_API_LOGIN_ID` | Your API Login ID |
| `AUTHORIZENET_TRANSACTION_KEY` | Your Transaction Key |
| `AUTHORIZENET_ENV` | `sandbox` or `production` |
| `RESEND_API_KEY` | Your Resend API key (free at resend.com) |

5. Deploy — Netlify will automatically install dependencies and deploy functions

### 4. Initialize the Database

After your first deploy, visit:
```
https://your-site.netlify.app/api/init-db
```
You should see `{"message":"Database initialized successfully."}` — do this once only.

---

## Local Development

```bash
npm install
cp .env.example .env    # fill in your real values
npx netlify dev         # runs at http://localhost:8888
```

---

## Project Structure

```
├── public/
│   ├── index.html      # Main page
│   ├── style.css       # Styles
│   └── app.js          # Frontend JS
├── netlify/
│   └── functions/
│       ├── donate.js   # Processes payment + saves to DB
│       ├── donors.js   # Returns donor list + total raised
│       └── init-db.js  # Creates the donations table (run once)
├── netlify.toml        # Netlify config
├── package.json
└── .env.example        # Template for environment variables
```
