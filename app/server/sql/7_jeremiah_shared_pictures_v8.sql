-- The picture on a link he texts (owner said yes, Jan 2 2027). Public only to someone who has
-- its unguessable id. Nothing else in the library can be reached this way.
create table if not exists library.shared (id text primary key check (id ~ '^[A-Za-z0-9_-]{22}$'), pic bytea not null check (octet_length(pic) < 700000), made timestamptz not null default now());
alter table library.shared enable row level security;
revoke all on library.shared from public, anon, authenticated;
do $$ begin create domain public."*/*" as bytea; exception when duplicate_object then null; end $$;
create or replace function public.shared_picture(id text) returns public."*/*" language plpgsql stable security definer set search_path = pg_catalog as $$
declare p bytea; begin
  select s.pic into p from library.shared s where s.id = shared_picture.id;
  if p is null then raise sqlstate 'PT404' using message='gone'; end if;
  perform set_config('response.headers','[{"Content-Type":"image/jpeg"},{"Cache-Control":"public, max-age=300"},{"X-Content-Type-Options":"nosniff"}]',true);
  return p; end $$;
revoke all on function public.shared_picture(text) from public, authenticated;
grant execute on function public.shared_picture(text) to anon;
do $patch$
declare g text; c text := $c$  elsif p_op='edit' then$c$; c2 text := $c$  elsif p_op='picture' then
    if (select count(*) from shared) >= 2000 and not exists (select 1 from shared where id=p->>'id') then return jsonb_build_object('error','full'); end if;
    insert into shared(id,pic) values (p->>'id',decode(p->>'pic','base64')) on conflict (id) do update set pic=excluded.pic, made=now(); return jsonb_build_object('ok',true);
  elsif p_op='unpicture' then
    delete from shared where id=p->>'id'; return jsonb_build_object('ok',true);
  elsif p_op='edit' then$c$;
begin
  g := pg_get_functiondef('public.library_api(text,text,jsonb)'::regprocedure);
  if strpos(g,c)=0 then raise exception 'api changed'; end if;
  execute replace(g,c,c2);
end $patch$;
notify pgrst, 'reload schema';
