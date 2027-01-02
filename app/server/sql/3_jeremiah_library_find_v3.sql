-- The preview shows the verse that was asked for before a passage that only names the author.
create or replace function library.find(p jsonb) returns jsonb language plpgsql stable set search_path = library, pg_catalog as $$
declare
  ids bigint[]; hit bigint[]; term text; q1 tsquery; qs tsquery; anyq tsquery; r jsonb := nullif(p->'ref','null'::jsonb);
  stds text[]; total int; lim int := least(coalesce((p->>'limit')::int,30),60); off int := greatest(coalesce((p->>'offset')::int,0),0); out jsonb;
begin
  select array_agg(s) into stds from jsonb_array_elements_text(coalesce(p->'standards','[]')) s;
  select array_agg(i.id) into ids from items i
   where (coalesce(p->>'kind','')='' or i.kind=p->>'kind') and (coalesce(p->>'person','')='' or i.person=p->>'person') and (coalesce(p->>'place','')='' or i.place=p->>'place')
     and (coalesce(p->>'state','')='' or i.state=p->>'state' or (p->>'state'='text' and i.state='noted'));
  if stds is not null then
    select array_agg(distinct x.item_id) into hit from (
      select item_id from notes where standards && stds
      union select f.item_id from refs f join jsonb_to_recordset(coalesce(p->'std_refs','[]')) as s(book text, chapter int, "from" int, "to" int)
        on f.book=s.book and f.chapter=s.chapter and f.verse_from<=s."to" and coalesce(f.verse_to,f.verse_from)>=s."from") x;
    select array_agg(v) into ids from (select unnest(ids) intersect select unnest(hit)) t(v);
  end if;
  if r is not null then
    select array_agg(distinct f.item_id) into hit from refs f where f.book=r->>'book' and f.chapter=(r->>'chapter')::int
      and (r->>'from' is null or (f.verse_from<=coalesce((r->>'to')::int,(r->>'from')::int) and coalesce(f.verse_to,f.verse_from)>=(r->>'from')::int));
    select array_agg(v) into ids from (select unnest(ids) intersect select unnest(hit)) t(v);
  end if;
  for term in select t from jsonb_array_elements_text(coalesce(p->'words','[]')) t limit 8 loop
    q1 := q('english',term); qs := q('simple',term); if q1 is null and qs is null then continue; end if;
    if q1 is not null then anyq := case when anyq is null then q1 else anyq || q1 end; end if;
    select array_agg(distinct x.v) into hit from (
      select id v from items where tsv @@ q1 or tsv @@ qs union select item_id from notes where tsv @@ q1 union select item_id from passages where tsv @@ q1) x;
    select array_agg(v) into ids from (select unnest(ids) intersect select unnest(hit)) t(v);
  end loop;
  total := coalesce(array_length(ids,1),0);
  with wanted as materialized (
    select f.item_id, f.passage, f.chapter||coalesce(':'||f.verse_from,'') said from refs f where f.item_id=any(ids) and ((f.book=r->>'book' and f.chapter=(r->>'chapter')::int and (r->>'from' is null or f.verse_from=(r->>'from')::int))
      or (stds is not null and exists(select 1 from jsonb_to_recordset(coalesce(p->'std_refs','[]')) as s(book text, chapter int, "from" int, "to" int) where s.book=f.book and s.chapter=f.chapter and f.verse_from between s."from" and s."to")))),
  times as materialized (select item_id, count(*) c from wanted group by 1),
  scored as (
    select i.*, (case when anyq is not null and i.tsv @@ anyq then 4*ts_rank(i.tsv,anyq) else 0 end)
      + (case when stds is not null then least(6, 2*(select count(*) from notes m where m.item_id=i.id and m.standards && stds)) else 0 end)
      + coalesce(ln(1+t.c)/2,0)
      + (case i.state when 'noted' then 0.6 when 'text' then 0.3 else 0 end)
      + (case when anyq is null then 0 else coalesce((select sum(ts_rank(m.tsv,anyq)) from notes m where m.item_id=i.id and m.tsv @@ anyq),0) + ln(1+(select count(*) from passages b where b.item_id=i.id and b.tsv @@ anyq))/3 end) score
    from items i left join times t on t.item_id=i.id where i.id=any(ids) order by score desc, i.said_on desc nulls last, i.id desc limit lim offset off)
  select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'device_id',i.device_id,'kind',i.kind,'title',i.title,'person',i.person,'place',i.place,'link',i.link,'audio',i.audio,'date',i.said_on,'seconds',i.seconds,'state',i.state,
     'notes',(select coalesce(jsonb_agg(jsonb_build_object('body',b.body,'standards',b.standards,'verses',b.verses,'fit',b.fit)),'[]') from (
        select * from notes m where m.item_id=i.id and (m.standards && stds or m.tsv @@ anyq) order by (coalesce(m.standards && stds,false)) desc, coalesce(ts_rank(m.tsv,anyq),0) desc limit 2) b),
     'snippet',(select jsonb_build_object('page',b.page,'text',case when b.tsv @@ anyq and v.hit is null then ts_headline('english',b.body,anyq,'MaxWords=38,MinWords=18,MaxFragments=1,StartSel=[[,StopSel=]]') else substr(b.body, greatest(1, strpos(b.body, coalesce(v.said,''))-150), 320) end) from passages b
        left join (select w.passage, true hit, min(w.said) said from wanted w where w.item_id=i.id and w.passage is not null group by 1) v on v.passage=b.n
        where b.item_id=i.id and (b.tsv @@ anyq or v.hit)
        order by coalesce(v.hit,false) desc, coalesce(ts_rank(b.tsv,anyq),0) desc, b.n limit 1)) order by i.score desc, i.said_on desc nulls last, i.id desc),'[]') into out from scored i;
  return jsonb_build_object('total',total,'rows',out);
end $$;
revoke all on function library.find(jsonb) from public, anon, authenticated;
