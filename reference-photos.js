// Sharper 300px-per-tile product photo references prepared from five owner screenshots.
// Each sheet has four columns and three rows, retaining the screenshot product order.
// The original photo files may be uploaded later; owner photos take precedence.
const screenshotRows={
  5:["Cow Milk","Buffalo Milk","Ghee","Paneer",
     "Curd","Honey","Groundnut Oil","Sunflower Oil",
     "Spinach","Amaranthus","Coriander Leaves","Mint Leaves"],
  6:["Fenugreek Leaves","Gongura","Tomato","Brinjal",
     "Lady's Finger","Green Chilli","Bottle Gourd","Ridge Gourd",
     "Bitter Gourd","Snake Gourd","Pumpkin","Cucumber"],
  7:["Drumstick","Beans","Cluster Beans","Broad Beans",
     "Carrot","Beetroot","Radish","Cabbage",
     "Cauliflower","Capsicum","Turmeric Powder","Red Chilli Powder"],
  8:["Coriander Powder","Garam Masala","Sambar Masala","Toor Dal",
     "Moong Dal","Whole Moong","Urad Dal","Whole Urad",
     "Chana Dal","Black-Eyed Beans","Chickpeas","Black Chickpeas"],
  9:["Horse Gram","Field Beans","Dried Green Peas","Tomato Pickle",
     "Mango Pickle","Lemon Pickle","Chicken Pickle","Chicken",
     "Country Chicken","Mutton","Fish","Eggs"]
};
const photos=new Map();
for(const [sheet,products] of Object.entries(screenshotRows)){
 for(let i=0;i<products.length;i++)photos.set(products[i].trim().toLowerCase(),{
  src:"./assets/reference-products-"+sheet+"-hd.webp",
  index:i,
  sheet:Number(sheet),
  x:100*(i%4)/3,
  y:100*Math.floor(i/4)/2
 });
}
export function referencePhoto(name){const key=String(name||"").trim().toLowerCase();return photos.get(key==="live chicken"?"country chicken":key)||null;}
export const referencePhotoCount=photos.size;
