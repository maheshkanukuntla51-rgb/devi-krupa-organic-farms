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
      "Chicken Pickle"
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
export function matchesSearch(product,query=""){
  const term=String(query).trim().toLocaleLowerCase();
  const group=FARM_MENU_GROUPS.find(g=>g.categoryIds.includes(Number(product.category_id)));
  return !term||[product.name_en,product.name_te,product.name_en==="Green Cardamom (Elaichi)"?"ilachi elachi ilaychi ilaichi elaichi":"",product.name_en==="Bay Leaves (Bagara Leaves)"?"tej patta baghara bagara leaves":"","",group?.label,group?.te,group?.hi].some(v=>String(v||"").toLocaleLowerCase().includes(term));
}
