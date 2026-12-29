// Use database categories as the source of truth, including categories added later.
const names={
 "cow-milk":["cow-milk","Cow Milk","ఆవు పాలు","गाय का दूध"],
 "buffalo-milk":["buffalo-milk","Buffalo Milk","గేదె పాలు","भैंस का दूध"],
 ghee:["ghee","Ghee","నెయ్యి","घी"],paneer:["paneer","Paneer","పనీర్","पनीर"],curd:["curd","Curd","పెరుగు","दही"],
 honey:["honey","Honey","తేనె","शहद"],"natural-oils":["oils","Cold-pressed Oils","సహజ నూనెలు","तेल"],
 "fresh-vegetables":["vegetables","Fresh Vegetables","తాజా కూరగాయలు","ताज़ी सब्ज़ियाँ"],
 powders:["spices","Spices & Masalas","సుగంధ ద్రవ్యాలు & మసాలాలు","मसाले"],
 "dals-pulses":["dals","Dals & Pulses","పప్పులు","दालें"],pickles:["pickles","Pickles","పచ్చళ్లు","अचार"],
 eggs:["eggs","Eggs","గుడ్లు","अंडे"],fish:["fish","Fish","చేపలు","मछली"],
 "country-chicken":["chicken","Chicken","కోడి మాంసం","चिकन"],mutton:["mutton","Mutton","మటన్","मटन"]
};
export function sectionsFor(catalog,prefs={}){
 const defaults=catalog.categories.slice().sort((a,b)=>a.sort_order-b.sort_order);
 const spice=defaults.find(c=>c.slug==="powders");
 const meat=defaults.find(c=>["eggs","fish","country-chicken","mutton"].includes(c.slug));
 if(spice&&meat){
  defaults.splice(defaults.indexOf(spice),1);
  defaults.splice(defaults.indexOf(meat),0,spice);
 }
 const ids=prefs.sections?.map(s=>s.id)||[];
 const order=id=>ids.includes(id)?ids.indexOf(id):Infinity;
 return defaults.sort((a,b)=>order(a.id)-order(b.id)).map(c=>{
  const override=prefs.sections?.find(s=>s.id===c.id),labels=Object.hasOwn(names,c.slug)?names[c.slug]:[];
  const saved=override?.items||[],rank=new Map(saved.map((x,i)=>[x,i]));
  const items=catalog.products.filter(p=>p.category_id===c.id)
   .sort((p,q)=>(rank.get(p.id)??Infinity)-(rank.get(q.id)??Infinity)).map(p=>p.id);
  const en=override?.en||labels[1]||c.name_en;
  return {id:c.id,key:labels[0]||"section-"+c.id,en,te:override?.te||labels[2]||c.name_te||en,hi:labels[3]||en,
   items,hidden:prefs.hidden_ids?.includes(c.id)??false};
 });
}
export function visibleCatalog(catalog,prefs){
 const hidden=new Set(prefs.hidden_ids||[]);
 const products=catalog.products.filter(p=>p.active&&!hidden.has(p.category_id));
 const ids=new Set(products.map(p=>p.id));
 return {categories:catalog.categories.filter(c=>!hidden.has(c.id)),products,
  variants:catalog.variants.filter(v=>ids.has(v.product_id)),dates:catalog.dates.filter(d=>ids.has(d.product_id))};
}
export function publishedCover(client,path){
 if(path==="none")return "";
 if(!/^[a-f0-9-]{36}[.](webp|jpg|png)$/.test(path||""))return "./assets/village-cover.webp";
 return client.storage.from("homepage-covers").getPublicUrl(path).data.publicUrl;
}
export async function readLayout(client){
 const r=await client.rpc("shop_layout");
 if(r.error)throw r.error;
 return r.data||{};
}
export function changePosition(rows,i,delta){
 if(i>=0&&i<rows.length&&i+delta>=0&&i+delta<rows.length)rows.splice(i+delta,0,rows.splice(i,1)[0]);
}

const families=[
 {key:"dairy",en:"Milk & Dairy Products",te:"పాలు & పాల ఉత్పత్తులు",members:["cow-milk","buffalo-milk","ghee","paneer","curd"]},
 {key:"meat",en:"Chicken, Meat & Fish",te:"చికెన్, మాంసం & చేపలు",members:["eggs","fish","chicken","mutton"]}
];
// Keep the underlying catalogue IDs and the owner’s per-product order.
export function groupedSections(catalog,prefs={}){
 const rows=sectionsFor(catalog,prefs),result=[];
 for(const row of rows){
  const rule=families.find(x=>x.members.includes(row.key));
  if(!rule){result.push({...row,ids:[row.id],aliases:[row.key]});continue;}
  if(result.some(s=>s.key===rule.key))continue;
  const parts=rows.filter(x=>rule.members.includes(x.key)),ids=parts.map(x=>x.id);
  const saved=prefs.sections?.filter(s=>ids.includes(s.id)&&s.positions)||[];
  const rank=new Map(saved.flatMap(s=>s.items.map((p,i)=>[p,s.positions[i]])));
  const items=parts.flatMap(s=>s.items).sort((a,b)=>(rank.get(a)??Infinity)-(rank.get(b)??Infinity));
  const en=saved[0]?.en||rule.en;
  result.push({key:rule.key,id:ids[0],ids,aliases:rule.members,en,te:saved[0]?.te||rule.te,hi:en,
   items,hidden:parts.every(s=>s.hidden),hiddenParts:parts.filter(s=>s.hidden).map(s=>s.id)});
 }
 return result;
}
export function expandGroups(groups,catalog){
 const category=new Map(catalog.products.map(p=>[p.id,p.category_id]));
 return groups.flatMap(s=>s.ids.map(id=>{
  const items=s.items.filter(p=>category.get(p)===id);
  return {id,en:s.en,te:s.te,items,hidden:s.hidden||!!s.hiddenParts?.includes(id),positions:items.map(pid=>s.items.indexOf(pid))};
 }));
}
