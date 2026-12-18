(() => {
"use strict";
const COLORS={L1:"#8652A0",L2:"#E68A21",L3:"#C6333B",L4:"#267B4C",L5:"#E68A21",L6:"#8652A0",L7:"#8652A0",L8:"#267B4C",L9:"#256DB2"};
const $=id=>document.getElementById(id);
const norm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("fr").trim();
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let DATA=null,at={},selected={depart:null,arrivee:null},last=null;
const pretty=id=>DATA.stops[id]+((DATA.aliases[id]||[]).length?" ("+DATA.aliases[id][0]+")":"");
function candidates(value) {
 const q=norm(value);if(!q)return [];
 return Object.keys(DATA.stops).map(id=>{
   const name=norm(DATA.stops[id]),aliases=(DATA.aliases[id]||[]).map(norm);
   if(!name.includes(q)&&!aliases.some(a=>a.includes(q)))return null;
   return {id,rank:name.startsWith(q)?0:aliases.some(a=>a.startsWith(q))?1:2,name};
 }).filter(Boolean).sort((a,b)=>a.rank-b.rank||a.name.localeCompare(b.name,"fr")).slice(0,12);
}
function hideSuggestions(){for(const id of ["depart","arrivee"]) $("suggestions-"+id).hidden=true;}
function choose(field,id){selected[field]=id;$(field).value=pretty(id);hideSuggestions();if(field==="depart")$("arrivee").focus();}
function setupField(field){
 const input=$(field),box=$("suggestions-"+field);
 input.addEventListener("input",()=>{
  selected[field]=null;
  const matches=candidates(input.value);
  box.replaceChildren();
  matches.forEach(({id})=>{
    const b=document.createElement("button");b.type="button";b.role="option";b.textContent=pretty(id);
    b.addEventListener("pointerdown",e=>e.preventDefault());
    b.addEventListener("click",()=>choose(field,id));
    box.appendChild(b);
  });box.hidden=!matches.length;
 });
 input.addEventListener("keydown",e=>{
  if(e.key==="Escape"){hideSuggestions();return;}
  if(e.key==="ArrowDown"&&!box.hidden){e.preventDefault();box.querySelector("button")?.focus();}
  if(e.key==="Enter"){e.preventDefault();if(!box.hidden&&box.firstChild)box.firstChild.click();else calculate();}
 });
 box.addEventListener("keydown",e=>{
  const buttons=[...box.querySelectorAll("button")],idx=buttons.indexOf(document.activeElement);
  if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();buttons[Math.max(0,Math.min(buttons.length-1,idx+(e.key==="ArrowDown"?1:-1)))]?.focus();}
  if(e.key==="Escape"){hideSuggestions();input.focus();}
 });
}
function resolve(field){
 if(selected[field]&&pretty(selected[field])===$(field).value)return selected[field];
 const q=norm($(field).value);
 return Object.keys(DATA.stops).find(id=>norm(pretty(id))===q||norm(DATA.stops[id])===q||(DATA.aliases[id]||[]).some(a=>norm(a)===q))||null;
}
function route(start,end){
 if(start===end)return {transfers:0,hops:0,legs:[]};
 // Exact copy of the Windows V009 optimization: lexicographic (transfers, hops).
 const states=new Map(),queue=[],parent=new Map();let counter=0;
 const key=(stop,v)=>stop+"|"+(v?`${v.route}:${v.pos}`:"none");
 const src=key(start,null);states.set(src,[0,0]);queue.push({stop:start,v:null,t:0,h:0,k:src,seq:counter++});
 const less=(a,b)=>a[0]<b[0]||(a[0]===b[0]&&a[1]<b[1]);
 const push=(stop,v,t,h,old,action)=>{
  const k=key(stop,v),cost=[t,h],prev=states.get(k);
  if(prev&&!less(cost,prev))return;
  states.set(k,cost);parent.set(k,{old,action});queue.push({stop,v,t,h,k,seq:counter++});
 };
 while(queue.length){
  queue.sort((a,b)=>a.t-b.t||a.h-b.h||a.seq-b.seq);
  const cur=queue.shift(),cost=states.get(cur.k);
  if(!cost||cur.t!==cost[0]||cur.h!==cost[1])continue;
  if(cur.stop===end){
   const actions=[];let k=cur.k;
   while(k!==src){const p=parent.get(k);if(!p)throw Error("Reconstruction impossible");actions.push(p.action);k=p.old;}
   actions.reverse();
   const legs=[];
   for(const a of actions)if(a.type==="ride"){
    const prev=legs.at(-1);
    if(prev&&prev.line===a.line&&prev.direction===a.direction&&prev.stops.at(-1)===a.from)prev.stops.push(a.to);
    else legs.push({line:a.line,direction:a.direction,stops:[a.from,a.to]});
   }
   return {transfers:cur.t,hops:cur.h,legs};
  }
  if(cur.v){
   const r=DATA.routes[cur.v.route],pos=cur.v.pos;
   if(pos+1<r.stops.length){
    const to=r.stops[pos+1];
    push(to,{route:cur.v.route,pos:pos+1},cur.t,cur.h+1,cur.k,{type:"ride",line:r.line,direction:r.direction,from:cur.stop,to});
   }
  }
  for(const b of at[cur.stop]||[]){
   const r=DATA.routes[b.route];if(b.pos+1>=r.stops.length)continue;
   if(cur.v&&cur.v.route===b.route&&cur.v.pos===b.pos)continue;
   push(cur.stop,{route:b.route,pos:b.pos},cur.t+(cur.v?1:0),cur.h,cur.k,{type:"board"});
  }
 }
 return null;
}
function render(start,end,r){
 let html=`<div class="endpoint start">DÉPART — ${esc(pretty(start))}</div><p class="summary">${r.legs.length} bus / ${r.transfers} correspondance(s) / ${r.hops} arrêt(s) parcouru(s)</p>`;
 for(let i=0;i<r.legs.length;i++){
  const leg=r.legs[i];
  html+=`<article class="step"><h2>ÉTAPE ${i+1} <span class="pill" style="background:${COLORS[leg.line]}">${esc(leg.line)}</span></h2><p class="direction"><b>Sens :</b> ${esc(leg.direction)}</p><ol class="stops">`;
  for(let j=0;j<leg.stops.length;j++){
   const sid=leg.stops[j],first=j===0,last=j===leg.stops.length-1,before=j===leg.stops.length-2&&!first;
   html+=`<li class="${before?"before":""}">${esc(pretty(sid))}${first?'<span class="tag">MONTER</span>':last?'<span class="tag">DESCENDRE</span>':before?'<span class="tag">Préparez-vous à descendre</span>':""}</li>`;
  }
  html+="</ol></article>";
 }
 html+=`<div class="endpoint finish">ARRIVÉE — ${esc(pretty(end))}</div>`;
 $("resultat").innerHTML=html;
}
function calculate(){
 hideSuggestions();
 const a=resolve("depart"),b=resolve("arrivee");
 if(!a||!b){$("resultat").innerHTML='<p class="error">Sélectionnez un arrêt de départ et un arrêt d’arrivée dans les suggestions.</p>';return;}
 const r=route(a,b);
 if(!r){$("resultat").innerHTML='<p class="error">Aucun itinéraire trouvé dans les données actuelles.</p>';return;}
 last={a,b,r};$("imprimer").disabled=false;render(a,b,r);
 $("resultat").scrollIntoView({behavior:"smooth",block:"start"});
}
async function init(){
 try{
  const response=await fetch("./donnees.json");
  if(!response.ok)throw Error("Données indisponibles");
  DATA=await response.json();
  DATA.routes.forEach((r,i)=>r.stops.forEach((sid,pos)=>(at[sid]??=[]).push({route:i,pos})));
  setupField("depart");setupField("arrivee");
  $("calculer").addEventListener("click",calculate);
  $("inverser").addEventListener("click",()=>{
   const d=$("depart").value,a=$("arrivee").value;
   $("depart").value=a;$("arrivee").value=d;
   [selected.depart,selected.arrivee]=[selected.arrivee,selected.depart];hideSuggestions();
  });
  $("grand").addEventListener("change",e=>document.body.classList.toggle("large",e.target.checked));
  $("imprimer").addEventListener("click",()=>window.print());
  document.addEventListener("click",e=>{if(!e.target.closest(".field"))hideSuggestions();});
  if("serviceWorker" in navigator&&location.protocol.startsWith("http"))navigator.serviceWorker.register("./service-worker.js").catch(()=>{});
 }catch(e){$("resultat").innerHTML='<p class="error">Impossible de charger les données. Ouvrez l’application depuis une adresse web (HTTPS ou serveur local), pas directement comme fichier.</p>';}
}
init();
})();