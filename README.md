# Fasalka Live (CN251)

Web app for live review lessons between teachers and students: high-quality screen share, chat, raise hand, and an admin control center. Installable as an app (PWA).

## Features

- **Students**: see live lessons instantly on the home page, join with a name, chat and raise a hand.
- **Teachers**: PIN login, start a live lesson, screen share up to 4K, camera, timed sessions with extension, history and stats.
- **Admin**: maintenance mode, app settings, manage teachers and announcements, force-end live lessons.
- **Install**: an in-app prompt offers to install the app until it is installed, then never shows again.

## Tech stack

Next.js 15 (App Router) · React 19 · Tailwind CSS 4 · Supabase (database + realtime) · LiveKit SFU / WebRTC

## Getting started

```bash
npm install
cp .env.local.example .env.local   # then fill in your Supabase URL and anon key
npm run dev
```

1. Create a Supabase project and run `supabase_schema.sql` in the SQL Editor.
2. Put `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in `.env.local`.
   For Meet-style media (4K screen share, HQ audio, many students), also set `NEXT_PUBLIC_LIVEKIT_URL`, `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` from a [LiveKit Cloud](https://cloud.livekit.io) project. Without them the room falls back to peer-to-peer (1080p, best for small classes).
3. Open http://localhost:3000.

> Change the default admin and teacher PINs from the admin dashboard after setup.

## Routes

| Path | Who |
| --- | --- |
| `/` | Students: live lessons, announcements, recent sessions |
| `/teacher` | Teachers: PIN login and dashboard |
| `/admin` | Admin control center |
| `/room/[id]` | Live lesson room |

## Deploy

Deploy to Vercel or Cloudflare Pages and add the Supabase env vars (and the LiveKit ones for SFU media). The install prompt requires HTTPS in production.
