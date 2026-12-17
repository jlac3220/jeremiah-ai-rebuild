create table public.jeremiah_learning_v1 (
 profile_id uuid primary key references public.profiles(id) on delete cascade,
 revision integer not null default 1 check(revision>0),
 progress jsonb not null default '{}' check(jsonb_typeof(progress)='object' and octet_length(progress::text)<=1000000)
);
alter table public.jeremiah_learning_v1 enable row level security;
revoke all on public.jeremiah_learning_v1 from public, anon, authenticated;
grant select, insert, update(progress,revision) on public.jeremiah_learning_v1 to authenticated;
create policy own_learning on public.jeremiah_learning_v1 for all to authenticated
using (exists(select 1 from public.profiles p where p.id=profile_id and p.user_id=(select auth.uid())))
with check (exists(select 1 from public.profiles p where p.id=profile_id and p.user_id=(select auth.uid())));