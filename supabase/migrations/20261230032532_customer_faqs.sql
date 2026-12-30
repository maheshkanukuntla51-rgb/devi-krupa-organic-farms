-- The unpublished prototype's switch now controls the separately reviewed photo set.
alter table public.settings alter column product_logos_enabled set default false;
update public.settings set product_logos_enabled=false where id=1 and product_logos_enabled;

-- The editor has a working copy. Visibility never publishes drafts.
create table app_private.faq_workspace(
 id smallint primary key check(id=1),revision uuid not null default gen_random_uuid(),
 enabled boolean not null default true, draft jsonb not null, published jsonb not null
);
alter table app_private.faq_workspace enable row level security;
revoke all on app_private.faq_workspace from public,anon,authenticated;
create policy faq_internal on app_private.faq_workspace for all to postgres using(true) with check(true);
with seed as (select $content$[
 {
  "group": "start",
  "q": "Can I order today?",
  "a": "Check the shop status above. During pre-launch, you can browse and save your interests. Registration does not place an order or reserve stock.",
  "qt": "ఈ రోజు ఆర్డర్ చేయవచ్చా?",
  "at": "పైన దుకాణం స్థితి చూడండి. అమ్మకాలు మొదలయ్యే ముందు ఉత్పత్తులను చూసి మీకు కావాల్సినవి నమోదు చేసుకోవచ్చు. నమోదు చేసినంత మాత్రాన ఆర్డర్ లేదా నిల్వ ఖరారు కాదు.",
  "show": true
 },
 {
  "group": "start",
  "q": "How do I register?",
  "a": "Select Register, enter your contact details, delivery address and Google Maps link, then follow the email confirmation instructions. Check your spam folder if the email is missing.",
  "qt": "నమోదు ఎలా చేసుకోవాలి?",
  "at": "నమోదు ఎంపికను నొక్కండి. మీ సంప్రదింపు వివరాలు, డెలివరీ చిరునామా, గూగుల్ మ్యాప్స్ లింక్ నమోదు చేయండి. ఈమెయిల్‌లోని సూచనలు పాటించండి. ఈమెయిల్ రాకపోతే స్పామ్ ఫోల్డర్ చూడండి.",
  "show": true
 },
 {
  "group": "farm",
  "q": "Are all products certified organic?",
  "a": "Certification varies by product. Look for a current certificate for that specific item. The farm name alone does not establish certification.",
  "qt": "అన్ని ఉత్పత్తులకు సేంద్రీయ ధృవీకరణ ఉందా?",
  "at": "ధృవీకరణ ఉత్పత్తిని బట్టి మారుతుంది. ఆ ఉత్పత్తికి చెల్లుబాటయ్యే ధృవపత్రం చూడండి. ఫారం పేరు ఒక్కటే ధృవీకరణకు ఆధారం కాదు.",
  "show": true
 },
 {
  "group": "farm",
  "q": "What does the milk test reading mean?",
  "a": "A lactometer measures milk density. Check the date of the reading when it is shown. Density alone cannot establish purity or food safety.",
  "qt": "పాల పరీక్షలో చూపే రీడింగ్ అంటే ఏమిటి?",
  "at": "లాక్టోమీటర్ పాల సాంద్రతను కొలుస్తుంది. రీడింగ్ కనిపిస్తే పరీక్ష తేదీ చూడండి. సాంద్రత ఒక్కటే పాల స్వచ్ఛతను లేదా భద్రతను నిర్ధారించదు.",
  "show": true
 },
 {
  "group": "farm",
  "q": "Why is a pack size or price missing?",
  "a": "The catalogue shows available pack options as the farm confirms them. If a size or price is missing, ask the farm before planning an order.",
  "qt": "ప్యాక్ పరిమాణం లేదా ధర ఎందుకు కనిపించడం లేదు?",
  "at": "ఫారం ఖరారు చేసిన ప్యాక్ వివరాలు జాబితాలో కనిపిస్తాయి. కావాల్సిన పరిమాణం లేదా ధర కనిపించకపోతే ఆర్డర్ చేసే ముందు ఫారాన్ని సంప్రదించండి.",
  "show": true
 },
 {
  "group": "farm",
  "q": "Will my order look like the photos?",
  "a": "Photos illustrate the product and possible packaging. Check the pack size and confirm the container, ingredients and any allergens with the farm before ordering.",
  "qt": "ఉత్పత్తి ఫోటోలో ఉన్నట్లే వస్తుందా?",
  "at": "ఫోటోలు ఉత్పత్తి, ప్యాకింగ్ ఎలా ఉండవచ్చో చూపిస్తాయి. ఆర్డర్ చేసే ముందు పరిమాణం, ప్యాకింగ్, పదార్థాలు, అలెర్జీ కలిగించే పదార్థాల వివరాలు ఫారాన్ని అడగండి.",
  "show": true
 },
 {
  "group": "delivery",
  "q": "Do you deliver to my area in Mancherial?",
  "a": "Use the delivery area check with your address and PIN code. If your locality is outside the route, join the waiting list when offered. A waiting list entry does not guarantee delivery.",
  "qt": "మంచిర్యాలలో మా ప్రాంతానికి డెలివరీ ఉందా?",
  "at": "మీ చిరునామా, పిన్‌కోడ్‌తో డెలివరీ ప్రాంతాన్ని తనిఖీ చేయండి. మీ ప్రాంతం మార్గంలో లేకపోతే అవకాశం ఉన్నప్పుడు వేచి ఉండే జాబితాలో చేరండి. జాబితాలో చేరడం డెలివరీకి హామీ కాదు.",
  "show": true
 },
 {
  "group": "delivery",
  "q": "When will my delivery arrive and what will it cost?",
  "a": "Check the available time slots and itemised charges before you confirm. If no time or fee is shown, contact the farm to check your route. A missing fee does not mean free delivery.",
  "qt": "డెలివరీ ఎప్పుడు వస్తుంది? రుసుము ఎంత?",
  "at": "ఖరారు చేసే ముందు అందుబాటులో ఉన్న సమయాలు, రుసుముల వివరాలు చూడండి. అవి కనిపించకపోతే ఫారాన్ని సంప్రదించండి. రుసుము కనిపించకపోతే ఉచిత డెలివరీ అని భావించవద్దు.",
  "show": true
 },
 {
  "group": "plans",
  "q": "How do the 7-day trial and 30-day plan work?",
  "a": "When available, the paid trial runs for seven days and ends automatically. Choose the 30-day plan separately to continue. Review the price, dates and any offers before confirming.",
  "qt": "ఏడు రోజుల ట్రయల్, 30 రోజుల పథకం ఎలా పనిచేస్తాయి?",
  "at": "అందుబాటులో ఉన్నప్పుడు రుసుముతో కూడిన ట్రయల్ ఏడు రోజులకు ముగుస్తుంది. కొనసాగించడానికి 30 రోజుల పథకాన్ని విడిగా ఎంచుకోండి. ఖరారు చేసే ముందు ధర, తేదీలు, ఆఫర్లు చూడండి.",
  "show": true
 },
 {
  "group": "plans",
  "q": "Can I skip a delivery or pause my plan?",
  "a": "Open your active plan in My Account. Choose an available skip or pause option before the displayed cutoff. Check the revised schedule and any credit. Contact the farm if the date is locked.",
  "qt": "ఒక రోజు డెలివరీ మానేయవచ్చా లేదా పథకాన్ని ఆపవచ్చా?",
  "at": "నా ఖాతాలో మీ పథకం తెరవండి. గడువులోగా అందుబాటులో ఉన్న తేదీని దాటవేయండి లేదా పథకాన్ని తాత్కాలికంగా ఆపండి. కొత్త షెడ్యూల్, క్రెడిట్ వివరాలు చూడండి. తేదీ మార్చలేకపోతే ఫారాన్ని సంప్రదించండి.",
  "show": true
 },
 {
  "group": "pay",
  "q": "How do I pay safely?",
  "a": "Use only the payment methods shown for a confirmed order in your account. Pre-launch registration is free. Never share a UPI PIN, password or one-time code.",
  "qt": "సురక్షితంగా ఎలా చెల్లించాలి?",
  "at": "మీ ఖాతాలో ఖరారైన ఆర్డర్‌కు చూపిన చెల్లింపు పద్ధతులనే వాడండి. ప్రారంభానికి ముందు నమోదు ఉచితం. యూపీఐ పిన్, పాస్‌వర్డ్ లేదా ఓటీపీ ఎవరికీ చెప్పవద్దు.",
  "show": true
 },
 {
  "group": "pay",
  "q": "Will GST be added?",
  "a": "There is no GST charge for registering your interest. For a purchase, review the applicable taxes and the full total before confirming. Ask the farm about invoice requirements.",
  "qt": "జీఎస్‌టీ అదనంగా చెల్లించాలా?",
  "at": "మీ ఆసక్తిని నమోదు చేసుకోవడానికి జీఎస్‌టీ లేదు. కొనుగోలు చేసేటప్పుడు ఖరారు చేసే ముందు వర్తించే పన్నులు, మొత్తం చూడండి. బిల్లు వివరాలకు ఫారాన్ని సంప్రదించండి.",
  "show": true
 },
 {
  "group": "help",
  "q": "How do I request a cancellation, replacement or refund?",
  "a": "Open the order in My Account and check the options and deadlines. Report a quality issue promptly with the order number and a photo if available. The farm reviews each request before confirming a remedy.",
  "qt": "రద్దు, మార్పిడి లేదా డబ్బు వాపసు ఎలా కోరాలి?",
  "at": "నా ఖాతాలో ఆర్డర్ తెరిచి అందుబాటులో ఉన్న ఎంపికలు, గడువు చూడండి. నాణ్యత సమస్య ఉంటే వెంటనే ఆర్డర్ నంబర్‌తో, వీలైతే ఫోటోతో తెలియజేయండి. ఫారం పరిశీలించి పరిష్కారాన్ని తెలియజేస్తుంది.",
  "show": true
 },
 {
  "group": "help",
  "q": "How can I contact the farm?",
  "a": "Use the Contact section below for the current phone number and email. For an existing order, include the order number so the team can find it.",
  "qt": "ఫారాన్ని ఎలా సంప్రదించాలి?",
  "at": "కింద సంప్రదింపు విభాగంలో ప్రస్తుత ఫోన్ నంబర్, ఈమెయిల్ చూడండి. ఆర్డర్ గురించి అడిగేటప్పుడు ఆర్డర్ నంబర్ తెలియజేయండి.",
  "show": true
 }
]$content$::jsonb as rows)
insert into app_private.faq_workspace(id,draft,published) select 1,rows,rows from seed;

