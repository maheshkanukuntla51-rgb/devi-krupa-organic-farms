// Presentation only. The database chooses and records the reward before the wheel moves.
const wheelColors=["#2d704b","#d99a38","#50795f","#ac6648","#88a962","#477b89","#bc8052","#729b42","#655888","#c29a58","#317d73","#b86878"];
export function wheelSegments(prizes){
 const eligible=(Array.isArray(prizes)?prizes:[]).filter(p=>Number.isFinite(Number(p.weight))&&Number(p.weight)>0);
 const total=eligible.reduce((n,p)=>n+Number(p.weight),0);
 let start=0;
 return eligible.map((p,i)=>{const end=i===eligible.length-1?360:start+360*Number(p.weight)/total;const segment={...p,start,end,color:wheelColors[i%wheelColors.length],percent:Number(p.weight)*100/total};start=end;return segment;});
}
export function wheelBackground(segments){
 return segments.length?"conic-gradient("+segments.map(s=>s.color+" "+s.start+"deg "+s.end+"deg").join(",")+")":"#e3ecdf";
}
export function winningRotation(previous,segment){
 const angle=(360-(segment.start+segment.end)/2)%360;
 return previous+5*360+((angle-(previous%360)+360)%360);
}
export function giftStatus(a){
 return a.fulfilled_at?"Handed over":a.fulfillment_order?"Added to order "+String(a.fulfillment_order).slice(0,8):"Reserved for a future delivery";
}
export const rewardSource={birthday:"Birthday gift",anniversary:"Anniversary gift",spin:"Spin wheel",daily:"Daily appreciation",referrer:"Referral reward",referee:"Referral welcome"};
