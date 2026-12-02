-- Street Quest cloud schema.
-- PostGIS lives in the extensions schema on Supabase. Coverage is H3 resolution 11.
-- The sync-locations edge function is the only writer of points and cells.
-- Row level security keeps every read scoped to auth.uid().

create extension if not exists postgis with schema extensions;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  display_name text not null,
  created_at timestamptz not null default now()
);

create table public.location_points (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id text not null,
  recorded_at timestamptz not null,
  latitude double precision not null,
  longitude double precision not null,
  altitude double precision,
  accuracy_m double precision,
  speed_mps double precision,
  h3_index text not null,
  resolution smallint not null,
  geom extensions.geometry(Point, 4326) generated always as (
    extensions.ST_SetSRID(extensions.ST_MakePoint(longitude, latitude), 4326)
  ) stored,
  constraint location_points_lat_chk check (latitude between -90 and 90),
  constraint location_points_lng_chk check (longitude between -180 and 180),
  constraint location_points_user_client unique (user_id, client_id)
);

create index location_points_user_time_idx on public.location_points (user_id, recorded_at);
create index location_points_geom_idx on public.location_points using gist (geom);

create table public.user_coverage_cells (
  user_id uuid not null references auth.users (id) on delete cascade,
  h3_index text not null,
  resolution smallint not null,
  duration_seconds double precision not null check (duration_seconds >= 0),
  visit_count integer not null check (visit_count >= 0),
  point_count integer not null check (point_count >= 0),
  first_seen timestamptz not null,
  last_seen timestamptz not null,
  kind text not null check (kind in ('passage', 'sojourn')),
  centroid extensions.geometry(Point, 4326) not null,
  cell_geom extensions.geometry(Polygon, 4326) not null,
  primary key (user_id, h3_index)
);

create index user_coverage_cells_geom_idx on public.user_coverage_cells using gist (cell_geom);

create table public.user_stats (
  user_id uuid primary key references auth.users (id) on delete cascade,
  distance_meters double precision not null,
  duration_seconds double precision not null,
  cell_count integer not null,
  sojourn_count integer not null,
  updated_at timestamptz not null default now()
);

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(nullif(new.raw_user_meta_data->>'display_name', ''), split_part(coalesce(new.email, 'walker'), '@', 1))
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.location_points enable row level security;
alter table public.user_coverage_cells enable row level security;
alter table public.user_stats enable row level security;

create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = auth.uid());

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

create policy location_points_select_own on public.location_points
  for select to authenticated
  using (user_id = auth.uid());

create policy coverage_select_own on public.user_coverage_cells
  for select to authenticated
  using (user_id = auth.uid());

create policy stats_select_own on public.user_stats
  for select to authenticated
  using (user_id = auth.uid());

revoke all on public.profiles from anon;
revoke all on public.location_points from anon;
revoke all on public.user_coverage_cells from anon;
revoke all on public.user_stats from anon;

grant select, update on public.profiles to authenticated;
grant select on public.location_points to authenticated;
grant select on public.user_coverage_cells to authenticated;
grant select on public.user_stats to authenticated;

-- Viewport reads and coverage replacement run as the function owner so PostGIS
-- resolves, and they still refuse to touch any row that is not auth.uid().
create function public.trail_in_bbox(west float8, south float8, east float8, north float8)
returns table (
  client_id text,
  latitude float8,
  longitude float8,
  recorded_at timestamptz
)
language sql
stable
security definer
set search_path = public, extensions
as $$
  select p.client_id, p.latitude, p.longitude, p.recorded_at
  from public.location_points p
  where p.user_id = auth.uid()
    and p.geom && extensions.ST_Expand(extensions.ST_MakeEnvelope(west, south, east, north, 4326), 0.001)
  order by p.recorded_at asc, p.id asc
  limit 8000;
$$;

create function public.coverage_in_bbox(west float8, south float8, east float8, north float8)
returns table (
  h3_index text,
  resolution smallint,
  duration_seconds float8,
  visit_count integer,
  point_count integer,
  first_seen timestamptz,
  last_seen timestamptz,
  lng float8,
  lat float8,
  geom text
)
language sql
stable
security definer
set search_path = public, extensions
as $$
  select
    c.h3_index,
    c.resolution,
    c.duration_seconds,
    c.visit_count,
    c.point_count,
    c.first_seen,
    c.last_seen,
    extensions.ST_X(c.centroid) as lng,
    extensions.ST_Y(c.centroid) as lat,
    extensions.ST_AsGeoJSON(c.cell_geom) as geom
  from public.user_coverage_cells c
  where c.user_id = auth.uid()
    and c.cell_geom && extensions.ST_MakeEnvelope(west, south, east, north, 4326)
  order by c.duration_seconds desc
  limit 5000;
$$;

create function public.replace_coverage(
  cells jsonb,
  distance_meters float8,
  duration_seconds float8,
  sojourn_count integer
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not authenticated';
  end if;
  if cells is null or jsonb_typeof(cells) <> 'array' then
    raise exception 'cells must be an array';
  end if;
  if jsonb_array_length(cells) > 20000 then
    raise exception 'too many cells';
  end if;

  delete from public.user_coverage_cells where user_id = uid;

  insert into public.user_coverage_cells (
    user_id, h3_index, resolution, duration_seconds, visit_count, point_count,
    first_seen, last_seen, kind, centroid, cell_geom
  )
  select
    uid,
    item->>'h3Index',
    (item->>'resolution')::smallint,
    (item->>'durationSeconds')::float8,
    (item->>'visitCount')::integer,
    (item->>'pointCount')::integer,
    (item->>'firstSeen')::timestamptz,
    (item->>'lastSeen')::timestamptz,
    item->>'kind',
    extensions.ST_SetSRID(extensions.ST_MakePoint((item->>'lng')::float8, (item->>'lat')::float8), 4326),
    extensions.ST_SetSRID(
      extensions.ST_GeomFromGeoJSON(
        jsonb_build_object('type', 'Polygon', 'coordinates', jsonb_build_array(item->'polygon'))::text
      ),
      4326
    )
  from jsonb_array_elements(cells) item
  where (item->>'durationSeconds')::float8 >= 0
    and item->>'kind' in ('passage', 'sojourn');

  insert into public.user_stats (user_id, distance_meters, duration_seconds, cell_count, sojourn_count)
  values (uid, distance_meters, duration_seconds, jsonb_array_length(cells), sojourn_count)
  on conflict (user_id) do update set
    distance_meters = excluded.distance_meters,
    duration_seconds = excluded.duration_seconds,
    cell_count = excluded.cell_count,
    sojourn_count = excluded.sojourn_count,
    updated_at = now();
end;
$$;

revoke all on function public.trail_in_bbox(float8, float8, float8, float8) from public, anon;
revoke all on function public.coverage_in_bbox(float8, float8, float8, float8) from public, anon;
revoke all on function public.replace_coverage(jsonb, float8, float8, integer) from public, anon;
revoke all on function public.handle_new_user() from public, anon;

grant execute on function public.trail_in_bbox(float8, float8, float8, float8) to authenticated;
grant execute on function public.coverage_in_bbox(float8, float8, float8, float8) to authenticated;
grant execute on function public.replace_coverage(jsonb, float8, float8, integer) to authenticated;