create function app_private.customer_faq() returns jsonb language sql stable security definer set search_path='' as $$
 select case when enabled then published else '[]'::jsonb end from app_private.faq_workspace where id=1
$$;
create function public.customer_faq() returns jsonb language sql stable security invoker set search_path='' as $$
 select app_private.customer_faq()
$$;
revoke all on function app_private.customer_faq(),public.customer_faq() from public;
grant execute on function app_private.customer_faq(),public.customer_faq() to anon,authenticated;

create function app_private.owner_faq(op text,expected uuid,items jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare work app_private.faq_workspace; entry jsonb; key text;
begin
 perform app_private.owner_only();
 select * into strict work from app_private.faq_workspace where id=1 for update;
 if op='read' then return to_jsonb(work);end if;
 if expected is distinct from work.revision then raise exception 'FAQ changed on another device. Reload first.';end if;
 if op in ('save','publish') then
  if jsonb_typeof(items) is distinct from 'array' or jsonb_array_length(items)>60 then raise exception 'Use up to 60 FAQs.';end if;
  for entry in select value from jsonb_array_elements(items) loop
   if jsonb_typeof(entry) is distinct from 'object' or entry-array['group','q','a','qt','at','show'] <> '{}'::jsonb
    or jsonb_typeof(entry->'show') is distinct from 'boolean' or coalesce(entry->>'group','') not in ('start','farm','delivery','plans','pay','help')
    then raise exception 'Check the FAQ fields.';end if;
   foreach key in array array['q','a','qt','at'] loop
    if jsonb_typeof(entry->key) is distinct from 'string' or length(entry->>key) > (case when key in ('q','qt') then 160 else 1000 end)
     or (op='publish' and (entry->>'show')::boolean and (entry->>key) !~ '[^[:space:]]')
     then raise exception 'Complete both languages for each visible FAQ.';end if;
    if (entry->>key) ~* '(100[[:space:]]*%[[:space:]]*organic|no[[:space:]]+chemicals|chemical[- ]free)' then raise exception 'Remove unsupported claims.';end if;
   end loop;
  end loop;
  work.draft:=items;
  if op='publish' then
   select coalesce(jsonb_agg(value order by ord),'[]'::jsonb) into work.published from jsonb_array_elements(items) with ordinality t(value,ord) where (value->>'show')::boolean;
  end if;
 elsif op in ('hide','show') then work.enabled:=op='show';
 else raise exception 'Unknown FAQ action.';end if;
 update app_private.faq_workspace set draft=work.draft,published=work.published,enabled=work.enabled,revision=gen_random_uuid() where id=1 returning * into work;
 return to_jsonb(work);
end $$;
create function public.owner_faq(op text,expected uuid default null,items jsonb default null) returns jsonb language sql security invoker set search_path='' as $$
 select app_private.owner_faq(op,expected,items)
$$;
revoke all on function app_private.owner_faq(text,uuid,jsonb),public.owner_faq(text,uuid,jsonb) from public,anon;
grant execute on function app_private.owner_faq(text,uuid,jsonb),public.owner_faq(text,uuid,jsonb) to authenticated;
