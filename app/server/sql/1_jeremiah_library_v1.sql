-- Jacob's private study library (Jan 2 2027): sermons, podcasts, pages, PDFs and books.
-- Nothing here is readable by the public keys. One function opens it, and only with the key.
create schema library;
revoke all on schema library from public, anon, authenticated;

create table library.gate (one boolean primary key default true check (one), hash text, open_until timestamptz not null);
insert into library.gate(hash, open_until) values (null, now() + interval '3 days');

create table library.items (
  id bigint generated always as identity primary key,
  key text not null unique,
  device_id text unique,
  kind text not null default 'other' check (kind in ('sermon','podcast','website','pdf','book','other')),
  title text not null,
  person text not null default '',
  place text not null default '',
  link text not null default '',
  audio text not null default '',
  said_on date,
  seconds int not null default 0,
  words int not null default 0,
  summary text not null default '',
  state text not null default 'listed' check (state in ('listed','text','noted')),
  edited boolean not null default false,
  added_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  tsv tsvector generated always as (
    setweight(to_tsvector('english', title), 'A') || setweight(to_tsvector('simple', person || ' ' || place), 'A') || setweight(to_tsvector('english', summary), 'C')) stored
);
create index on library.items using gin(tsv);
create index on library.items(person); create index on library.items(place); create index on library.items(said_on desc nulls last);

create table library.notes (
  id bigint generated always as identity primary key,
  item_id bigint not null references library.items(id) on delete cascade,
  n int not null, sort text not null default 'point', subject text not null default '', body text not null,
  fit text not null default '', remark text not null default '', verify text not null default '', too_close boolean not null default false,
  standards text[] not null default '{}', verses text[] not null default '{}',
  tsv tsvector generated always as (to_tsvector('english', subject || ' ' || body || ' ' || remark)) stored
);
create index on library.notes(item_id); create index on library.notes using gin(tsv); create index on library.notes using gin(standards);

create table library.passages (
  id bigint generated always as identity primary key,
  item_id bigint not null references library.items(id) on delete cascade,
  n int not null, page int, body text not null,
  tsv tsvector generated always as (to_tsvector('english', body)) stored,
  unique (item_id, n)
);
create index on library.passages using gin(tsv);

-- Every Bible reference, from the notes and from the words themselves.
create table library.refs (
  item_id bigint not null references library.items(id) on delete cascade,
  book text not null, chapter int not null, verse_from int, verse_to int,
  passage int, noted boolean not null default false
);
create index on library.refs(book, chapter); create index on library.refs(item_id);

alter table library.gate enable row level security; alter table library.items enable row level security;
alter table library.notes enable row level security; alter table library.passages enable row level security; alter table library.refs enable row level security;
revoke all on all tables in schema library from public, anon, authenticated;

create function library.find(p jsonb) returns jsonb language plpgsql stable set search_path = library, pg_catalog as $$
declare
  ids bigint[]; hit bigint[]; term text; q tsquery; qs tsquery; anyq tsquery; words jsonb := coalesce(p->'words','[]'); r jsonb := p->'ref';
  std text := nullif(p->>'standard',''); total int; lim int := least(coalesce((p->>'limit')::int,30),60); off int := greatest(coalesce((p->>'offset')::int,0),0); rows jsonb;
