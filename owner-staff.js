import {supabase,$,esc,err} from "./farm-core.js";

export function plateKey(value){
  return String(value??"").toUpperCase().replace(/[\s-]+/g,"");
}
export function vehicleEntry(raw,description,vehicles){
  const plate=plateKey(raw);
  if(!/^[A-Z0-9]+$/.test(plate) || !/[A-Z]/.test(plate) || !/\d/.test(plate))
    throw Error("Enter the letters and digits on the registration plate.");
  if(vehicles.some(v=>plateKey(v.plate_number)===plate))
    throw Error("This registration is already listed. Check the registered vehicles below.");
  return {plate_number:plate,description:description.trim()||null,active:true};
}

let candidate=null, vehicles=[], loading=false, ready=false, saving=false;
function result(id,text,failed=false){
  const box=$("#"+id);
  box.className=failed?"error":"success";
  box.textContent=text;
}
function controls(){
  const busy=loading||saving;
  $("#refreshTeam").disabled=busy;
  $("#staffEmail").disabled=saving;
  $("#findStaff").disabled=busy;
  $("#staffConfirmed").disabled=busy;
  $("#grantDelivery").disabled=busy||!candidate||!$("#staffConfirmed").checked;
  $("#addVehicle").disabled=busy||!ready;
  $("#plate").disabled=$("#vehicleDesc").disabled=saving;
  for(const btn of document.querySelectorAll("[data-reactivate]"))btn.disabled=busy||!ready;
}
function resetMatch(){
  candidate=null;
  $("#staffMatch").classList.add("hide");
  $("#staffConfirmed").checked=false;
  $("#matchedName").textContent=$("#matchedEmail").textContent="";
  result("staffResult","");
  controls();
}
async function allRows(query){
  const rows=[];
  for(let start=0;;start+=200){
    const {data,error}=await query().range(start,start+199);
    if(error)throw error;
    rows.push(...data);
    if(data.length<200)return rows;
  }
}
async function driverList(){
  const roles=await allRows(()=>supabase.from("user_roles").select("user_id").eq("role","delivery").order("user_id"));
  const profiles=new Map();
  for(let i=0;i<roles.length;i+=75){
    const ids=roles.slice(i,i+75).map(r=>r.user_id);
    const {data,error}=await supabase.from("profiles").select("id,first_name,last_name,email").in("id",ids);
    if(error)throw error;
    for(const p of data)profiles.set(p.id,p);
  }
  return roles.map(r=>profiles.get(r.user_id)||{});
}
function showTeam(drivers){
  const active=vehicles.filter(v=>v.active).length;
  $("#teamSummary").textContent=drivers.length+" "+(drivers.length===1?"driver":"drivers")+" · "+active+" active "+(active===1?"vehicle":"vehicles");
  $("#staffList").innerHTML=drivers.map(p=>
    '<div class="item"><div><b>'+esc([p.first_name,p.last_name].filter(Boolean).join(" ")||"Driver")+'</b><small>'+esc(p.email||"Profile unavailable")+'</small></div><span class="tag">Delivery</span></div>'
  ).join("")||'<p class="muted">No delivery staff yet.</p>';
  $("#vehicleList").innerHTML=vehicles.map(v=>
    '<div class="item"><div><b>'+esc(v.plate_number)+'</b><small>'+esc(v.description)+'</small></div>'+
    (v.active?'<span class="tag">Active</span>':'<span class="tag inactive">Inactive</span><button type="button" class="button secondary" data-reactivate="'+esc(v.id)+'">Reactivate</button>')+'</div>'
  ).join("")||'<p class="muted">No vehicles yet.</p>';
}
export async function refreshTeam(){
  if(loading||saving)return;
  loading=true;ready=false;controls();
  $("#teamSummary").textContent="Checking drivers and vehicles…";
  try{
    const [drivers,fleet]=await Promise.all([
      driverList(),
      allRows(()=>supabase.from("vehicles").select("id,plate_number,description,active").order("plate_number").order("id"))
    ]);
    vehicles=fleet;
    showTeam(drivers);
    ready=true;
  }catch{
    vehicles=[];
    $("#staffList").replaceChildren();
    $("#vehicleList").replaceChildren();
    $("#teamSummary").textContent="Team details could not load. Choose Refresh team to retry.";
  }finally{loading=false;controls();}
}
async function findEmployee(e){
  e.preventDefault();
  if(loading||saving)return;
  const email=$("#staffEmail").value.trim().toLowerCase();
  resetMatch();
  if(!email)return;
  saving=true;controls();
  result("staffResult","Checking the sign-in email…");
  try{
    const {data,error}=await supabase.rpc("verified_delivery_candidate",{p_email:email});
    if(error)throw error;
    if(!data?.id)throw Error("No eligible account found. Check the address, ask the employee to confirm their email, or check whether they already have a role.");
    candidate={id:data.id,email,name:[data.first_name,data.last_name].filter(Boolean).join(" ")||"Employee account"};
    $("#matchedName").textContent=candidate.name;
    $("#matchedEmail").textContent=email;
    $("#staffMatch").classList.remove("hide");
    result("staffResult","Email confirmed. Check the employee’s identity before granting access.");
  }catch(e){result("staffResult",err(e),true);}
  finally{saving=false;controls();}
}
async function grantAccess(){
  if(loading||saving||!candidate||!$("#staffConfirmed").checked)return;
  const person=candidate;
  if($("#staffEmail").value.trim().toLowerCase()!==person.email){resetMatch();return;}
  if(!confirm("Grant delivery access to "+person.name+" ("+person.email+")? They will see customer details for their assigned deliveries."))return;
  saving=true;controls();
  try{
    const {data,error}=await supabase.rpc("grant_verified_delivery",{p_email:person.email,p_user_id:person.id});
    if(error)throw error;
    if(data!==true)throw Error("Refresh the driver list to check whether access was granted.");
    resetMatch();
    $("#staffLookup").reset();
    result("staffResult","Access granted. The employee can now sign in directly to Delivery Desk on their own device.");
  }catch(e){resetMatch();result("staffResult",err(e),true);return;}
  finally{saving=false;controls();}
  await refreshTeam();
}
async function saveVehicle(existing){
  if(loading||saving||!ready)return;
  try{
    const entry=existing||vehicleEntry($("#plate").value,$("#vehicleDesc").value,vehicles);
    if(!confirm((existing?"Reactivate ":"Register ")+entry.plate_number+" for delivery assignments?"))return;
    saving=true;controls();
    const query=existing?supabase.from("vehicles").update({active:true}).eq("id",existing.id).eq("active",false).eq("plate_number",existing.plate_number)
      :supabase.from("vehicles").insert(entry);
    const {data,error}=await query.select("id,plate_number,active").maybeSingle();
    if(error)throw error;
    if(!data?.active)throw Error("Vehicle status changed. Refresh the team and check the vehicle.");
    if(!existing)$("#vehicleForm").reset();
    result("vehicleResult",data.plate_number+" is active for delivery assignments.");
  }catch(e){
    result("vehicleResult",e.code==="23505"?"Registration already saved. Refresh the team to see the vehicle.":err(e),true);
    return;
  }finally{saving=false;controls();}
  await refreshTeam();
}
export function initTeam(){
  $("#copySignup").addEventListener("click",async()=>{
    const link=$("#signupAddress");
    try{
      await navigator.clipboard.writeText(link.href);
      result("copyResult","Sign-up link copied. Share it privately with the employee.");
    }catch{
      link.textContent=link.href;
      link.classList.remove("hide");
      result("copyResult","Copy the sign-up address shown above.");
    }
  });
  $("#staffLookup").addEventListener("submit",findEmployee);
  $("#staffEmail").addEventListener("input",resetMatch);
  $("#staffConfirmed").addEventListener("change",controls);
  $("#grantDelivery").addEventListener("click",grantAccess);
  $("#refreshTeam").addEventListener("click",()=>{resetMatch();refreshTeam();});
  $("#teamLaunch").addEventListener("click",()=>document.querySelector('#tabs [data-tab="launch"]').click());
  $("#vehicleForm").addEventListener("submit",e=>{e.preventDefault();saveVehicle(null);});
  $("#vehicleList").addEventListener("click",e=>{
    const button=e.target.closest("[data-reactivate]");
    const vehicle=button&&vehicles.find(v=>v.id===button.dataset.reactivate&&!v.active);
    if(vehicle)saveVehicle(vehicle);
  });
  controls();
}
