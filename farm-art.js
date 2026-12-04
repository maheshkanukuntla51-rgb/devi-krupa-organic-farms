// Original, lightweight village-themed illustrations used until the owner adds real product photos.
// Data-only SVG artwork: no remote requests, tracking or paid image dependencies.
const cache=new Map();
function bottle(x,y,s=1,tint='#fff8db') {
 return '<g transform="translate('+x+' '+y+') scale('+s+')"><ellipse cx="49" cy="172" rx="48" ry="9" fill="#153727" opacity=".2"/><rect x="30" y="3" width="38" height="30" rx="7" fill="#e9e5cb" stroke="#b8a884" stroke-width="3"/><path d="M30 24 L16 49 Q10 58 10 74 V147 Q10 161 25 164 H76 Q88 161 88 147 V74 Q88 57 70 49 L68 24Z" fill="'+tint+'" stroke="#f8ffff" stroke-width="4"/><path d="M23 66 V139" fill="none" stroke="#fff" stroke-width="7" opacity=".6"/><rect x="18" y="98" width="63" height="43" rx="8" fill="#f2ecd2" stroke="#d6cda9"/><path d="M38 112 Q52 91 60 109 Q57 124 46 119Z" fill="#42794b"/><path d="M47 117 L48 129" stroke="#42794b" stroke-width="3"/><path d="M30 7 H68" stroke="#b29a70" stroke-width="5"/></g>';
}
function milkCan(x,y,s=1){
 return '<g transform="translate('+x+' '+y+') scale('+s+')"><ellipse cx="61" cy="164" rx="59" ry="9" fill="#172d22" opacity=".2"/><rect x="11" y="29" width="96" height="130" rx="14" fill="url(#steel)" stroke="#bdcdd0" stroke-width="4"/><ellipse cx="58" cy="30" rx="48" ry="13" fill="#eaf0e6" stroke="#9eafb0" stroke-width="5"/><path d="M6 54 Q-29 49 -15 97 M107 54 Q143 49 134 98" stroke="#a5b7af" stroke-width="8" fill="none"/><path d="M28 38 V143" stroke="#fff" opacity=".45" stroke-width="7"/></g>';
}
function pot(x,y,s=1,fill='#f7f2dd'){
 return '<g transform="translate('+x+' '+y+') scale('+s+')"><ellipse cx="90" cy="147" rx="90" ry="11" fill="#1b3926" opacity=".23"/><path d="M16 36 Q6 62 21 115 Q33 149 90 147 Q149 148 159 115 Q174 62 162 36Z" fill="url(#clay)" stroke="#853d2c" stroke-width="4"/><ellipse cx="89" cy="35" rx="77" ry="25" fill="#b66a3a" stroke="#8c3c23" stroke-width="5"/><ellipse cx="89" cy="29" rx="68" ry="18" fill="'+fill+'"/><path d="M37 102 Q51 90 66 102 T94 102 T124 102 T151 102" stroke="#ffe4aa" fill="none" stroke-width="4"/><circle cx="85" cy="27" r="5" fill="#4d884b"/><path d="M85 25 Q66 9 61 22 Q66 29 85 25 Q102 7 108 21 Q103 28 85 25" fill="#4d884b"/></g>';
}
function jar(x,y,s=1,fill='#e3a53d',food=false){
 let dots=food?'<circle cx="34" cy="79" r="9" fill="#477840"/><circle cx="79" cy="91" r="10" fill="#a43724"/><circle cx="54" cy="114" r="8" fill="#c45b2d"/><circle cx="81" cy="121" r="7" fill="#466f3a"/>':'';
 return '<g transform="translate('+x+' '+y+') scale('+s+')"><ellipse cx="61" cy="159" rx="58" ry="9" fill="#153929" opacity=".23"/><rect x="13" y="26" width="98" height="128" rx="14" fill="'+fill+'" stroke="#f6d88d" stroke-width="5"/><path d="M30 41 V143" stroke="#fff7cc" stroke-width="10" opacity=".36"/><rect x="7" y="14" width="110" height="23" rx="5" fill="url(#lid)" stroke="#9f712e" stroke-width="3"/><path d="M23 83 Q58 70 101 83 V127 Q58 139 23 127Z" fill="#fff4ce" opacity=".92"/><path d="M45 101 Q61 86 79 102 L65 119Z" fill="#43874e"/>'+dots+'</g>';
}
function bowl(x,y,s=1,food='#eee3c5',grains=false){
 let bits='';
 if(grains){for(let i=0;i<42;i++){let xx=18+((i*37)%122), yy=31+((i*19)%30);bits+='<ellipse cx="'+xx+'" cy="'+yy+'" rx="3.3" ry="1.4" transform="rotate('+(i*21%60-30)+' '+xx+' '+yy+')" fill="'+(i%4===0?'#a67a3b':'#fff3c8')+'"/>';}}
 return '<g transform="translate('+x+' '+y+') scale('+s+')"><ellipse cx="81" cy="121" rx="80" ry="9" fill="#2a3220" opacity=".22"/><path d="M9 40 Q14 113 80 120 Q147 111 154 40" fill="url(#terracotta)" stroke="#9c5b32" stroke-width="5"/><ellipse cx="81" cy="39" rx="75" ry="22" fill="#b67c4b" stroke="#8e4c2b" stroke-width="5"/><ellipse cx="81" cy="35" rx="66" ry="14" fill="'+food+'"/>'+bits+'<path d="M29 73 Q66 85 123 73" stroke="#f4cb8f" fill="none" stroke-width="3" opacity=".65"/></g>';
}
function sack(x,y,s=1,col='#f1d8a3'){
 return '<g transform="translate('+x+' '+y+') scale('+s+')"><path d="M13 135 Q-2 83 28 37 L14 6 L109 6 L96 39 Q128 80 117 139Z" fill="url(#sack)" stroke="#b99662" stroke-width="4"/><ellipse cx="62" cy="10" rx="49" ry="13" fill="#92744d"/><ellipse cx="62" cy="8" rx="43" ry="8" fill="'+col+'"/><path d="M22 45 Q62 64 104 45 M21 85 Q62 98 107 85 M28 116 Q63 123 104 116" stroke="#e9d1a1" opacity=".53" stroke-width="3" fill="none"/></g>';
}
function leaves(x,y,s=1){
 return '<g transform="translate('+x+' '+y+') scale('+s+')"><path d="M0 69 Q-4 21 25 5 M0 69 Q23 29 57 22 M0 69 Q-19 29 -41 8" stroke="#367d3e" stroke-width="5" fill="none"/><path d="M24 9 Q-8 -15 -5 35 Q24 45 24 9 M54 23 Q33 -9 27 39 Q58 57 54 23 M-40 7 Q-58 39 -14 36 Q-8 17 -40 7" fill="#4e9d47"/><path d="M21 17 L4 31 M48 24 L28 40 M-33 15 L-17 33" stroke="#c6d977" stroke-width="2"/></g>';
}
function veggieBasket(x,y,s=1){
 let veg='';
 const colors=['#c83f31','#e15b2c','#6f6535','#b43555','#e49b2a','#3b8446','#d7602e','#a33e36','#e09d29'];
 for(let i=0;i<9;i++){const xx=28+(i%5)*24,yy=48+Math.floor(i/5)*21;
 veg+='<ellipse cx="'+xx+'" cy="'+yy+'" rx="'+(14+(i%3)*2)+'" ry="'+(16+(i%2)*3)+'" fill="'+colors[i]+'" stroke="#f7deaa" stroke-width="2"/><path d="M'+xx+' '+(yy-16)+' l-7 -9 9 4 8 -4 -5 10" fill="#377b3a"/>';
 }
 return '<g transform="translate('+x+' '+y+') scale('+s+')"><ellipse cx="85" cy="161" rx="88" ry="9" fill="#213325" opacity=".26"/>'+leaves(42,32,.7)+leaves(120,20,.8)+'<path d="M3 77 Q1 165 85 164 Q170 162 168 77Z" fill="url(#basket)" stroke="#906335" stroke-width="6"/><path d="M8 87 Q85 116 162 87 M15 112 Q87 141 155 112 M26 135 Q86 150 146 135" fill="none" stroke="#f2d196" stroke-width="6"/>'+veg+'<ellipse cx="85" cy="76" rx="82" ry="15" fill="none" stroke="#af783f" stroke-width="11"/></g>';
}
function eggs(x,y,s=1){
 return '<g transform="translate('+x+' '+y+') scale('+s+')"><ellipse cx="100" cy="149" rx="93" ry="20" fill="#a47837"/><path d="M11 114 Q49 146 96 121 Q146 156 182 115 Q176 162 98 165 Q24 159 11 114" fill="#966435" stroke="#f4d5a1" stroke-width="5"/><path d="M22 125 Q100 163 175 125 M27 141 Q94 176 170 141" fill="none" stroke="#e7c585" stroke-width="5"/><ellipse cx="53" cy="99" rx="28" ry="39" fill="#eedac1" stroke="#d4aa77" stroke-width="3" transform="rotate(-17 53 99)"/><ellipse cx="98" cy="88" rx="29" ry="42" fill="#e3bc8e" stroke="#c69b67" stroke-width="3"/><ellipse cx="146" cy="103" rx="27" ry="37" fill="#f4e4c6" stroke="#cfb091" stroke-width="3" transform="rotate(16 146 103)"/><path d="M38 85 Q40 68 51 65 M87 76 Q88 62 95 60 M140 88 Q143 76 148 75" fill="none" stroke="#fff9e8" stroke-width="6" opacity=".65"/></g>';
}
function chicken(x,y,s=1){
 return '<g transform="translate('+x+' '+y+') scale('+s+')"><ellipse cx="112" cy="180" rx="100" ry="12" fill="#2c432b" opacity=".3"/><path d="M97 76 Q51 31 28 67 Q43 105 77 110 L38 129 Q71 144 98 129" fill="#724027" stroke="#4a2f25" stroke-width="4"/><path d="M124 59 Q170 76 169 127 Q165 161 110 165 Q56 153 75 116 Q78 71 124 59Z" fill="#bd7036" stroke="#8c4d27" stroke-width="5"/><path d="M88 120 Q115 88 147 118 Q139 148 106 145Z" fill="#e6a36a"/><path d="M144 72 L143 30 Q151 17 162 27 Q167 10 179 27 Q197 26 191 43 L174 70" fill="#b73824" stroke="#9c2f21" stroke-width="3"/><circle cx="164" cy="82" r="5" fill="#252c24"/><path d="M170 93 L194 101 L170 109Z" fill="#e3b33c"/><path d="M99 165 L100 190 M127 165 L128 190 M91 190 L108 190 M119 190 L139 190" stroke="#b18037" stroke-width="5"/></g>';
}
function fish(x,y,s=1){
 return '<g transform="translate('+x+' '+y+') scale('+s+')"><ellipse cx="105" cy="144" rx="111" ry="18" fill="#4a6746" opacity=".26"/><ellipse cx="101" cy="118" rx="105" ry="44" fill="#d6b888" stroke="#af8a58" stroke-width="6"/><path d="M52 113 Q111 52 169 113 Q105 175 52 113Z" fill="url(#fish)" stroke="#788d92" stroke-width="5"/><path d="M55 113 L14 81 Q21 113 14 142Z" fill="#819aa0" stroke="#59797c" stroke-width="4"/><path d="M110 86 L130 56 L134 93 M113 137 L127 156 L137 133" fill="#7c9b9c" stroke="#567577" stroke-width="4"/><circle cx="155" cy="103" r="6" fill="#203f3c"/><path d="M147 119 Q155 126 167 118 M85 105 L91 117 M106 99 L114 117 M123 104 L131 119" stroke="#e2f1e7" stroke-width="3" fill="none"/></g>';
}
function chunks(x,y,s=1){
 let arr='';
 for(let i=0;i<7;i++){let xx=29+(i%4)*39,yy=55+Math.floor(i/4)*46;arr+='<path d="M'+xx+' '+yy+' l30 -5 8 26 -25 15 -17 -17 Z" fill="'+(i%2?'#cf857d':'#e6a094')+'" stroke="#b76860" stroke-width="3"/>';}
 return '<g transform="translate('+x+' '+y+') scale('+s+')"><ellipse cx="105" cy="157" rx="113" ry="18" fill="#34422a" opacity=".23"/><rect x="4" y="30" width="214" height="130" rx="17" fill="url(#wood)" stroke="#a56c35" stroke-width="6"/><rect x="16" y="43" width="190" height="100" rx="12" fill="#e0b480" />'+arr+'<path d="M166 40 Q176 13 190 10" stroke="#4e8a44" stroke-width="6" fill="none"/></g>';
}
function spices(x,y,s=1){
 return '<g transform="translate('+x+' '+y+') scale('+s+')">'+bowl(0,39,.68,'#d7a221',true)+bowl(101,21,.75,'#b3482f',true)+bowl(54,-10,.62,'#998143',true)+'</g>';
}
function doodles(seed){
 let o='';for(let i=0;i<19;i++){let x=(seed*43+i*137)%580, y=12+((seed*39+i*23)%280);o+='<circle cx="'+x+'" cy="'+y+'" r="'+(i%3+1)+'" fill="#f9e7b3" opacity="'+(.13+(i%3)*.1)+'"/>';}return o;
}
function scene(name){
 switch(name){
 case 'Cow Milk':return milkCan(110,110,.83)+bottle(269,111,1.04)+bottle(381,137,.85);
 case 'Buffalo Milk':return milkCan(154,119,1.03)+bottle(307,115,1.04)+bottle(425,158,.62,'#f5f2df');
 case 'Curd':return pot(182,124,1.25,'#fff9ee')+bowl(362,211,.72,'#fffbed');
 case 'Ghee':return jar(228,93,1.36,'#eaba38')+jar(383,167,.83,'#dba331');
 case 'Paneer':return bowl(183,165,1.18,'#e6e6cf')+'<g fill="#fff9e8" stroke="#d6d3b8" stroke-width="3"><rect x="236" y="172" width="60" height="45" rx="5" transform="rotate(15 236 172)"/><rect x="304" y="172" width="60" height="45" rx="5" transform="rotate(-15 304 172)"/><rect x="258" y="215" width="62" height="45" rx="5"/></g>';
 case 'Honey':return jar(237,92,1.27,'#e6a02b')+'<path d="M373 120 L443 53" stroke="#b2773a" stroke-width="15"/><ellipse cx="437" cy="58" rx="31" ry="15" fill="#edb943"/><path d="M432 68 Q440 105 420 110" stroke="#eec858" stroke-width="9" fill="none"/>';
 case 'Natural & Cold-Pressed Oils':return bottle(185,111,1.07,'#eac659')+bottle(317,144,.94,'#d9a540')+'<path d="M150 296 Q115 255 144 222 Q185 249 159 284" fill="#9ba74a"/>';
 case 'Fresh Vegetables':return veggieBasket(170,110,1.54);
 case 'Powders':return spices(154,153,1.3)+sack(384,167,.9,'#e2bb69');
 case 'Dals & Pulses':return sack(97,133,1.13,'#c5a14f')+bowl(280,193,.9,'#d29a36',true)+bowl(388,222,.68,'#d1a65a',true);
 case 'Pickles':return jar(159,102,1.04,'#9b9f3a',true)+jar(307,88,1.23,'#d15d2d',true);
 case 'Eggs':return eggs(187,121,1.25)+leaves(145,131,.75);
 case 'Fish':return fish(160,110,1.37)+leaves(401,177,.9);
 case 'Country Chicken':return chicken(175,94,1.15)+eggs(400,207,.57);
 case 'Mutton':return chunks(151,133,1.24)+leaves(450,146,.7);
 default:return veggieBasket(203,112,1.15);
 }
}
function artSvg(name) {
 const n=String(name||'Fresh Vegetables');
 const seed=[...n].reduce((a,c)=>a+c.charCodeAt(0),0);
 const defs='<defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#f8d390"/><stop offset=".52" stop-color="#b8cf9e"/><stop offset="1" stop-color="#75945e"/></linearGradient><linearGradient id="hills" x2=".2" y2="1"><stop stop-color="#5b8452"/><stop offset="1" stop-color="#254f37"/></linearGradient><linearGradient id="wood" x2="0" y2="1"><stop stop-color="#e9bd86"/><stop offset="1" stop-color="#97602e"/></linearGradient><linearGradient id="clay" x2="1" y2="1"><stop stop-color="#e2a269"/><stop offset=".5" stop-color="#b86840"/><stop offset="1" stop-color="#84392b"/></linearGradient><linearGradient id="terracotta" x2="0" y2="1"><stop stop-color="#e3af70"/><stop offset="1" stop-color="#9c542c"/></linearGradient><linearGradient id="steel" x2="1" y2="0"><stop stop-color="#8d9d99"/><stop offset=".5" stop-color="#e7ebe3"/><stop offset="1" stop-color="#83968f"/></linearGradient><linearGradient id="fish" x2="0" y2="1"><stop stop-color="#e9efe4"/><stop offset="1" stop-color="#789ea4"/></linearGradient><linearGradient id="lid" x2="0" y2="1"><stop stop-color="#f6d275"/><stop offset="1" stop-color="#b17a26"/></linearGradient><linearGradient id="sack" x2="0" y2="1"><stop stop-color="#f6dfa9"/><stop offset="1" stop-color="#b28c5b"/></linearGradient><linearGradient id="basket" x2="0" y2="1"><stop stop-color="#eac990"/><stop offset="1" stop-color="#ab6c36"/></linearGradient><radialGradient id="sun"><stop stop-color="#fffad4"/><stop offset=".5" stop-color="#f8d376" stop-opacity=".7"/><stop offset="1" stop-color="#efd68a" stop-opacity="0"/></radialGradient><filter id="blur"><feGaussianBlur stdDeviation="5"/></filter></defs>';
 const farm='<circle cx="448" cy="82" r="120" fill="url(#sun)"/><circle cx="449" cy="78" r="27" fill="#fff0ae"/><path d="M0 194 Q90 133 170 176 Q260 116 347 170 Q470 138 600 184 V350 H0Z" fill="#628457" opacity=".7"/><path d="M0 222 Q118 175 224 214 Q335 161 465 220 Q548 178 600 210 V350 H0Z" fill="url(#hills)"/><path d="M0 270 Q139 215 239 247 Q347 226 600 249 V353 H0Z" fill="#466f44"/><path d="M0 281 Q164 265 333 278 T600 276 V348 H0Z" fill="#679254"/><path d="M0 286 Q280 267 600 294 M0 307 Q286 280 600 320 M0 329 Q300 302 600 344" stroke="#9ab368" opacity=".66" fill="none" stroke-width="4"/><path d="M34 190 L72 147 L138 185 V230 H32Z" fill="#d4b18a"/><path d="M23 190 L69 141 L151 190Z" fill="#8b4931"/><path d="M73 164 L73 228 M45 198 H65" stroke="#734c37" stroke-width="9"/><path d="M530 200 V143 M510 173 Q541 147 571 166 M531 160 Q509 132 496 148 M529 152 Q557 123 571 141" stroke="#475b30" stroke-width="13" fill="none"/><path d="M0 265 H600" stroke="#355c3c" stroke-width="11" opacity=".6"/>';
 const table='<ellipse cx="290" cy="332" rx="248" ry="28" fill="#1b3727" opacity=".25" filter="url(#blur)"/><path d="M0 322 Q281 305 600 320 V380 H0Z" fill="url(#wood)"/><path d="M0 336 Q250 329 600 342 M0 359 Q285 348 600 359" stroke="#8e542b" stroke-width="4" fill="none" opacity=".64"/><path d="M30 329 Q261 305 570 326" stroke="#efd3ac" stroke-width="3" fill="none" opacity=".6"/>';
 return '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="380" viewBox="0 0 600 380" role="img" aria-label="Village-themed illustration of '+n.replace(/[&<>"]/g,'')+'">'+defs+'<rect width="600" height="380" fill="url(#sky)"/>'+farm+doodles(seed)+table+scene(n)+'</svg>';
}
export function villageArt(name){
 const key=String(name||'Fresh Vegetables');
 if(!cache.has(key))cache.set(key,'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(artSvg(key)));
 return cache.get(key);
}