begin
  select array_agg(i.id) into ids from items i
   where (coalesce(p->>'kind','')='' or i.kind=p->>'kind') and (coalesce(p->>'person','')='' or i.person=p->>'person') and (coalesce(p->>'place','')='' or i.place=p->>'place')
     and (coalesce(p->>'state','')='' or i.state=p->>'state' or (p->>'state'='text' and i.state='noted'));
  if std is not null then
    select array_agg(distinct x.item_id) into hit from (
      select item_id from notes where standards @> array[std]
      union select f.item_id from refs f join jsonb_to_recordset(coalesce(p->'std_refs','[]')) as s(book text, chapter int, "from" int, "to" int)
        on f.book=s.book and f.chapter=s.chapter and s."from" is not null and f.verse_from is not null and f.verse_from<=s."to" and coalesce(f.verse_to,f.verse_from)>=s."from") x;
    select array_agg(v) into ids from (select unnest(ids) intersect select unnest(hit)) t(v);
  end if;
  if r is not null and r<>'null'::jsonb then
    select array_agg(distinct f.item_id) into hit from refs f where f.book=r->>'book' and f.chapter=(r->>'chapter')::int
      and (r->>'from' is null or (f.verse_from is not null and f.verse_from<=coalesce((r->>'to')::int,(r->>'from')::int) and coalesce(f.verse_to,f.verse_from)>=(r->>'from')::int));
    select array_agg(v) into ids from (select unnest(ids) intersect select unnest(hit)) t(v);
  end if;
  -- Each word may be found in a different place: the preacher's name in one, the subject in another.
  for term in select jsonb_array_elements_text(words) limit 8 loop
    q := phraseto_tsquery('english', term); qs := phraseto_tsquery('simple', term);
    if numnode(q)=0 and numnode(qs)=0 then continue; end if;
    if numnode(q)>0 then anyq := case when anyq is null then q else anyq || q end; end if;
    select array_agg(distinct x.v) into hit from (
      select id v from items where tsv @@ q or tsv @@ qs union select item_id from notes where numnode(q)>0 and tsv @@ q union select item_id from passages where numnode(q)>0 and tsv @@ q) x;
    select array_agg(v) into ids from (select unnest(ids) intersect select unnest(hit)) t(v);
  end loop;
  total := coalesce(array_length(ids,1),0);
  select coalesce(jsonb_agg(z.j order by z.score desc, z.said_on desc nulls last, z.id desc),'[]') into rows from (
    select i.id, i.said_on, s.score, jsonb_build_object('id',i.id,'device_id',i.device_id,'kind',i.kind,'title',i.title,'person',i.person,'place',i.place,'link',i.link,'audio',i.audio,'date',i.said_on,'seconds',i.seconds,'state',i.state,
       'notes',(select coalesce(jsonb_agg(jsonb_build_object('body',b.body,'standards',b.standards,'verses',b.verses,'fit',b.fit)),'[]') from (
          select * from notes m where m.item_id=i.id and ((std is not null and m.standards @> array[std]) or (anyq is not null and m.tsv @@ anyq)) order by (std is not null and m.standards @> array[std]) desc, case when anyq is null then 0 else ts_rank(m.tsv,anyq) end desc limit 2) b),
       'snippet',(select jsonb_build_object('page',b.page,'text',case when anyq is null then left(b.body,260) else ts_headline('english',b.body,anyq,'MaxWords=38,MinWords=18,MaxFragments=1,StartSel=[[,StopSel=]]') end) from passages b
          where b.item_id=i.id and ((anyq is not null and b.tsv @@ anyq) or (anyq is null and b.n in (select f.passage from refs f where f.item_id=i.id and ((r is not null and r<>'null'::jsonb and f.book=r->>'book' and f.chapter=(r->>'chapter')::int and (r->>'from' is null or f.verse_from=(r->>'from')::int))
            or (std is not null and exists(select 1 from jsonb_to_recordset(coalesce(p->'std_refs','[]')) as s(book text, chapter int, "from" int) where s.book=f.book and s.chapter=f.chapter and s."from"=f.verse_from))))))
          order by case when anyq is null then 0 else ts_rank(b.tsv,anyq) end desc, b.n limit 1)) j
    from items i join lateral (select
        (case when anyq is not null and i.tsv @@ anyq then 4*ts_rank(i.tsv,anyq) else 0 end)
        + (case when std is not null then least(6, 2*(select count(*) from notes m where m.item_id=i.id and m.standards @> array[std])) else 0 end)
        + (case i.state when 'noted' then 0.6 when 'text' then 0.3 else 0 end)
        + (case when anyq is null then 0 else coalesce((select sum(ts_rank(m.tsv,anyq)) from notes m where m.item_id=i.id and m.tsv @@ anyq),0) + ln(1+(select count(*) from passages b where b.item_id=i.id and b.tsv @@ anyq))/3 end) score) s on true
    where i.id = any(ids) order by s.score desc, i.said_on desc nulls last, i.id desc limit lim offset off) z;
  return jsonb_build_object('total',total,'rows',rows);
