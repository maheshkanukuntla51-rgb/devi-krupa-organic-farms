// Standalone illustrative village-themed WebP photographs.
// Original owner-uploaded photos take precedence in the live storefront.
const FILES=Object.freeze({
  "usirikaya pachadi": "usirikaya-pachadi.webp",
  "pandu mirchi pachadi": "pandu-mirchi-pachadi.webp",
  "gongura pachadi": "gongura-pachadi.webp",
  "chinthakaya pachadi": "chinthakaya-pachadi.webp",
  "cow milk": "cow-milk.webp",
  "buffalo milk": "buffalo-milk.webp",
  "ghee": "ghee.webp",
  "paneer": "paneer.webp",
  "curd": "curd.webp",
  "honey": "honey.webp",
  "groundnut oil": "groundnut-oil.webp",
  "sunflower oil": "sunflower-oil.webp",
  "spinach": "spinach.webp",
  "amaranthus": "amaranthus.webp",
  "coriander leaves": "coriander-leaves.webp",
  "mint leaves": "mint-leaves.webp",
  "fenugreek leaves": "fenugreek-leaves.webp",
  "gongura": "gongura.webp",
  "tomato": "tomato.webp",
  "brinjal": "brinjal.webp",
  "lady's finger": "ladys-finger.webp",
  "green chilli": "green-chilli.webp",
  "bottle gourd": "bottle-gourd.webp",
  "ridge gourd": "ridge-gourd.webp",
  "bitter gourd": "bitter-gourd.webp",
  "snake gourd": "snake-gourd.webp",
  "pumpkin": "pumpkin.webp",
  "cucumber": "cucumber.webp",
  "drumstick": "drumstick.webp",
  "beans": "beans.webp",
  "cluster beans": "cluster-beans.webp",
  "broad beans": "broad-beans.webp",
  "carrot": "carrot.webp",
  "beetroot": "beetroot.webp",
  "radish": "radish.webp",
  "cabbage": "cabbage.webp",
  "cauliflower": "cauliflower.webp",
  "capsicum": "capsicum.webp",
  "turmeric powder": "turmeric-powder.webp",
  "red chilli powder": "red-chilli-powder.webp",
  "coriander powder": "coriander-powder.webp",
  "garam masala": "garam-masala.webp",
  "sambar masala": "sambar-masala.webp",
  "toor dal": "toor-dal.webp",
  "moong dal": "moong-dal.webp",
  "whole moong": "whole-moong.webp",
  "urad dal": "urad-dal.webp",
  "whole urad": "whole-urad.webp",
  "chana dal": "chana-dal.webp",
  "black-eyed beans": "black-eyed-beans.webp",
  "chickpeas": "chickpeas.webp",
  "black chickpeas": "black-chickpeas.webp",
  "horse gram": "horse-gram.webp",
  "field beans": "field-beans.webp",
  "dried green peas": "dried-green-peas.webp",
  "tomato pickle": "tomato-pickle.webp",
  "mango pickle": "mango-pickle.webp",
  "lemon pickle": "lemon-pickle.webp",
  "chicken pickle": "chicken-pickle.webp",
  "chicken": "chicken.webp",
  "country chicken": "country-chicken.webp",
  "live chicken": "live-chicken.webp",
  "mutton": "mutton.webp",
  "fish": "fish.webp",
  "bay leaves (bagara leaves)": "bay-leaves.webp",
  "green cardamom (elaichi)": "green-cardamom.webp",
  "cloves": "cloves.webp",
  "cinnamon sticks": "cinnamon.webp",
  "black pepper": "black-pepper.webp",
  "cumin seeds": "cumin-seeds.webp",
  "coriander seeds": "coriander-seeds.webp",
  "fenugreek seeds": "fenugreek-seeds.webp",
  "mustard seeds": "mustard-seeds.webp",
  "star anise": "star-anise.webp",
  "fennel seeds": "fennel-seeds.webp",
  "dried red chillies": "dried-chillies.webp",
  "nutmeg": "nutmeg.webp",
  "mace": "mace.webp",
  "ajwain (carom seeds)": "ajwain.webp",
  "cumin powder": "cumin-powder.webp",
  "biryani masala": "biryani-masala.webp",
  "eggs": "eggs.webp"
});
// Positive list only. Originals are never overwritten or decorated.
const previews=new Set(`cow-milk buffalo-milk groundnut-oil sunflower-oil
ghee honey curd paneer
chinthakaya-pachadi gongura-pachadi pandu-mirchi-pachadi usirikaya-pachadi
mango-pickle tomato-pickle lemon-pickle
turmeric-powder red-chilli-powder coriander-powder garam-masala sambar-masala biryani-masala
toor-dal moong-dal urad-dal whole-moong whole-urad chana-dal
black-eyed-beans chickpeas black-chickpeas horse-gram field-beans dried-green-peas
bay-leaves green-cardamom cloves cinnamon black-pepper cumin-seeds
coriander-seeds fenugreek-seeds mustard-seeds star-anise fennel-seeds dried-chillies
nutmeg mace ajwain cumin-powder`.split(/\s+/).map(s=>s+".webp"));
let packaged=false;
export function setPackaging(settings){packaged=settings?.product_logos_enabled===true;}
export function photoFor(name,preview=false){
 const key=String(name||"").trim().toLowerCase();
 if(!Object.prototype.hasOwnProperty.call(FILES,key))return null;
 const file=FILES[key];
 return (preview===true&&previews.has(file)?"./assets/packaging/":"./assets/village-products/")+file;
}
export function villagePhoto(name){return photoFor(name,packaged);}
export const packagingNames=Object.freeze(Object.keys(FILES).filter(n=>previews.has(FILES[n])));
export const villagePhotoCount=Object.keys(FILES).length;

// Shared check for new catalogue text, bottle proofs and status graphics.
export function checkProductText(...fields){
 for(const field of fields){
  const value=String(field??"").normalize("NFKC").replace(/[\u200b-\u200d\ufeff]/g,"");
  if(/100\s*(?:%|per\s*cent)[\s-]*organic|no[\s-]+chemicals?\b|chemical[s]?[\s-]*free|(?:100\s*%|నూటికి నూరు శాతం)\s*సేంద్రీయ|రసాయనాలు లేవు/i.test(value))
   throw Error("Remove the unsupported product claim before continuing.");
 }
}
