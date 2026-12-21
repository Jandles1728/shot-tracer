-- Run this once in Supabase: SQL Editor > New query > paste > Run
create table if not exists projects (
  id text primary key,
  user_id uuid not null default auth.uid(),
  data jsonb not null,
  updated_at timestamptz default now()
);
alter table projects enable row level security;
create policy "own projects" on projects for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

insert into storage.buckets (id, name, public) values ('clips', 'clips', true) on conflict do nothing;
create policy "upload own clips" on storage.objects for insert to authenticated with check (bucket_id = 'clips' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "delete own clips" on storage.objects for delete to authenticated using (bucket_id = 'clips' and (storage.foldername(name))[1] = auth.uid()::text);
