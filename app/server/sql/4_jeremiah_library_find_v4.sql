-- "vaz" finds Vazquez, and so does "vasquez". Names at one church are also brought together.
create extension if not exists pg_trgm with schema extensions;
create or replace function library.starts(term text) returns tsquery language plpgsql immutable set search_path = pg_catalog as $$
declare w text; a tsquery; b tsquery; t text; begin
  foreach w in array string_to_array(term,'|') loop
    select string_agg(quote_literal(x)||':*',' <-> ') into t from unnest(regexp_split_to_array(regexp_replace(lower(w),'[^[:alnum:] ]+',' ','g'),' +')) x where length(x)>1;
    if t is not null then b := to_tsquery('simple',t); a := case when a is null then b else a || b end; end if;
  end loop; return a; end $$;
revoke all on function library.starts(text) from public, anon, authenticated;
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
    q1 := q('english',term); qs := starts(term); if q1 is null and qs is null then continue; end if;
    select array_agg(distinct x.v) into hit from (
      select id v from items where tsv @@ q1 or tsv @@ qs union select item_id from notes where tsv @@ q1 union select item_id from passages where tsv @@ q1) x;
    -- Nothing by whole word: take it as the start of one. Still nothing: a name spelled another way.
    if hit is null and qs is not null then
      q1 := qs; select array_agg(distinct x.v) into hit from (select item_id v from notes where tsv @@ qs union select item_id from passages where tsv @@ qs) x;
    end if;
    if hit is null and length(term)>=4 and term !~ '[ |]' then
      select array_agg(i.id) into hit from items i where extensions.strict_word_similarity(term, i.person||' '||i.place||' '||i.title) >= 0.45;
    end if;
    if q1 is null then q1 := qs; end if;
    if q1 is not null then anyq := case when anyq is null then q1 else anyq || q1 end; end if;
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

-- One preacher, one name: "Jon Vazquez" joins "Jonathan Vazquez" and a lone last name joins the
-- only full name it could be at that church. Two people with one last name are left alone.
create or replace function library.tidy() returns void language sql set search_path = library, pg_catalog as $$
  with n as (select place, person, count(*) c, lower(regexp_replace(person,'^.* ','')) last, lower(split_part(person,' ',1)) first, position(' ' in person)=0 alone from items where person<>'' and place<>'' and person !~* ' (and|&) ' group by 1,2),
  pairs as (select a.place, a.person bad, b.person good, b.c from n a join n b on a.place=b.place and a.person<>b.person and not b.alone and a.last=b.last
    where (a.alone) or (not a.alone and b.c>=a.c and length(a.first)>=3 and length(b.first)>length(a.first) and b.first like a.first||'%')),
  sure as (select place, bad, min(good) good from pairs group by 1,2 having count(*)=1)
  update items i set person=s.good from sure s where i.place=s.place and i.person=s.bad and not i.edited $$;
revoke all on function library.tidy() from public, anon, authenticated;
create or replace function public.library_api(p_key text, p_op text, p jsonb default '{}') returns jsonb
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
        link=case when items.link='' then excluded.link else items.link end, person=case when items.edited or items.state<>'listed' then items.person else excluded.person end, place=case when items.place='' and not items.edited then excluded.place else items.place end;
    perform tidy(); perform tidy(); return jsonb_build_object('ok',true);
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
