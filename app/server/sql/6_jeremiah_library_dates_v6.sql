-- A church list that now knows the right day may correct the day it gave before.
do $patch$
declare g text; a text := 'set said_on=coalesce(items.said_on,excluded.said_on), seconds=case';
begin
  g := pg_get_functiondef('public.library_api(text,text,jsonb)'::regprocedure);
  if strpos(g,a)=0 then raise exception 'api changed'; end if;
  execute replace(g,a,'set said_on=coalesce(excluded.said_on,items.said_on), seconds=case');
end $patch$;
