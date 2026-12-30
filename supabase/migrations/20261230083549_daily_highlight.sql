-- Single small homepage card. Image contents are private unless their slot is active.
-- Store two bounded, re-encoded images in the same transaction as their selection.
create table app_private.highlight_card(
 id smallint primary key check(id=1), revision uuid not null default gen_random_uuid(),
 mode text not null default 'milk' check(mode in ('milk','quote','image','hidden')),
 images jsonb not null default '{}' check(jsonb_typeof(images)='object' and octet_length(images::text)<570000)
);
alter table app_private.highlight_card enable row level security;
revoke all on app_private.highlight_card from public,anon,authenticated;
create policy highlight_internal on app_private.highlight_card for all to postgres using(true) with check(true);
insert into app_private.highlight_card(id) values(1);

create function app_private.daily_highlight() returns jsonb language sql stable security definer set search_path='' as $$
 select case when mode in ('quote','image') and images->mode is null then '{"mode":"hidden"}'::jsonb
  else jsonb_build_object('mode',mode)||coalesce(images->mode,'{}'::jsonb) end
 from app_private.highlight_card where id=1
$$;
create function public.daily_highlight() returns jsonb language sql stable security invoker set search_path='' as $$
 select app_private.daily_highlight()
$$;
revoke all on function app_private.daily_highlight(),public.daily_highlight() from public;
grant execute on function app_private.daily_highlight(),public.daily_highlight() to anon,authenticated;

create function app_private.owner_highlight(op text, expected uuid, slot text, item jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare
 card app_private.highlight_card; raw bytea; w int; h int; field text; body text; pos int:=2; size_ int;
begin
 perform app_private.owner_only();
 select * into strict card from app_private.highlight_card where id=1 for update;
 if op='read' then return to_jsonb(card);end if;
 if expected is distinct from card.revision then raise exception 'Another device changed the card. Reload before saving.';end if;
 if op='show' and slot in ('milk','hidden') then card.mode:=slot;
 elsif op='show' and slot in ('quote','image') then
  if jsonb_typeof(item) is distinct from 'object' or octet_length(item::text)>280000 or
    (item-'src'-'alt'-'en'-'te')<>'{}'::jsonb then raise exception 'Choose an image and add a description.';end if;
  foreach field in array array['alt','en','te'] loop
   if jsonb_typeof(item->field) is distinct from 'string' or length(item->>field)>(case when field='alt' then 160 else 80 end)
     or (field='alt' and trim(item->>field)='') then raise exception 'Review image description and captions.';end if;
   if (item->>field) ~* '(100[[:space:]]*%[[:space:]]*(organic|pure)|no[[:space:]]+chemicals|chemical[ -]?free|cures?[[:space:]]+|100[[:space:]]*%[[:space:]]*(సేంద్రీయ|స్వచ్ఛమైన))' then
    raise exception 'Remove unsupported claims before publishing.';end if;
  end loop;
  body:=item->>'src';
  if body is null or body !~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+=*$' then raise exception 'Use a valid image.';end if;
  raw:=decode(substr(body,24),'base64');
  -- Only the still JPEG produced by the editor. Bound bytes and the frame dimensions.
  if length(raw) not between 32 and 204800 or substring(raw from 1 for 2)<>'\xffd8'::bytea
   or substring(raw from length(raw)-1 for 2)<>'\xffd9'::bytea then raise exception 'Invalid image.';end if;
  while pos+9<length(raw) and get_byte(raw,pos)=255 loop
   size_:=get_byte(raw,pos+2)*256+get_byte(raw,pos+3);
   exit when size_<2 or pos+size_+2>length(raw);
   if get_byte(raw,pos+1) in (192,194) and size_>=11 then
    h:=get_byte(raw,pos+5)*256+get_byte(raw,pos+6);
    w:=get_byte(raw,pos+7)*256+get_byte(raw,pos+8);
    exit;
   end if;
   pos:=pos+2+size_;
  end loop;
  if w is null or w not between 1 and 1000 or h not between 1 and 1000 then raise exception 'Invalid image size.';end if;
  card.images:=jsonb_set(card.images,array[slot],item);card.mode:=slot;
 elsif op='remove' and slot in ('quote','image') then
  card.images:=card.images-slot;
  if card.mode=slot then card.mode:='hidden';end if;
 else raise exception 'Invalid card action.';end if;
 update app_private.highlight_card set mode=card.mode,images=card.images,revision=gen_random_uuid()
 where id=1 returning * into card;
 return to_jsonb(card);
end $$;
create function public.owner_highlight(op text, expected uuid default null, slot text default null, item jsonb default null)
 returns jsonb language sql security invoker set search_path='' as $$select app_private.owner_highlight(op,expected,slot,item)$$;
revoke all on function app_private.owner_highlight(text,uuid,text,jsonb),public.owner_highlight(text,uuid,text,jsonb) from public,anon;
grant execute on function app_private.owner_highlight(text,uuid,text,jsonb),public.owner_highlight(text,uuid,text,jsonb) to authenticated;
