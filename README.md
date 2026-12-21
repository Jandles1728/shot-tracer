# Shot tracer

Web app for adding a ball-flight tracer to golf swing videos.

- `index.html` – the app (same file used for testing on claude.ai)
- `platform.js` – standalone services: share-sheet saving, optional Supabase sync
- `config.js` – Supabase URL and anon key (blank = everything stays on this device)
- `ff/` – ffmpeg compiled for the browser (trimming and converting clips)
- `supabase-setup.sql` – one-time database and storage setup for sync

Hosted with GitHub Pages: every push to `main` updates the site.
