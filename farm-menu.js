// Final farm-menu reference specification, matched to the owner's sample screenshots.
// Database category IDs are grouped for the storefront; the existing DB schema remains unchanged.
// Product names document the extended menu. Newly added products in these DB categories
// automatically belong to their correct menu group.
export const FARM_MENU_GROUPS = Object.freeze([
  {
    "id": "milk",
    "label": "Milk",
    "te": "పాలు",
    "hi": "दूध",
    "categoryIds": [
      1,
      2
    ],
    "productNames": [
      "Cow Milk",
      "Buffalo Milk"
    ]
  },
  {
    "id": "dairy",
    "label": "Dairy & Honey",
    "te": "పాల ఉత్పత్తులు & తేనె",
    "hi": "डेयरी और शहद",
    "categoryIds": [
      3,
      4,
      5,
      6
    ],
    "productNames": [
      "Ghee",
      "Paneer",
      "Curd",
      "Honey"
    ]
  },
  {
    "id": "oils",
    "label": "Cold-pressed Oils",
    "te": "గానుగ నూనెలు",
    "hi": "कोल्ड-प्रेस्ड तेल",
    "categoryIds": [
      7
    ],
    "productNames": [
      "Groundnut Oil",
      "Sunflower Oil"
    ]
  },
  {
    "id": "vegetables",
    "label": "Vegetables",
    "te": "కూరగాయలు",
    "hi": "सब्ज़ियाँ",
    "categoryIds": [
      8
    ],
    "productNames": [
      "Spinach",
      "Amaranthus",
      "Coriander Leaves",
      "Mint Leaves",
      "Fenugreek Leaves",
      "Gongura",
      "Tomato",
      "Brinjal",
      "Lady's Finger",
      "Green Chilli",
      "Bottle Gourd",
      "Ridge Gourd",
      "Bitter Gourd",
      "Snake Gourd",
      "Pumpkin",
      "Cucumber",
      "Drumstick",
      "Beans",
      "Cluster Beans",
      "Broad Beans",
      "Carrot",
      "Beetroot",
      "Radish",
      "Cabbage",
      "Cauliflower",
      "Capsicum"
    ]
  },
  {
    "id": "spices",
    "label": "Spices & Masalas",
    "te": "పొడులు & మసాలాలు",
    "hi": "मसाले",
    "categoryIds": [
      9
    ],
    "productNames": [
      "Turmeric Powder",
      "Red Chilli Powder",
      "Coriander Powder",
      "Garam Masala",
      "Sambar Masala",
      "Bay Leaves (Bagara Leaves)",
      "Green Cardamom (Elaichi)",
      "Cloves",
      "Cinnamon Sticks",
      "Black Pepper",
      "Cumin Seeds",
      "Coriander Seeds",
      "Fenugreek Seeds",
      "Mustard Seeds",
      "Star Anise",
      "Fennel Seeds",
      "Dried Red Chillies",
      "Nutmeg",
      "Mace",
      "Ajwain (Carom Seeds)",
      "Cumin Powder",
      "Biryani Masala"
    ]
  },
  {
    "id": "dals",
    "label": "Dals & Beans",
    "te": "పప్పులు & గింజలు",
    "hi": "दालें और बीन्स",
    "categoryIds": [
      10
    ],
    "productNames": [
      "Toor Dal",
      "Moong Dal",
      "Whole Moong",
      "Urad Dal",
      "Whole Urad",
      "Chana Dal",
      "Black-Eyed Beans",
      "Chickpeas",
      "Black Chickpeas",
      "Horse Gram",
      "Field Beans",
      "Dried Green Peas"
    ]
  },
  {
    "id": "pickles",
    "label": "Pickles",
    "te": "పచ్చళ్లు",
    "hi": "अचार",
    "categoryIds": [
      11
    ],
    "productNames": [
      "Tomato Pickle",
      "Mango Pickle",
      "Lemon Pickle",
      "Chicken Pickle",
      "Chinthakaya Pachadi",
      "Gongura Pachadi",
      "Pandu Mirchi Pachadi",
      "Usirikaya Pachadi"
    ]
  },
  {
    "id": "meat",
    "label": "Meat, Fish & Eggs",
    "te": "మాంసం, చేపలు & గుడ్లు",
    "hi": "मांस, मछली और अंडे",
    "categoryIds": [
      12,
      13,
      14,
      15
    ],
    "productNames": [
      "Chicken",
      "Country Chicken",
      "Live Chicken",
      "Mutton",
      "Fish",
      "Eggs"
    ]
  }
]);
export const FARM_MENU_OTHER = Object.freeze({id:"other",label:"Other Products",te:"ఇతర ఉత్పత్తులు",hi:"अन्य उत्पाद",categoryIds:[]});
export const FARM_MENU_ALL = Object.freeze({id:"all",label:"All products",te:"అన్ని ఉత్పత్తులు",hi:"सभी उत्पाद",categoryIds:[]});
const assignedIds=new Set(FARM_MENU_GROUPS.flatMap(group=>group.categoryIds));
export function getMenuGroups(products=[]){
  const active=products.filter(p=>p.active);
  const hasOther=active.some(p=>!assignedIds.has(Number(p.category_id)));
  return [FARM_MENU_ALL,...FARM_MENU_GROUPS,...(hasOther?[FARM_MENU_OTHER]:[])];
}
export function menuLabel(group,language="en"){
  return language==="te"?group.te:language==="hi"?group.hi:group.label;
}
export function matchesMenu(product,selected="all"){
  if(selected==="all")return true;
  if(selected==="other")return !assignedIds.has(Number(product.category_id));
  const group=FARM_MENU_GROUPS.find(g=>g.id===selected);
  return !!group&&group.categoryIds.includes(Number(product.category_id));
}
function searchKey(s){
 return String(s??"").normalize("NFC").toLowerCase().replace(/[\u200b-\u200d\s().,\-/]+/gu,"");
}
const searchAliases=[
 [/\bspinach\b/i,"palakura paalakura పాలకూర"],[/\bbrinjal\b/i,"vankaya vankaaya వంకాయ"],
 [/lady.s finger/i,"bendakaya bendakaaya బెండకాయ okra bhindi"],[/\bbottle gourd\b/i,"sorakaya anapakaya సొరకాయ"],
 [/\bridge gourd\b/i,"beerakaya birakaya బీరకాయ"],[/\bbitter gourd\b/i,"kakarakaya కాకరకాయ"],
 [/\bdrumstick\b/i,"munakkaya munagakaya మునగకాయ"],[/\bamaranthus\b/i,"thotakura totakura తోటకూర"],
 [/\bgroundnut oil\b/i,"palli noone verusenaga nune పల్లి నూనె"],[/\bhoney\b/i,"tene thene తేనె"],
 [/\btoor dal\b/i,"kandipappu కందిపప్పు"],[/\bmoong dal\b/i,"pesarapappu పెసరపప్పు"],
 [/\burad dal\b/i,"minapappu minappappu మినపప్పు"],[/\bchana dal\b/i,"senagapappu శనగపప్పు"],
 [/\bcumin\b/i,"jeera jilakarra jeelakarra జీలకర్ర"],[/\bcinnamon\b/i,"dalchina chekka dalchini దాల్చిన చెక్క"],
 [/\bmustard seeds\b/i,"aavalu avulu ఆవాలు"],[/\bcoriander leaves\b/i,"kothimeera కొత్తిమీర"],
 [/\bfenugreek seeds\b/i,"menthulu మెంతులు"],[/\bfenugreek leaves\b/i,"menthikura మెంతికూర"],
 [/\bcarom seeds\b/i,"vamu vaamu వాము"],[/\bcountry chicken\b/i,"natu kodi naatu kodi నాటు కోడి"],
 [/cardamom|elaichi/i,"elaichi ilachi elachi ilaychi ilaichi ఇలాచి యాలకులు ఇలాయిచి"],
 [/bay leaves|bagara leaves/i,"tej patta baghara bagara బగారా ఆకు బిర్యానీ ఆకు తేజపత్రి"],
 [/\bmilk\b/i,"paalu palu పాలు"],[/\bcurd\b/i,"perugu పెరుగు"],[/\bghee\b/i,"neyyi నెయ్యి"],
 [/\beggs?\b/i,"guddu గుడ్డు గుడ్లు"],[/\bcloves?\b/i,"lavangalu లవంగాలు"],
 [/\bpepper\b/i,"miriyalu మిరియాలు"],[/\bturmeric\b/i,"pasupu పసుపు"],
 [/\bpickle\b/i,"pachadi పచ్చడి"],[/\bbanana/i,"arati అరటి"]
];
export function matchesSearch(product,query=""){
 const term=searchKey(query);
 if(!term)return !String(query).trim();
 const group=FARM_MENU_GROUPS.find(g=>g.categoryIds.includes(Number(product.category_id)));
 return [product.name_en,product.name_te,group?.label,group?.te,group?.hi].some(v=>searchKey(v).includes(term))||
  searchAliases.some(([match,words])=>match.test(product.name_en||"")&&searchKey(words).includes(term));
}