end $$;

create function public.library_api(p_key text, p_op text, p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = library, pg_catalog as $$
declare g library.gate; h text; it bigint; x jsonb; out jsonb;
begin
  if p_key is null or length(p_key)<40 then return jsonb_build_object('error','key'); end if;
  h := encode(sha256(convert_to(p_key,'UTF8')),'hex');
  select * into g from gate;
  if g.hash is null then
    if now()>g.open_until then return jsonb_build_object('error','closed'); end if;
    update gate set hash=h where hash is null; select * into g from gate;
  end if;
  if g.hash<>h then return jsonb_build_object('error','key'); end if;

  if p_op='stats' then
    return jsonb_build_object('items',(select count(*) from items),'text',(select count(*) from items where state<>'listed'),'noted',(select count(*) from items where state='noted'),'words',(select coalesce(sum(words),0) from items),
      'kinds',(select coalesce(jsonb_object_agg(kind,c),'{}') from (select kind,count(*) c from items group by 1) t),
      'people',(select coalesce(jsonb_agg(jsonb_build_array(person,c) order by c desc, person),'[]') from (select person,count(*) c from items where person<>'' group by 1 order by 2 desc limit 400) t),
      'places',(select coalesce(jsonb_agg(jsonb_build_array(place,c) order by c desc, place),'[]') from (select place,count(*) c from items where place<>'' group by 1 order by 2 desc limit 300) t));
  elsif p_op='find' then return find(p);
  elsif p_op='catalog' then
    insert into items(key,kind,title,person,place,link,audio,said_on,seconds)
      select distinct on (c.key) c.key,c.kind,c.title,coalesce(c.person,''),coalesce(c.place,''),coalesce(c.link,''),coalesce(c.audio,''),c.said_on,coalesce(c.seconds,0)
      from jsonb_to_recordset(p->'rows') as c(key text,kind text,title text,person text,place text,link text,audio text,said_on date,seconds int)
      on conflict (key) do update set said_on=coalesce(items.said_on,excluded.said_on), seconds=case when items.seconds=0 then excluded.seconds else items.seconds end,
        link=case when items.link='' then excluded.link else items.link end, person=case when items.person='' and not items.edited then excluded.person else items.person end, place=case when items.place='' and not items.edited then excluded.place else items.place end;
    return jsonb_build_object('ok',true);
  elsif p_op='save' then
    x := p->'item';
    -- The same thing under a new name on his phone is still the same thing.
    update items set device_id=null where device_id=x->>'device_id' and key<>x->>'key';
    insert into items(key,device_id,kind,title,person,place,link,audio,said_on,seconds,words,summary,state)
      values (x->>'key',x->>'device_id',x->>'kind',x->>'title',coalesce(x->>'person',''),coalesce(x->>'place',''),coalesce(x->>'link',''),coalesce(x->>'audio',''),(x->>'said_on')::date,coalesce((x->>'seconds')::int,0),coalesce((x->>'words')::int,0),coalesce(x->>'summary',''),x->>'state')
      on conflict (key) do update set device_id=excluded.device_id, kind=excluded.kind, title=excluded.title,
        person=case when items.edited or excluded.person='' then items.person else excluded.person end, place=case when items.edited or excluded.place='' then items.place else excluded.place end,
        link=case when excluded.link='' then items.link else excluded.link end, audio=excluded.audio, said_on=coalesce(excluded.said_on,items.said_on), seconds=greatest(items.seconds,excluded.seconds),
        words=excluded.words, summary=excluded.summary, state=excluded.state, updated_at=now() returning id into it;
    delete from notes where item_id=it; delete from passages where item_id=it; delete from refs where item_id=it;
    insert into notes(item_id,n,sort,subject,body,fit,remark,verify,too_close,standards,verses)
      select it,c.n,c.sort,coalesce(c.subject,''),c.body,coalesce(c.fit,''),coalesce(c.remark,''),coalesce(c.verify,''),coalesce(c.too_close,false),coalesce(c.standards,'{}'),coalesce(c.verses,'{}')
      from jsonb_to_recordset(coalesce(p->'notes','[]')) as c(n int,sort text,subject text,body text,fit text,remark text,verify text,too_close boolean,standards text[],verses text[]);
    insert into refs(item_id,book,chapter,verse_from,verse_to,noted) select it,c.book,c.chapter,c."from",c."to",true from jsonb_to_recordset(coalesce(p->'refs','[]')) as c(book text,chapter int,"from" int,"to" int);
    return jsonb_build_object('id',it);
  elsif p_op='words' then
    it := (p->>'id')::bigint;
    insert into passages(item_id,n,page,body) select it,c.n,c.page,c.body from jsonb_to_recordset(p->'rows') as c(n int,page int,body text) on conflict (item_id,n) do update set body=excluded.body, page=excluded.page;
    insert into refs(item_id,book,chapter,verse_from,verse_to,passage) select it,c.book,c.chapter,c."from",c."to",c.n from jsonb_to_recordset(coalesce(p->'refs','[]')) as c(book text,chapter int,"from" int,"to" int,n int);
    return jsonb_build_object('ok',true);
  elsif p_op='item' then
    it := (p->>'id')::bigint;
    select to_jsonb(i) - 'tsv' || jsonb_build_object('date',i.said_on,'notes',(select coalesce(jsonb_agg(to_jsonb(m) - 'tsv' order by m.n),'[]') from notes m where m.item_id=it),
      'verses',(select coalesce(jsonb_agg(jsonb_build_object('book',t.book,'chapter',t.chapter,'from',t.verse_from,'c',t.c) order by t.c desc),'[]') from (select book,chapter,verse_from,count(*) c from refs where item_id=it and verse_from is not null group by 1,2,3 order by 4 desc limit 30) t)) into out from items i where i.id=it;
    return coalesce(out,jsonb_build_object('error','gone'));
  elsif p_op='inside' then
    return (select jsonb_build_object('rows',coalesce(jsonb_agg(jsonb_build_object('page',t.page,'n',t.n,'text',t.h) order by t.n),'[]')) from (
      select b.page,b.n,ts_headline('english',b.body,websearch_to_tsquery('english',p->>'q'),'MaxWords=60,MinWords=30,StartSel=[[,StopSel=]]') h from passages b where b.item_id=(p->>'id')::bigint and b.tsv @@ websearch_to_tsquery('english',p->>'q') order by ts_rank(b.tsv,websearch_to_tsquery('english',p->>'q')) desc limit 20) t);
  elsif p_op='edit' then
    update items set person=left(coalesce(p->>'person',person),160), place=left(coalesce(p->>'place',place),160), edited=true, updated_at=now() where id=(p->>'id')::bigint; return jsonb_build_object('ok',true);
  elsif p_op='remove' then
    -- Back to a line in the catalog if it can be opened again; otherwise gone.
    delete from items where device_id=p->>'device_id' and link='' and audio='';
    update items set state='listed', device_id=null, summary='', words=0 where device_id=p->>'device_id' returning id into it;
    delete from notes where item_id=it; delete from passages where item_id=it; delete from refs where item_id=it;
    return jsonb_build_object('ok',true);
  end if;
  return jsonb_build_object('error','op');
end $$;
revoke all on function public.library_api(text,text,jsonb) from public, authenticated;
grant execute on function public.library_api(text,text,jsonb) to anon;
revoke all on function library.find(jsonb) from public, anon, authenticated;
