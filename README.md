# Street Quest

Personal fog-of-war map. Walked streets light up; the rest stays dim.

Expo app (iOS/Android) with Supabase Auth + PostGIS. Coverage is H3 cells at resolution 12.

```bash
npm ci
npm run build
npm run dev:web        # web preview on :8081
npm run dev:mobile     # development client (not Expo Go)
```

Copy `.env.example` to `apps/mobile/.env` and set the Supabase URL + anon key.
