/* Offline kitchen editor. The drawing and print views read the same model. */
(() => {
"use strict";
const M = globalThis.KitchenModel;
const $ = id => document.getElementById(id);
// The earlier key stays intact as a recovery copy.
const key = "cabinet-planner-kitchen-v11";
const clone = value => JSON.parse(JSON.stringify(value));
const escaped = value => String(value ?? "").replace(/[&<>"']/g, c =>
  ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" })[c]);
const num = v => Number(v).toLocaleString("en-SG", {maximumFractionDigits:1});
const ink = {base:"#d7e4cf",upper:"#e7edda",tall:"#b5cbb0",fridge:"#e7dec9",
  sink:"#d2e0e5",induction:"#d9d8d2",gas:"#d9d8d2",hood:"#d7dacf",
  appliance:"#eddcc0",opening:"#fbefdf",beam:"#d4d8d6",panel:"#8c9c8c",service:"#e3b879"};
let plan = M.starter();
let initialNotice = "";
try {
  const draft = localStorage.getItem(key);
  if (draft) plan = M.validate(JSON.parse(draft));
  else {
    const joinedEnd=localStorage.getItem("cabinet-planner-kitchen-v10");
    const splitEnd=localStorage.getItem("cabinet-planner-kitchen-v9");
    const current=localStorage.getItem("cabinet-planner-kitchen-v8");
    const latest=localStorage.getItem("cabinet-planner-kitchen-v7")||localStorage.getItem("cabinet-planner-kitchen-v6");
    const previous=localStorage.getItem("cabinet-planner-kitchen-v5")||localStorage.getItem("cabinet-planner-kitchen-v4");
    const older=localStorage.getItem("cabinet-planner-kitchen-v3");
    const legacy=localStorage.getItem("cabinet-planner-kitchen-v2");
    if(joinedEnd)plan=M.validate(JSON.parse(joinedEnd));
    else if(splitEnd)plan=M.validate(JSON.parse(splitEnd));
    else if(current)plan=M.validate(JSON.parse(current));
    else if(latest)plan=M.validate(JSON.parse(latest));
    else if(previous)plan=M.validate(M.reviseLandingPanel(M.validate(JSON.parse(previous))));
    else if(older)plan=M.validate(M.reviseLandingPanel(M.reviseDetails(M.validate(JSON.parse(older)))));
    else if(legacy)plan=M.validate(M.reviseLandingPanel(M.reviseStorage(M.validate(JSON.parse(legacy)))));
    if(!joinedEnd&&!splitEnd&&!current)plan=M.reviseSinkUppers(M.revisePeninsulaWidths(plan));
    plan=M.validate(M.revisePeninsulaStorage(plan,{includeUnsplit:!joinedEnd&&!splitEnd}));
  }
} catch {
  plan = M.starter();
  initialNotice = "Saved draft could not be loaded. The starter layout is open.";
}
let selected = null;
let selectedPart = null;
let view = "plan";
let history = [];
let future = [];
let gesture = null;
const progress=new Map(), animations=new Map();
let animationFrame=0;
const partKey=(item,member)=>item+"/"+member;

function partValue(item,member){return progress.get(partKey(item,member))??0;}
function highlightedParts(item){
  const part=item?.id===selected&&M.interior(item).find(row=>row.id===selectedPart);
  return new Set(part?M.doorPartners(item,part).map(row=>row.id):[]);
}
function togglePart(id,member){
  const item=plan.items.find(row=>row.id===id);
  const part=item&&M.interior(item).find(row=>row.id===member);
  if(!part||!["door","slider","drawer","tray"].includes(part.kind))return;
  const key=partKey(id,member),from=partValue(id,member);
  const keys=M.doorPartners(item,part).map(row=>partKey(id,row.id));
  const to=(animations.get(key)?.to??(from>.5?1:0))===1?0:1;
  if(globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches||!globalThis.requestAnimationFrame){
    for(const id of keys)progress.set(id,to);
    showDrawing();
    return;
  }
  for(const id of keys)animations.set(id,{from:progress.get(id)??0,to,start:null});
  if(!animationFrame)animationFrame=requestAnimationFrame(animateParts);
}
function animateParts(now){
  animationFrame=0;
  for(const [key,animation] of animations){
    animation.start??=now;
    const fraction=Math.min(1,(now-animation.start)/260);
    const eased=1-(1-fraction)**3;
    progress.set(key,animation.from+(animation.to-animation.from)*eased);
    if(fraction===1)animations.delete(key);
  }
  showDrawing(gesture?.preview??plan);
  if(animations.size)animationFrame=requestAnimationFrame(animateParts);
}

function saveDraft() {
  try { localStorage.setItem(key,JSON.stringify(plan)); return true; } catch { return false; }
}
function status(message) { $("status").textContent = message; }
function commit(next,message) {
  try { M.validate(next); } catch(e) { status(e.message); return false; }
  if (JSON.stringify(next) === JSON.stringify(plan)) return false;
  history.push(plan);
  if (history.length>100) history.shift();
  future=[];
  plan=next;
  if (selected && !plan.items.some(item=>item.id===selected)){selected=null;selectedPart=null;}
  const saved=saveDraft();
  render();
  status(message + (saved ? "" : " Use Save JSON to keep this edit."));
  return true;
}
function undo(redo=false) {
  const source=redo?future:history, target=redo?history:future;
  if (!source.length) return;
  target.push(plan);
  plan=source.pop();
  if (selected && !plan.items.some(item=>item.id===selected)){selected=null;selectedPart=null;}
  const saved=saveDraft();
  render();
  status((redo?"Edit restored.":"Edit undone.")+(saved?"":" Use Save JSON to keep this edit."));
}

function rect(x,y,w,h,attrs="") { return '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" '+attrs+'/>'; }
function line(x,y,a,b) { return '<path class="svg-dim" d="M '+x+' '+y+' L '+a+' '+b+'"/>'; }
function label(x,y,value,size,anchor="middle") {
  return '<text class="svg-label" x="'+x+'" y="'+y+'" text-anchor="'+anchor+'" font-size="'+size+'">'+escaped(value)+'</text>';
}
function horizontal(x,y,w,text,size) {
  return line(x,y,x+w,y)+line(x,y-15,x,y+15)+line(x+w,y-15,x+w,y+15)+label(x+w/2,y-13,text,size);
}
function vertical(x,y,h,text,size) {
  return line(x,y,x,y+h)+line(x-15,y,x+15,y)+line(x-15,y+h,x+15,y+h)+
    '<g transform="rotate(-90 '+(x-15)+' '+(y+h/2)+')">'+label(x-15,y+h/2,text,size)+'</g>';
}
function sweptPath(s) {
  if (s.shape==="tray") return rect(s.x,s.y,s.w,s.d,'class="outline-move"');
  const end=s.handed==="right"?s.x:s.x+s.w;
  const open=s.face+s.direction*s.d;
  const sweep=(s.handed==="right")!==(s.direction===1)?1:0;
  return '<path class="outline-move" d="M '+s.hingeX+' '+s.face+' L '+end+' '+s.face+
    ' A '+s.w+' '+s.w+' 0 0 '+sweep+' '+s.hingeX+' '+open+' Z"/>';
}

function reflectAcrossRoom(b, width) {
  return {...b, x:width-b.x-b.w};
}

function drawing(data,mode,{printing=false,swings=true,issues=[],fixedFrame="",measurements=false}={}) {
  const room=data.room, isPlan=mode==="plan";
  const h=isPlan?room.depth:room.height, w=room.width;
  const mirrorsRun=run=>isPlan&&!printing&&run==="main";
  const displayBox=b=>mirrorsRun(b.run)?reflectAcrossRoom(b,w):b;
  const displaySweep=(s,run)=>{
    if(!mirrorsRun(run))return s;
    const reflected=reflectAcrossRoom(s,w);
    return s.shape==="swing"?{...reflected,hingeX:w-s.hingeX,
      handed:s.handed==="left"?"right":"left"}:reflected;
  };
  const size=Math.max(w,h)*0.015;
  const elevation=measurements&&!isPlan?globalThis.KitchenSpec.elevationDimensions(data,M,mode,h,w):null;
  const entries=data.items.map(item=>{
    const world=M.bounds(data,item);
    return {item,world,b:displayBox(world)};
  })
    .filter(entry=>isPlan || entry.b.run===mode);
  const maxX=Math.max(w,...entries.map(({b})=>b.x+b.w));
  const minX=Math.min(0,...entries.map(({b})=>b.x));
  const maxY=isPlan?Math.max(h,...entries.map(({b})=>b.y+b.d)):h;
  const minY=isPlan?Math.min(0,...entries.map(({b})=>b.y)) : Math.min(0,...entries.map(({b})=>h-b.z-b.h));
  const dimY=maxY+size*2.15;
  const pad=size*3.5;
  const conflictIds=new Set(issues.filter(issue=>issue.level==="conflict").flatMap(issue=>issue.ids));
  const layers={opening:0,upper:1,hood:1,base:2,tall:2,fridge:2,panel:2,sink:3,induction:3,gas:3,appliance:4,service:5,beam:6};
  entries.sort((a,b)=>layers[a.item.kind]-layers[b.item.kind]);
  const frame=fixedFrame||[minX-pad,minY-pad,maxX-minX+2*pad,
    Math.max(dimY+size,elevation?.bottom??0)-minY+pad].join(" ");
  let svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+frame+
    '"'+(elevation?' class="full-elevation"':'')+' role="'+(printing?"img":"group")+
    '" aria-label="'+escaped(isPlan?"Kitchen top view":M.runs[mode]+" elevation")+'">';
  svg+=rect(0,0,w,h,'class="svg-bg"');
  svg+=horizontal(0,dimY,w,num(w)+" mm",size)+vertical(-size*1.7,0,h,num(h)+" mm",size);
  if(isPlan){
    svg+=label(w/2,-size*1.2,"PENINSULA SIDE",size)+
      label(w/2,maxY+size*1.35,printing?"MAIN WALL":"MAIN WALL · MIRRORED",size);
    if (!printing) {
      const step=w>9000||h>9000?1000:500;
      for(let x=step;x<w;x+=step)svg+='<path class="svg-grid" d="M '+x+' 0 V '+h+'"/>';
      for(let y=step;y<h;y+=step)svg+='<path class="svg-grid" d="M 0 '+y+' H '+w+'"/>';
    }
  } else svg+=label(w/2,-size*1.1,"LEFT AND RIGHT IN ROOM COORDINATES",size*.84);
  if(measurements)svg+='<g class="'+(elevation?"elevation-faded":"measure-faded")+'">';

  for(const {item,b} of entries){
    const overhead=isPlan && ["upper","hood"].includes(item.kind);
    const frontY=h-b.z-b.h;
    const y=isPlan?b.y:frontY, height=isPlan?b.d:b.h;
    const labelX=b.x+b.w/2, labelY=y+height/2, title=item.id+" "+item.name;
    const editable=!printing?' data-draw-id="'+item.id+'" tabindex="0" role="button" aria-label="'+escaped(title)+'"':'';
    const classes=(printing?"":"svg-item ")+(item.id===selected&&!printing?"active-item ":"")+
      (conflictIds.has(item.id)?"conflict-item":"");
    svg+='<g class="'+classes+'"'+editable+'><title>'+escaped(title)+'</title>';
    if(item.kind==="service"){
      svg+='<circle class="object-line" cx="'+labelX+'" cy="'+labelY+'" r="'+Math.max(size*.32,b.w/2)+'" fill="'+ink.service+'"/>';
      svg+=label(labelX+size*.6,labelY-size*.4,item.id,size*.65,"start");
    } else {
      const dashed=overhead||item.kind==="opening"||(isPlan&&item.kind==="beam");
      const attrs='class="object-line" fill="'+(overhead||isPlan&&item.kind==="beam"?"none":ink[item.kind])+
        '" '+(dashed?'stroke-dasharray="6 4"':'');
      if(isPlan&&item.cornerRadius){
        const r=item.cornerRadius,end=b.x+b.w,front=b.y+b.d;
        svg+='<path '+attrs+' d="M '+b.x+' '+y+' H '+end+' V '+(front-r)+
          ' A '+r+' '+r+' 0 0 1 '+(end-r)+' '+front+' H '+b.x+' Z"/>';
        const radiusX=item.endExtension?end-item.endExtension/2:labelX;
        svg+=label(radiusX,front-r-8,"R"+num(r),Math.min(size*.65,b.w*.19));
      }else svg+=rect(b.x,y,b.w,height,attrs);
      if(isPlan && item.cutWidth && item.cutDepth){
        svg+=rect(b.x+(b.w-item.cutWidth)/2,y+(b.d-item.cutDepth)/2,item.cutWidth,item.cutDepth,
          'class="svg-dim" stroke-dasharray="4 4"');
      }
      if(!isPlan && item.kind==="appliance" && item.travel)
        svg+=line(b.x,y+height,b.x+b.w,y+height);
      const displaySize=Math.min(size,b.w/3.6);
      if(height>=size*.7){
        const idY=overhead?y+size*.9:labelY;
        svg+=label(labelX,idY,item.id+(item.estimated?"*":""),displaySize);
        if(!overhead && b.w>=size*3.8 && height>=size*2.8)
          svg+=label(labelX,labelY+size*.93,item.kind==="beam"?(isPlan?"D "+num(b.d):num(b.z)+" FFL"):num(item.width),size*.69);
      }
    }
    svg+='</g>';
  }
  for(const {item,b,world} of entries){
    const highlighted=highlightedParts(item);
    if(isPlan && swings){
      const outline=M.movement(data,item,world);
      if(outline)svg+=sweptPath(displaySweep(outline,b.run));
    }
    for(const member of M.interior(item)){
      const current=printing?0:partValue(item.id,member.id);
      const active=!printing&&highlighted.has(member.id);
      const keyed=printing?"":' data-draw-id="'+item.id+'" data-part="'+member.id+'" tabindex="0" role="button" aria-pressed="'+active+'" aria-label="'+escaped(member.name)+'"';
      if(member.kind==="slider"){
        if(isPlan){
          const panel=M.slidingPanel(b,item.cornerRadius,member,current);
          const cls="part-front"+(active?" active-item":"");
          svg+='<g class="'+cls+'"'+keyed+'><title>'+escaped(member.name)+'</title>'+
            rect(panel.x,panel.y,panel.w,panel.d,'class="object-line" fill="#aec5a6"')+'</g>';
        }
        continue;
      }
      const p=M.partBounds(data,item,member);
      if(member.kind==="guard"&&isPlan){
        const mark=displayBox(p);
        svg+=rect(mark.x,mark.y,mark.w,mark.d,'class="object-line" fill="#8c9c8c"');
      }
      if(!isPlan){
        const fill=member.kind==="guard"?"#8c9c8c":member.kind==="closure"?"#9fb399":member.kind==="shelf"?"#b9a17f":
          member.kind==="tray"?"#c09868":"#d6e2cc";
        const height=Math.max(3,p.h-(member.kind==="door"?7:0));
        const width=member.kind==="door"?Math.max(4,p.w*(1-.88*current)):p.w;
        const x=member.hinge==="right"?p.x+p.w-width:p.x;
        const cls="part-front"+(current>.03?" part-front-open":"")+(active?" active-item":"");
        svg+='<g class="'+cls+'"'+keyed+'><title>'+escaped(member.name+" · "+member.notes)+'</title>'+
          rect(x,h-p.z-p.h,width,height,'class="object-line" fill="'+fill+
            '" fill-opacity="'+(member.kind==="door"?.45:.76)+'"')+'</g>';
        if(member.levels)for(const shelf of M.rackShelves(data,item,member).slice(1)){
          svg+=line(shelf.x,h-shelf.z,shelf.x+shelf.w,h-shelf.z);
        }
      }else if(swings && (member.kind==="tray"||member.levels||active||current>.01)){
        const range=M.motion(data,item,member);
        if(range)svg+=sweptPath(displaySweep(range,b.run));
        const payload=M.applianceOnTray(data,item,member,printing||current===0?1:current);
        if(payload&&(printing||active||current>.01)){
          const load=displayBox(payload.box);
          svg+=rect(load.x,load.y,load.w,load.d,'class="outline-move"');
          if(payload.door){
            svg+=sweptPath(displaySweep(payload.door,b.run));
            svg+=label(load.x+load.w/2,load.y+load.d/2,payload.appliance.id+" EXT.",size*.55);
          }
        }
      }
    }
  }
  if(measurements){
    svg+='</g>';
    if(elevation)return svg+elevation.markup+'</svg>';
    const text=(x,y,value,font,anchor="middle")=>'<text class="measure-text" text-anchor="'+anchor+
      '" x="'+x+'" y="'+y+'" font-size="'+font+'">'+escaped(value)+'</text>';
    for(const {item,b} of entries.filter(({item})=>M.cabinetKinds.includes(item.kind))){
      const overhead=item.kind==="upper";
      const top=isPlan?b.y:h-b.z-b.h;
      const span=isPlan?b.d:b.h;
      const font=Math.min(size*.7,b.w/6);
      // Give lower, overhead and tall units their own bands on the plan.
      const offset=isPlan?(overhead?span*.29:item.kind==="tall"?span*.54:span*.75):font*1.64;
      const y=top+offset;
      const tick=6;
      svg+=line(b.x,y,b.x+b.w,y)+line(b.x-tick,y+tick,b.x+tick,y-tick)+
        line(b.x+b.w-tick,y+tick,b.x+b.w+tick,y-tick)+
        text(b.x+b.w/2,y-font*.28,item.id+" · "+num(b.w),font);
      if(!isPlan||!overhead){
        svg+=text(b.x+b.w/2,y+font*1.22,(isPlan?"D ":"H ")+num(span),font*.83);
      }
    }
  }
  return svg+'</svg>';
}

function showDrawing(data=plan) {
  const measurements=$("measurements").checked;
  $("stage").innerHTML=view==="iso"?globalThis.KitchenIso.render(data,M,{angle:$("iso-angle").value,
    cutaway:$("iso-cutaway").checked,selected,part:selectedPart,progress,
    highlighted:highlightedParts(data.items.find(item=>item.id===selected))}):
    drawing(data,view,{swings:$("swings").checked,issues:M.warnings(data),fixedFrame:gesture?.frame,measurements});
  $("stage").classList?.toggle("full-elevation-stage",measurements&&(view==="main"||view==="peninsula"));
}
function choose(id,{draw=true,part=null}={}) {
  selected=id;
  const item=plan.items.find(row=>row.id===id);
  selectedPart=partGroup(item,part)?.id??null;
  if (item && (view==="main"||view==="peninsula") && item.run!==view) view=item.run;
  render({draw});
}
function activatePart(id,part){
  if(!part){choose(id);return;}
  const item=plan.items.find(row=>row.id===id);
  const active=item&&M.interior(item).find(row=>row.id===part);
  if(id===selected&&active&&M.doorPartners(item,active).some(row=>row.id===selectedPart)){
    togglePart(id,part);
  }else choose(id,{part});
}
function field(labelText,name,value,opts={}) {
  const wide=opts.wide?' class="wide"':'';
  const kind=opts.type||"number";
  let attrs=' name="'+name+'"';
  if(kind==="number")attrs+=' min="'+(opts.min??0)+'" max="30000" step="any" required';
  const body=kind==="select"?'<select'+attrs+'>'+opts.options.map(([k,v])=>'<option value="'+escaped(k)+'"'+
    (k===value?" selected":"")+'>'+escaped(v)+'</option>').join("")+'</select>':
    kind==="textarea"?'<textarea'+attrs+' rows="2" maxlength="400">'+escaped(value)+'</textarea>':
    '<input'+attrs+' type="'+kind+'" value="'+escaped(value)+'"'+(kind==="text"?' maxlength="100"'+(opts.required?' required':''):'')+'>';
  return '<label'+wide+'>'+labelText+body+'</label>';
}
function check(name,text,value){
  return '<label class="wide check"><input type="checkbox" name="'+name+'"'+(value?" checked":"")+'> '+text+'</label>';
}
function partGroup(item,id){
  const current=item&&M.interior(item).find(part=>part.id===id);
  if(!current)return null;
  const members=M.doorPartners(item,current).sort((a,b)=>a.left-b.left);
  if(members.length===1)return {...current,members};
  const names=[...new Set(members.map(part=>part.name))];
  return {...members[0],kind:"door-pair",name:names.length===1?names[0]:"Double doors",
    bottom:Math.min(...members.map(part=>part.bottom)),top:Math.max(...members.map(part=>part.top)),
    left:members[0].left,right:Math.max(...members.map(part=>part.right)),
    notes:[...new Set(members.map(part=>part.notes).filter(Boolean))].join("\n"),members};
}
function partGroups(item){
  const parts=M.interior(item);
  return parts.map(part=>partGroup(item,part.id)).filter((group,i)=>group.id===parts[i].id);
}
function withPartDraft(item,group,draft){
  const original=new Map(group.members.map(part=>[part.id,part]));
  const mapRange=(value,from,to,low,high)=>low+(value-from)*(high-low)/(to-from);
  return {...item,parts:M.interior(item).map(part=>{
    if(!original.has(part.id))return part;
    if(group.members.length===1){
      const {members,...updated}=draft;
      return updated;
    }
    return {...part,
      name:draft.name===group.name?part.name:draft.name,
      notes:draft.notes===group.notes?part.notes:draft.notes,
      left:mapRange(part.left,group.left,group.right,draft.left,draft.right),
      right:mapRange(part.right,group.left,group.right,draft.left,draft.right),
      bottom:mapRange(part.bottom,group.bottom,group.top,draft.bottom,draft.top),
      top:mapRange(part.top,group.bottom,group.top,draft.bottom,draft.top)};
  })};
}
function partFromFields(item,current,form){
  const f=new FormData(form), draft={...current};
  draft.name=f.get("name").trim();
  draft.notes=f.get("notes").trim();
  for(const [name,unit] of [["bottom",item.height],["top",item.height],["left",100],["right",100],["travel",1]]){
    if(!f.has(name))continue;
    const raw=f.get(name);
    if(!raw.trim()||!Number.isFinite(Number(raw)))throw new Error("Enter a valid value for "+name+".");
    draft[name]=Number(raw)/unit;
  }
  if(f.has("hinge"))draft.hinge=f.get("hinge");
  if(draft.bottom<0||draft.top>1+.051/item.height||draft.bottom>=Math.min(1,draft.top))
    throw new Error("Part bottom must be lower than its top and both must be inside the cabinet.");
  if(draft.left<0||draft.right>1||draft.left>=draft.right)
    throw new Error("Use left and right positions between 0 and 100%, with left below right.");
  if(draft.travel<0||draft.travel>30000)throw new Error("Enter a valid travel distance.");
  if(!draft.name)throw new Error("Enter a part name.");
  draft.top=Math.min(1,draft.top);
  return draft;
}
function updatePartPreview(form){
  const item=plan.items.find(row=>row.id===selected);
  const current=partGroup(item,selectedPart);
  const pane=$("part-preview-drawing"), message=$("part-preview-message");
  if(!current||!pane||!message)return;
  try{
    const draft=partFromFields(item,current,form);
    const preview=withPartDraft(item,current,draft);
    pane.innerHTML=globalThis.KitchenSpec.partDetail(plan,M,preview,partGroup(preview,current.id));
    message.textContent="";
    message.hidden=true;
  }catch(error){
    message.textContent=error.message+" Showing the last valid dimensions.";
    message.hidden=false;
  }
}
function inspector() {
  const item=plan.items.find(row=>row.id===selected);
  if(!item){
    $("inspector").innerHTML='<h2>Room setup</h2><p class="muted">Dimensions in mm</p><form id="room-edit"><div class="field-grid">'+
      field("Project name","name",plan.name,{type:"text",wide:true,required:true})+
      field("Room width","width",plan.room.width,{min:1})+field("Room depth","depth",plan.room.depth,{min:1})+
      field("Ceiling height","height",plan.room.height,{min:1})+
      field("Main wall setback","mainBack",plan.room.mainBack)+
      field("Peninsula setback","peninsulaBack",plan.room.peninsulaBack)+
      check("estimated","Room measurements need confirmation",plan.room.estimated)+
      '</div><button class="primary" type="submit">Apply room</button></form>';
    return;
  }
  const hosts=plan.items.filter(row=>row.id!==item.id&&!row.parent&&M.cabinetKinds.includes(row.kind))
    .map(row=>[row.id,row.name+" · "+M.runs[row.run]]);
  const parts=partGroups(item),focus=partGroup(item,selectedPart);
  const interior=M.cabinetKinds.includes(item.kind)?'<section class="interior"><h3>Cabinet interior</h3>'+
    '<div class="interior-list">'+parts.map(member=>'<button type="button" data-member="'+member.id+
      '" aria-pressed="'+(member.id===selectedPart)+'">'+escaped(member.name)+
      (member.notes?'<small>'+escaped(member.notes)+'</small>':'')+'</button>').join("")+'</div>'+
    (focus?'<div class="part-editor"><form id="part-edit"><div class="field-grid">'+field("Part name","name",focus.name,{type:"text",wide:true,required:true})+
      (focus.kind==="guard"?"":field("Bottom in cabinet (mm)","bottom",Number((focus.bottom*item.height).toFixed(1)))+
      field("Top in cabinet (mm)","top",Number((focus.top*item.height).toFixed(1)))+
      field(focus.kind==="slider"?"Start along end opening (%)":"Left in cabinet (%)","left",Number((focus.left*100).toFixed(1)))+
      field(focus.kind==="slider"?"End along end opening (%)":"Right in cabinet (%)","right",Number((focus.right*100).toFixed(1))))+
      (focus.kind==="door"?field("Hinge as drawn","hinge",focus.hinge,{type:"select",wide:true,options:[["left","Left"],["right","Right"]]}):"")+
      (["drawer","tray"].includes(focus.kind)?field("Travel (mm)","travel",focus.travel,{wide:true}):"")+
      field("Storage or installation notes","notes",focus.notes,{type:"textarea",wide:true})+
      '</div><button class="primary" type="submit">Apply part</button></form>'+
      '<figure class="part-preview"><div id="part-preview-drawing">'+globalThis.KitchenSpec.partDetail(plan,M,item,focus)+
      '</div><figcaption id="part-preview-message" class="part-preview-message" hidden></figcaption></figure></div>':"")+
    '</section>':"";
  $("inspector").innerHTML='<h2>'+escaped(item.name)+'</h2><p class="muted">'+item.id+' · Dimensions in mm</p>'+interior+
    '<form id="item-edit"><div class="field-grid">'+
    field("Name","name",item.name,{type:"text",wide:true,required:true})+
    field("Model","model",item.model,{type:"text",wide:true})+
    field("Run","run",item.run,{type:"select",wide:true,options:Object.entries(M.runs)})+
    (M.fixtureKinds.includes(item.kind)?field("Inside cabinet","parent",item.parent,
      {type:"select",wide:true,options:[["","Freestanding"],...hosts]}):"")+
    field(item.parent?"X in cabinet":"X from plan left","x",item.x)+
    field(item.parent?"Inset in cabinet":"Back offset","offset",item.offset)+
    field("Width","width",item.width,{min:1})+field("Depth","depth",item.depth,{min:1})+
    (item.endExtension?field("Joined end width","endExtension",item.endExtension,{min:1,wide:true}):"")+
    (item.cornerRadius?field("Front corner radius","cornerRadius",item.cornerRadius,{min:1,wide:true}):"")+
    field("Height","height",item.height,{min:1})+field("Height from floor","z",item.z)+
    (["upper","tall"].includes(item.kind)?check("toCeiling","Fit cabinet to ceiling",item.toCeiling):"")+
    (item.kind==="fridge"?field("Hinge on plan","hinge",item.hinge,
      {type:"select",wide:true,options:[["left","Left"],["right","Right"]]}):
      ["base","appliance","tall"].includes(item.kind)?field("Pull-out travel","travel",item.travel,{wide:true}):"")+
    (["sink","induction","gas"].includes(item.kind)?
      field("Cutout width","cutWidth",item.cutWidth)+field("Cutout depth","cutDepth",item.cutDepth)+
      field("Minimum base width","minBase",item.minBase,{wide:true}):"")+
    check("estimated","Measurements or placement need confirmation",item.estimated)+
    field("Installation notes","notes",item.notes,{type:"textarea",wide:true})+
    '</div><div class="edit-actions"><button type="submit" class="primary">Apply</button>'+
    '<button type="button" id="remove" class="danger">Remove</button></div></form>';
}
function warningsMarkup(issues,interactive=false) {
  return '<ul class="warning-list">'+issues.map(issue=>'<li class="'+issue.level+'">'+
    (interactive&&issue.ids.length?'<button type="button" data-warning="'+issue.ids[0]+'">':"")+
    '<strong>'+({conflict:"Clash",review:"Check",estimate:"Estimate"})[issue.level]+' · </strong>'+escaped(issue.message)+
    (interactive&&issue.ids.length?"</button>":"")+'</li>').join("")+'</ul>';
}
function render({draw=true}={}) {
  $("project-name").textContent=plan.name;
  $("project-size").textContent=[plan.room.width,plan.room.depth,plan.room.height].map(num).join(" × ")+" mm · "+
    (plan.room.estimated?"Room dimensions to confirm":"Room dimensions confirmed");
  $("undo").disabled=!history.length;
  $("redo").disabled=!future.length;
  $("room-mode").setAttribute("aria-pressed",String(selected===null));
  for(const button of $("views").querySelectorAll("button"))
    button.setAttribute("aria-pressed",String(view===button.dataset.view));
  $("iso-options").hidden=view!=="iso";
  $("measure-toggle").hidden=view==="iso";
  $("inventory").innerHTML=Object.entries(M.runs).map(([run,name])=>'<h3>'+name+'</h3>'+
    plan.items.filter(item=>item.run===run).map(item=>'<button type="button" data-id="'+item.id+
      '" aria-pressed="'+(selected===item.id)+'"><span class="code">'+item.id+'</span><span>'+
      escaped(item.name)+(item.estimated?" *":"")+'</span></button>').join("")).join("");
  $("drawing-hint").textContent=(view==="iso"?"Select a door, drawer or tray, then click it again to open or close it. Use the angle menu to see the other run.":view==="plan"?
    "Main wall is mirrored in this view. Exact positions and quote drawings use room coordinates.":
    "Drag an item to move it. Select it for exact dimensions.")+" * Estimated.";
  inspector();
  const issues=M.warnings(plan), clashes=issues.filter(issue=>issue.level==="conflict").length;
  $("warning-title").textContent=clashes?clashes+" clashes · "+issues.length+" total checks":issues.length+" items to check";
  $("warnings").innerHTML=issues.length?warningsMarkup(issues,true):'<p>No fit issues detected.</p>';
  if(draw)showDrawing();
}

function nextId() {
  let i=1;
  while(plan.items.some(item=>item.id==="K"+i))i++;
  return "K"+i;
}
$("add-kind").innerHTML=Object.entries(M.types).map(([id,def])=>'<option value="'+id+'">'+escaped(def[0])+'</option>').join("");
$("add-item").addEventListener("submit",e=>{
  e.preventDefault();
  const run=$("add-run").value, kind=$("add-kind").value;
  const next=clone(plan);
  const candidate=M.fitCeiling(M.make(nextId(),kind,run,20,{toCeiling:kind==="tall"}),plan.room.height);
  const same=next.items.filter(item=>item.run===run&&!item.parent&&item.kind===kind);
  if (same.length) {
    const edge=Math.max(...same.map(item=>item.x+item.width));
    if(edge+candidate.width<=next.room.width)candidate.x=edge;
  }
  next.items.push(candidate);
  selected=candidate.id;
  selectedPart=null;
  if(view==="main"||view==="peninsula")view=run;
  commit(next,"Item added.");
});
$("inspector").addEventListener("submit",e=>{
  e.preventDefault();
  const f=new FormData(e.target), next=clone(plan);
  if(e.target.id==="room-edit"){
    next.name=f.get("name").trim();
    for(const prop of ["width","depth","height","mainBack","peninsulaBack"])next.room[prop]=Number(f.get(prop));
    next.room.estimated=f.has("estimated");
    next.items=next.items.map(item=>M.fitCeiling(item,next.room.height));
    commit(next,"Room updated.");
    return;
  }
  const item=next.items.find(row=>row.id===selected);
  if(!item)return;
  if(e.target.id==="part-edit"){
    const group=partGroup(item,selectedPart);
    if(!group)return;
    try{item.parts=withPartDraft(item,group,partFromFields(item,group,e.target)).parts;}
    catch(error){status(error.message);return;}
    commit(next,"Cabinet part updated.");
    return;
  }
  for(const p of ["name","model","notes","run","parent","hinge"])if(f.has(p))item[p]=f.get(p).trim();
  for(const p of ["x","offset","width","depth","height","z","travel","cutWidth","cutDepth","minBase","cornerRadius","endExtension"])
    if(f.has(p))item[p]=Number(f.get(p));
  item.estimated=f.has("estimated");
  if(["upper","tall"].includes(item.kind))item.toCeiling=f.has("toCeiling");
  if(item.toCeiling)item.height=M.fitCeiling(item,next.room.height).height;
  for(const host of next.items)for(const member of host.parts??[])
    if(member.appliance===item.id&&host.id!==item.parent)member.appliance="";
  if(item.parent)item.run=next.items.find(row=>row.id===item.parent).run;
  for(const row of next.items)if(row.parent===item.id)row.run=item.run;
  if(commit(next,"Item updated.")&&(view==="main"||view==="peninsula")&&view!==item.run){
    view=item.run;
    render();
  }
});
$("inspector").addEventListener("input",e=>{
  const form=e.target.closest("#part-edit");
  if(form)updatePartPreview(form);
});
$("inspector").addEventListener("click",e=>{
  const button=e.target.closest("[data-member]");
  if(button){
    const member=button.dataset.member;
    activatePart(selected,member);
    $("inspector").querySelector('[data-member="'+member+'"]')?.focus();
    return;
  }
  if(e.target.id!=="remove")return;
  const next=clone(plan);
  const ids=new Set([selected,...next.items.filter(row=>row.parent===selected).map(row=>row.id)]);
  next.items=next.items.filter(row=>!ids.has(row.id));
  for(const row of next.items)for(const member of row.parts??[])
    if(ids.has(member.appliance))member.appliance="";
  selected=null;
  selectedPart=null;
  commit(next,ids.size>1?"Cabinet and its contents removed.":"Item removed.");
});
$("inventory").addEventListener("click",e=>{
  const button=e.target.closest("[data-id]");
  if(button)choose(button.dataset.id);
});
$("warnings").addEventListener("click",e=>{
  const button=e.target.closest("[data-warning]");
  if(button){ choose(button.dataset.warning); $("warning-panel").open=true; }
});
$("room-mode").addEventListener("click",()=>choose(null));
$("views").addEventListener("click",e=>{
  const button=e.target.closest("[data-view]");
  if(button){view=button.dataset.view;render();}
});
$("swings").addEventListener("change",()=>showDrawing());
$("measurements").addEventListener("change",()=>showDrawing());
$("iso-angle").addEventListener("change",()=>showDrawing());
$("iso-cutaway").addEventListener("change",()=>showDrawing());
$("undo").addEventListener("click",()=>undo());
$("redo").addEventListener("click",()=>undo(true));
document.addEventListener("keydown",e=>{
  if(e.key==="Escape"&&gesture){cancelGesture();return;}
  if(e.target.closest("input,textarea,select")||!(e.ctrlKey||e.metaKey))return;
  if(["z","y"].includes(e.key.toLowerCase())){
    e.preventDefault();
    undo(e.shiftKey||e.key.toLowerCase()==="y");
  }
});
function point(e, matrix) {
  const coordinates=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix);
  return {x:coordinates.x,y:coordinates.y};
}
function cancelGesture() {
  if(!gesture)return;
  const pointer=gesture.pointer;
  gesture=null;
  if($("stage").hasPointerCapture(pointer))$("stage").releasePointerCapture(pointer);
  showDrawing();
}
$("stage").addEventListener("pointerdown",e=>{
  const g=e.target.closest("[data-draw-id]");
  if(!g||e.button!==0||gesture)return;
  const matrix=g.ownerSVGElement.getScreenCTM()?.inverse();
  if(!matrix)return;
  const item=plan.items.find(row=>row.id===g.dataset.drawId);
  if(!item)return;
  const member=g.dataset.part??null;
  const active=M.interior(item).find(row=>row.id===member);
  const repeat=selected===item.id&&(selectedPart===member||
    active&&M.doorPartners(item,active).some(row=>row.id===selectedPart));
  gesture={pointer:e.pointerId,matrix,frame:g.ownerSVGElement.getAttribute("viewBox"),
    at:point(e,matrix),item,member,repeat,preview:null,moved:false};
  $("stage").setPointerCapture(e.pointerId);
  if(!repeat)choose(item.id,{draw:false,part:member});
});
$("stage").addEventListener("pointermove",e=>{
  if(!gesture||e.pointerId!==gesture.pointer)return;
  const p=point(e,gesture.matrix), source=gesture.item, dx=p.x-gesture.at.x, dy=p.y-gesture.at.y;
  if(!gesture.preview&&Math.hypot(dx,dy)<5)return;
  gesture.moved=true;
  if(view==="iso"||gesture.member)return;
  const next=clone(plan);
  const item=next.items.find(row=>row.id===source.id);
  const step=$("snap").checked?5:1;
  const snap=n=>Math.max(0,Math.min(30000,Math.round(n/step)*step));
  const deltaX=view==="plan"&&source.run==="main"?-dx:dx;
  item.x=Math.abs(deltaX)>0.01?snap(source.x+deltaX):source.x;
  if(view==="plan")item.offset=Math.abs(dy)>0.01?snap(source.offset+(source.run==="main"?-dy:dy)):source.offset;
  else {
    item.z=Math.abs(dy)>0.01?snap(source.z-dy):source.z;
    if(item.toCeiling)item.height=M.fitCeiling(item,next.room.height).height;
  }
  gesture.preview=next;
  showDrawing(next);
});
$("stage").addEventListener("pointerup",e=>{
  if(!gesture||e.pointerId!==gesture.pointer)return;
  const {preview:next,member,repeat,moved,item}=gesture;
  cancelGesture();
  if(next)commit(next,"Item moved.");
  else if(member&&repeat&&!moved)activatePart(item.id,member);
});
$("stage").addEventListener("pointercancel",cancelGesture);
$("stage").addEventListener("lostpointercapture",cancelGesture);
$("stage").addEventListener("keydown",e=>{
  const group=e.target.closest("[data-draw-id]");
  if(group&&(e.key==="Enter"||e.key===" ")){
    e.preventDefault();
    const {drawId,part}=group.dataset;
    activatePart(drawId,part);
    if(part)$("inspector").querySelector('[data-member="'+selectedPart+'"]')?.focus();
    else $("inspector").querySelector("input")?.focus();
  }
});

$("save").addEventListener("click",()=>{
  const data=new Blob([JSON.stringify(plan,null,2)],{type:"application/json"});
  const url=URL.createObjectURL(data), a=document.createElement("a");
  a.href=url;
  a.download=(plan.name.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"kitchen")+".json";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),5000);
  status("Kitchen JSON saved.");
});
$("import").addEventListener("click",()=>$("file").click());
$("file").addEventListener("change",async e=>{
  const file=e.target.files[0];
  e.target.value="";
  if(!file)return;
  try{
    if(file.size>2000000)throw new Error("This kitchen JSON file is too large.");
    const next=M.validate(M.revisePeninsulaStorage(M.validate(JSON.parse(await file.text()))));
    selected=null;
    selectedPart=null;
    progress.clear();
    animations.clear();
    commit(next,"Kitchen imported. Use Undo to restore the previous design.");
  }catch(error){status(error.message);}
});
function drawingSet(){
  const issues=M.warnings(plan);
  const banner='<p class="quote-meta">'+(issues.length?"Draft for review · ":"")+
    'Dimensions in mm · Use written dimensions · Carpenter to verify site measurements, appliance clearances and hardware before fabrication</p>';
  const pages=[["plan","Top view"],["main","Main wall elevation"],["peninsula","Peninsula elevation"]];
  const output=pages.map(([mode,title])=>'<article class="quote-sheet"><h2>'+escaped(plan.name)+' · '+title+
    '</h2>'+banner+drawing(plan,mode,{printing:true,measurements:true,issues})+
    (mode==="plan"?'<p class="quote-meta">Dashed outlines show overhead cabinets, tray extension and estimated door swings. A05 EXT. marks the proposed microwave position. The aisle may narrow when a tray is open. * Estimate.</p>':'')+
    '</article>').join("");
  const rows=plan.items.map(item=>{
    const b=M.bounds(plan,item);
    const values=[item.id,item.name+(item.estimated?" *":""),M.runs[b.run],
      [item.width,item.depth,item.height].map(num).join(" × "),
      [b.x,b.y,b.z].map(num).join(" / "),item.cutWidth&&item.cutDepth?num(item.cutWidth)+" × "+num(item.cutDepth):"—",
      [item.model,item.cornerRadius?"R"+num(item.cornerRadius)+" front corner":"",
        item.endExtension?num(item.width-item.endExtension)+" mm door section + "+num(item.endExtension)+" mm joined end.":"",
        item.travel?num(item.travel)+" mm tray travel":"",item.notes].filter(Boolean).join(" · ")];
    return '<tr>'+values.map(v=>'<td>'+escaped(v)+'</td>').join("")+'</tr>';
  }).join("");
  const storage=plan.items.flatMap(item=>M.interior(item).filter(member=>member.notes).flatMap(member=>{
    const p=M.partBounds(plan,item,member);
    const row=(name,b,notes)=>[item.id,item.name,name,[b.w,b.d,b.h].map(num).join(" × "),num(b.z),member.travel?num(member.travel):"—",notes];
    const physical=member.kind==="door"?{...p,d:Math.min(18,item.width*.06,item.depth*.07,item.height*.07)}:p;
    return [row(member.name,physical,member.notes),
      ...M.rackShelves(plan,item,member).map((s,i)=>row(member.name+" shelf "+(i+1),s,""))]
      .map(values=>'<tr>'+values.map(v=>'<td>'+escaped(v)+'</td>').join("")+'</tr>');
  })).join("");
  const spec=globalThis.KitchenSpec;
  const details=Object.entries(M.runs).map(([run,title])=>{
    const cabinets=spec.cabinets(plan,M,run);
    let pages="";
    for(let i=0;i<cabinets.length;i+=4){
      pages+='<article class="quote-sheet"><h2>'+escaped(title)+' · Cabinet details'+
        (cabinets.length>4?' ('+(Math.floor(i/4)+1)+')':"")+'</h2>'+banner+
        '<div class="spec-grid">'+cabinets.slice(i,i+4).map(item=>spec.detail(plan,M,item)).join("")+'</div></article>';
    }
    return pages;
  }).join("");
  return output+details+'<article class="quote-sheet"><h2>'+escaped(plan.name)+' · Isometric overview</h2>'+banner+
    globalThis.KitchenIso.render(plan,M,{printing:true,cutaway:true,angle:"peninsula"})+'</article>'+
    '<article class="quote-sheet"><h2>'+escaped(plan.name)+' · Item schedule</h2>'+banner+
    '<p class="quote-meta">Positions are measured from the left edge, upper edge and floor of the room.</p>'+
    '<table class="quote-table"><thead><tr><th>ID</th><th>Item</th><th>Run</th><th>W × D × H</th><th>Left / top / floor height</th>'+
    '<th>Cutout W × D</th><th>Model and notes</th></tr></thead><tbody>'+rows+'</tbody></table>'+
    '<h3>Fit checks and measurements to confirm</h3>'+
    (issues.length?warningsMarkup(issues):'<p class="quote-warn">No fit issues detected.</p>')+'</article>'+
    '<article class="quote-sheet"><h2>'+escaped(plan.name)+' · Cabinet storage</h2>'+banner+
    '<table class="quote-table"><thead><tr><th>ID</th><th>Cabinet</th><th>Part</th><th>W × D × H</th><th>Bottom from floor</th>'+
    '<th>Travel</th><th>Storage or installation notes</th></tr></thead><tbody>'+storage+'</tbody></table></article>';
}
function preparePrint(){
  const markup=drawingSet();
  $("preview").innerHTML=markup;
  $("print-output").innerHTML=markup;
}
$("print").addEventListener("click",()=>{preparePrint();$("print-dialog").showModal();});
$("close-print").addEventListener("click",()=>$("print-dialog").close());
$("system-print").addEventListener("click",()=>window.print());
window.addEventListener("beforeprint",()=>{$("print-output").innerHTML=drawingSet();});
render();
if(initialNotice)status(initialNotice);
})();

