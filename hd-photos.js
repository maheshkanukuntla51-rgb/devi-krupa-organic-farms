// Sharp illustrative product photography for the first nine farm-menu items.
// Each entry references one cell in the 3x3 original generated photo sheet.
// Screenshot thumbnails remain as fallbacks for products awaiting true source photos.
const SHEET="./assets/hd-milk-dairy-oils.webp";
const ITEMS=["Cow Milk","Buffalo Milk","Ghee","Paneer","Curd","Honey","Groundnut Oil","Sunflower Oil","Spinach"];
const map=new Map(ITEMS.map((name,index)=>[name,{src:SHEET,x:(index%3)*50,y:Math.floor(index/3)*50}]));
export function hdPhoto(productName){return map.get(String(productName||""))||null;}
export const hdPhotoCount=ITEMS.length;
