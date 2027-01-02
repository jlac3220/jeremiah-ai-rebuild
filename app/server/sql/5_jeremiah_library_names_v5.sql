-- Sermons whose title doesn't say who preached: list them, and keep a name once it's heard or seen.
alter table library.items add column if not exists looked timestamptz;
do $patch$
declare f text; g text;
  a text := $a$(coalesce(p->>'person','')='' or i.person=p->>'person')$a$;
  a2 text := $a$(coalesce(p->>'person','')='' or i.person=p->>'person' or (p->>'person'='-' and i.person='' and i.kind in ('sermon','podcast')))$a$;
  c text := $c$  elsif p_op='edit' then$c$;
  c2 text := $c$  elsif p_op='unnamed' then
    return (select jsonb_build_object('total',count(*),'left',coalesce(jsonb_agg(jsonb_build_object('id',id,'title',title,'seconds',seconds) order by said_on desc nulls last, id) filter (where looked is null and audio like 'youtube:%' and title !~* '(graduation|groundbreaking|home ?going|funeral|wedding|spectacular|prayer gathering)'),'[]'))
      from items where person='' and kind in ('sermon','podcast') and (coalesce(p->>'place','')='' or place=p->>'place'));
  elsif p_op='who' then
    update items set looked=now(), edited=edited or coalesce(p->>'person','')<>'', person=left(coalesce(p->>'person',''),160), updated_at=now() where id=(p->>'id')::bigint and person=''; return jsonb_build_object('ok',true);
  elsif p_op='edit' then$c$;
begin
  f := pg_get_functiondef('library.find(jsonb)'::regprocedure);
  if strpos(f,a)=0 then raise exception 'find changed'; end if;
  execute replace(f,a,a2);
  g := pg_get_functiondef('public.library_api(text,text,jsonb)'::regprocedure);
  if strpos(g,c)=0 then raise exception 'api changed'; end if;
  execute replace(g,c,c2);
end $patch$;
-- "Anthony" on his own is Anthony McCool when a church has only the one.
create or replace function library.tidy() returns void language sql set search_path = library, pg_catalog as $$
  with n as (select place, person, count(*) c, lower(regexp_replace(person,'^.* ','')) last, lower(split_part(person,' ',1)) first, position(' ' in person)=0 alone from items where person<>'' and place<>'' and person !~* ' (and|&) ' group by 1,2),
  pairs as (select a.place, a.person bad, b.person good, b.c from n a join n b on a.place=b.place and a.person<>b.person and not b.alone and (a.last=b.last or (a.alone and a.last=b.first))
    where (a.alone) or (not a.alone and b.c>=a.c and length(a.first)>=3 and length(b.first)>length(a.first) and b.first like a.first||'%')),
  sure as (select place, bad, min(good) good from pairs group by 1,2 having count(*)=1)
  update items i set person=s.good from sure s where i.place=s.place and i.person=s.bad and not i.edited $$;
