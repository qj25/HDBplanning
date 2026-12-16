/* Kitchen geometry uses millimetres. X increases left to right on the floor plan. */
(function (root) {
  "use strict";

  const types = {
    base: ["Base cabinet", 600, 600, 900, 0],
    upper: ["Upper cabinet", 600, 350, 720, 1500],
    tall: ["Tall cabinet", 600, 600, 2600, 0],
    fridge: ["Fridge", 595, 676, 1860, 0],
    sink: ["Sink", 720, 440, 220, 680],
    induction: ["Induction hob", 740, 430, 60, 840],
    gas: ["Gas hob", 600, 510, 60, 840],
    hood: ["Hood", 900, 430, 122, 1580],
    appliance: ["Countertop appliance", 450, 370, 300, 1000],
    opening: ["Door or window", 800, 100, 2100, 0],
    beam: ["Ceiling beam", 1000, 273, 372, 2228],
    panel: ["Side panel", 16, 600, 2600, 0],
    service: ["Service point", 40, 40, 40, 400],
  };
  const runs = { main: "Main wall", peninsula: "Peninsula" };
  const fixtureKinds = ["sink", "induction", "gas", "appliance"];
  const cabinetKinds = ["base", "upper", "tall"];
  const partKinds = ["door", "slider", "drawer", "tray", "shelf", "closure", "guard"];
  const peninsulaFrontWidth = 810;
  const storageExtension = 70;
  const previousExtension = 150;
  const storageRadius = 50;


  const landingPanelNotes = "Landing-mounted panel up to the finished ceiling. Maintain fridge ventilation and service access.";

  function part(id, kind, name, bottom, top, notes, options = {}) {
    return {id, kind, name, bottom, top, notes, left:0, right:1, hinge:"left", travel:0, appliance:"", ...options};
  }

  function interior(item) {
    if (item.parts) return item.parts;
    if (!cabinetKinds.includes(item.kind)) return [];
    return [part("door", "door", "Cabinet door", .04, .96, ""),
      part("shelf", "shelf", "Adjustable shelf", .48, .50, "")];
  }

  function doorPartners(item,member) {
    if(member.kind!=="door")return [member];
    const partners=interior(item).filter(other=>other.kind==="door"&&(
      member.pair ? other.pair===member.pair :
        other.id===member.id || (!other.pair&&other.hinge!==member.hinge&&
          other.bottom===member.bottom&&other.top===member.top&&
          (other.right<=member.left||member.right<=other.left))));
    return partners;
  }

  function rackLevels(cabinet,member) {
    const count=member.levels??0;
    if(!count)return [];
    const start=cabinet.height*member.bottom;
    const span=cabinet.height*(member.top-member.bottom);
    return Array.from({length:count},(_,i)=>start+span*i/count);
  }

  function rackShelves(plan,cabinet,member) {
    const b=partBounds(plan,cabinet,member);
    return rackLevels(cabinet,member).map(z=>({...b,z:cabinet.z+z,h:Math.min(18,b.h)}));
  }

  function partBounds(plan, cabinet, member) {
    const b = bounds(plan,cabinet);
    if(member.kind==="slider")return slidingPanel(b,cabinet.cornerRadius,member);
    if(cabinet.cornerRadius&&!cabinet.endExtension&&member.kind==="shelf") {
      const edge=carcass(b);
      return {...b,x:b.x+edge,y:b.y+edge,w:b.w-4*edge,d:b.d-cabinet.cornerRadius-2*edge,
        z:b.z+b.h*member.bottom,h:b.h*(member.top-member.bottom)};
    }
    if(member.kind==="guard"){
      const fridge=plan.items.find(item=>item.kind==="fridge"&&item.run===b.run);
      const onLeft=!fridge||bounds(plan,fridge).x<b.x+b.w/2;
      const width=Math.min(16,b.w);
      const x=onLeft?b.x:b.x+b.w-width, z=b.z+b.h;
      const frontCabinet=member.frontAlignedWith&&plan.items.find(item=>
        item.id===member.frontAlignedWith&&item.run===b.run&&cabinetKinds.includes(item.kind));
      const front=frontCabinet&&bounds(plan,frontCabinet);
      const d=front?Math.max(0,b.run==="main"?b.y+b.d-front.y:front.y+front.d-b.y):b.d;
      const panel={...b,x,y:b.run==="main"?b.y+b.d-d:b.y,w:width,d,z};
      const obstructions=plan.items.filter(item=>item.kind==="beam"&&item.run===b.run)
        .map(item=>bounds(plan,item)).filter(beam=>beam.z+beam.h>z&&intersects(panel,beam));
      const top=Math.min(plan.room.height,...obstructions.map(beam=>beam.z));
      return {...panel,h:Math.max(0,top-z)};
    }
    const span = b.w-(member.kind==="door"?(cabinet.endExtension??0):0);
    const edge = Math.min(18,span*.05), inner = span-2*edge;
    if(cabinet.endExtension&&member.kind==="shelf"){
      const frontInset=Math.max(cabinet.cornerRadius,Math.min(50,b.d*.2));
      const backInset=Math.min(40,(b.d-frontInset)*.1);
      return {...b,x:b.x+edge+inner*member.left,y:b.y+backInset,
        w:inner*(member.right-member.left),d:b.d-frontInset-backInset,
        z:b.z+b.h*member.bottom,h:b.h*(member.top-member.bottom)};
    }
    const d = member.kind==="closure" ? b.d : Math.max(1,b.d-Math.min(40,b.d*.1));
    const partBox={x:b.x+edge+inner*member.left,
      y:b.run==="main"?b.y:b.y+b.d-d,z:b.z+b.h*member.bottom,
      w:inner*(member.right-member.left),d,h:b.h*(member.top-member.bottom),run:b.run};
    if(cabinet.beamNotch&&["shelf","closure"].includes(member.kind)){
      const notch=beamCutout(plan,cabinet,b);
      if(notch&&partBox.z>=notch.z)return cutBeam(partBox,notch)[0]??{...partBox,d:0};
    }
    return partBox;
  }

  function carcass(b) {
    return Math.min(18,b.w*.06,b.d*.07,b.h*.07);
  }

  function baseHeight(item,b) {
    if(!item.cornerRadius||item.endExtension)return carcass(b);
    const panels=interior(item).filter(member=>member.kind==="slider");
    return b.h*Math.min(.085,...panels.map(member=>member.bottom));
  }

  function slidingPanel(b,radius,member,progress=0) {
    const t=carcass(b), outer=member.hinge==="right";
    const span=b.d-radius-2*t;
    const shift=(outer?-member.left:1-member.right)*span*progress;
    return {...b,x:b.x+b.w-(outer?1:2)*t,y:b.y+t+member.left*span+shift,
      z:b.z+b.h*member.bottom,w:t,d:(member.right-member.left)*span,h:b.h*(member.top-member.bottom)};
  }

  function extendStorage(storage,extension) {
    return {...storage,width:storage.width+extension,endExtension:extension,cornerRadius:storageRadius};
  }

  function motion(plan,cabinet,member) {
    const b=partBounds(plan,cabinet,member), direction=b.run==="main"?-1:1;
    const face=direction===-1?b.y:b.y+b.d;
    if(member.kind==="door")return {...b,y:face-(direction===-1?b.w:0),d:b.w,shape:"swing",
      hingeX:b.x+(member.hinge==="right"?b.w:0),face,direction,handed:member.hinge};
    if(!["drawer","tray"].includes(member.kind)||!member.travel)return null;
    return {...b,y:face-(direction===-1?member.travel:0),d:member.travel,shape:"tray",face,direction};
  }

  function applianceOnTray(plan,cabinet,member,fraction=1) {
    const appliance=plan.items.find(item=>item.id===member.appliance);
    if(!appliance)return null;
    const b=bounds(plan,appliance), direction=b.run==="main"?-1:1;
    const y=b.y+direction*member.travel*fraction;
    const face=direction===-1?y:y+b.d;
    const microwave=appliance.model.trim().toUpperCase()==="NN-ST21QWYPQ";
    const door=microwave?{...b,y:face-(direction===-1?b.w:0),d:b.w,
      shape:"swing",hingeX:b.x,face,direction,handed:"left"}:null;
    return {appliance,box:{...b,y},door};
  }

  function fitCeiling(item, roomHeight) {
    return item.toCeiling ? {...item,height:Math.max(1,roomHeight-item.z)} : item;
  }

  function make(id, kind, run, x, overrides = {}) {
    const [name, width, depth, height, z] = types[kind];
    return { id, kind, run, name, x, offset: 0, width, depth, height, z,
      estimated: true, travel: 0, hinge: "right", minBase: 0, cutWidth: 0, cutDepth: 0,
      parent: "", model: "", notes: "", ...overrides };
  }

  function sinkUppers(upper, sinkBase, prepBase, prepBottom=1770) {
    const closure=part("closure","closure","Ceiling closure",.975,1,"Fit to the finished ceiling on site.");
    const dryingRack={
      ...upper,x:sinkBase.x,width:sinkBase.width,name:"Dish drying rack",parts:[
        part("drip-tray","shelf","Removable drip tray",.045,.06,"Removable tray below both drying racks."),
        part("drying-rack-lower","shelf","Lower wire drying rack",.15,.162,"Dry plates and bowls above the sink."),
        part("drying-rack-upper","shelf","Upper wire drying rack",.49,.502,"Dry cups and glasses above the sink."),
        closure],
    };
    const prepZ=Math.max(upper.z,prepBottom);
    const prepUpper={
      ...upper,id:"U05",x:prepBase.x,width:prepBase.width,z:prepZ,
      height:Math.max(1,upper.z+upper.height-prepZ),name:"Prep upper",model:"",notes:"",parts:[
        part("door","door","Prep upper door",.015,.975,"Storage for prep items."),
        part("s1","shelf","Daily shelf",.34,.352,"Store frequently used prep items."),
        part("s2","shelf","High shelf",.67,.682,"Store less frequently used items."),
        {...closure}],
    };
    return [dryingRack,prepUpper];
  }

  function starter() {
    const m = (id, kind, x, opts) => {
      const item=make(id,kind,"main",x,opts);
      if(!item.parent)item.x=3241-item.x-item.width;
      return item;
    };
    const p = (id, kind, x, opts) => make(id, kind, "peninsula", x, opts);
    const door=(id,name,low,high,notes,options)=>part(id,"door",name,low,high,notes,options);
    const drawer=(id,name,low,high,notes)=>part(id,"drawer",name,low,high,notes,{travel:380});
    const shelf=(id,name,at,notes)=>part(id,"shelf",name,at,at+.012,notes);
    const closure=part("closure","closure","Ceiling closure",.975,1,"Fit to the finished ceiling on site.");
    const doubleDoors=(low,high,notes)=>[
      door("left","Left door",low,high,notes,{right:.497,pair:"front"}),
      door("right","Right door",low,high,notes,{left:.503,hinge:"right",pair:"front"})];
    const uppers=(daily,rare,oneShelf=false)=>[
      ...doubleDoors(.015,.975,daily+" "+rare),
      ...(oneShelf?[shelf("s1","Middle shelf",.5,daily+" "+rare)]:
        [shelf("s1","Daily shelf",.34,daily),shelf("s2","High shelf",.67,rare)]),closure];
    const rack=(id,name,low,high,notes,levels,travel,openSide)=>
      part(id,"drawer",name,low,high,notes,{levels,travel,openSide});
    const tray=(id,name,height,appliance,notes,travel=450)=>
      part(id,"tray",name,(height-32)/2600,height/2600,notes,{appliance,travel});
    const sinkBase=m("B01", "base", 20, {name:"Sink base", width:800,parts:[
      door("left","Sink door left",.085,.94,"Cleaning supplies in a removable caddy.",{right:.49}),
      door("right","Sink door right",.085,.94,"Keep the sink waste and valves accessible.",{left:.51,hinge:"right"})]});
    const prepBase=m("B02", "base", 820, {name:"Prep drawers", width:400,parts:[
      drawer("tools","Utensil drawer",.77,.96,"Knives, scissors, peelers and measuring tools."),
      drawer("prep","Prep drawer",.45,.75,"Chopping boards, bowls and colanders."),
      drawer("mix","Deep prep drawer",.09,.43,"Mixing bowls and small scales.")]});
    const peninsulaStorage=extendStorage(p("B06", "base", 670+peninsulaFrontWidth, {
      name:"Peninsula storage",width:peninsulaFrontWidth,parts:[
      door("left","Left storage door",.08,.96,"Containers and lids.",{right:.49}),
      door("right","Right storage door",.08,.96,"Platters and serving pieces.",{left:.51,hinge:"right"}),
      shelf("s1","Adjustable shelf",.48,"Separate containers from serving ware.")]}),storageExtension);
    return { version: 1, name: "My kitchen", room: { width: 3241, depth: 2473, height: 2600,
      mainBack: 0, peninsulaBack: 0, estimated: true },
      items: [
        sinkBase,
        prepBase,
        m("B03", "base", 1220, {name:"Hob base", width:800,parts:[
          ...doubleDoors(.085,1-34/900,"Pans and lids above. Stockpots and steamer below."),
          shelf("cooking-shelf","Cookware shelf",.5,"Halfway up the cabinet. Check induction ventilation and clearance above stored items.")]}),
        m("B04", "base", 2020, {name:"Landing cabinet", width:250,parts:[
          rack("sauces","Two-level sauce pull-out",.085,1-34/900,"Use the lower level for taller sauces and the upper level for frequently used jars.",2,380,"right"),
          part("fridge-guard","guard","Fridge-side landing panel",.975,1,
            landingPanelNotes)]}),
        m("A01", "fridge", 2298, { name:"LG fridge", model:"GB-B3445BE",
          estimated:false, hinge:"right", notes:"Confirm hinge, installation clearances and depth on site."}),
        m("T01", "tall", 2920, {name:"Dry pantry", width:300, height:2600,toCeiling:true,parts:[
          rack("pantry-rack","Dry pantry pull-out",.035,.722,"Bulk rice and refills low, staples in the middle, breakfast foods and snacks above.",3,430,"right"),
          rack("upper-drawer","Top drawer, open toward fridge",.73,.975,"Light reserve stock. Access from the side facing the fridge.",1,380,"right"),closure]}),
        ...sinkUppers(make("U01","upper","main",sinkBase.x,{height:1100,toCeiling:true}),sinkBase,prepBase),
        m("A02", "hood", 1170, { name:"EF recirculating hood", model:"EFCH 9214A BK",
          offset:0, estimated:false, notes:"Confirm mounting height, outlet and filter access."}),
        m("U02", "upper", 2070, {name:"Landing upper", width:200,height:1100,toCeiling:true,
          parts:[rack("bottles","Two-level bottle pull-out",.015,.975,"Lighter bottles and seasonings. Keep heavier bottles on the lower level.",2,230,"right"),closure]}),
        m("U03", "upper", 2270, {name:"Cabinet above fridge",width:650,depth:600,z:1930,height:670,toCeiling:true,
          parts:uppers("Serving pieces.","Occasional lightweight cookware.",true),
          notes:"Provisional. Check LG ventilation, hinge and service clearance before sizing."}),
        m("U04", "upper", 1220, {name:"Cabinet above hood",width:850,z:1770,height:830,toCeiling:true,
          parts:uppers("Light items if hood outlet remains clear.","Infrequently used lightweight kitchenware.",true),
          notes:"Provisional. Preserve the hood's recirculation path and filter access."}),
        m("A03", "sink", 40, {name:"Large single-bowl sink", parent:"B01", offset:70,
          minBase:800, notes:"Trial size. Confirm sink, cutout, tap and drain position."}),
        m("A04", "induction", 30, {name:"EF induction hob", model:"HB BI 2722 G", parent:"B03",
          offset:75, estimated:false, cutWidth:680, cutDepth:380, notes:"Confirm ventilation under hob."}),
        p("T02", "tall", 20, {name:"Appliance tower",width:650,height:2600,toCeiling:true,parts:[
          drawer("accessories","Accessory drawer",.04,.145,"Lids, racks, trivet and appliance accessories."),
          tray("pressure","Pressure cooker tray",440,"A07","Check lid and steam path with tray extended."),
          tray("microwave","Microwave tray",900,"A05","Proposed operating position. Verify manufacturer approval, stability and cord travel.",575),
          tray("ninja","Ninja Foodi tray",1370,"A06","Check open lid, steam and cord clearance."),
          door("top","Tower upper cupboard",.70,.97,"Light accessories and occasional use items."),shelf("s1","Upper shelf",.83,"Accessory storage."),closure]}),
        p("B05", "base", 670, {name:"Peninsula drawers", width:peninsulaFrontWidth,parts:[
          drawer("serve","Serving tools",.76,.96,"Serving utensils, trivets and placemats."),
          drawer("table","Tableware drawer",.43,.74,"Serving bowls and plates."),
          drawer("linen","Linen drawer",.09,.41,"Tea towels and table linens.")]}),
        peninsulaStorage,
        p("A05", "appliance", 80, {name:"Panasonic 20 L white microwave", model:"NN-ST21QWYPQ",
          parent:"T02", offset:124,width:440,depth:324,height:258,z:900,
          notes:"Proposed position on fully extended tray. Cabinet pull-out operation is not approved in the Panasonic manual."}),
        p("A06", "appliance", 85, {name:"Ninja Foodi", model:"OP350", parent:"T02",
          offset:70, width:430, depth:360, height:320, z:1370,
          notes:"Confirm clearance with lid open. Follow manufacturer operating instructions."}),
        p("A07", "appliance", 125, {name:"La Gourmet pressure cooker", model:"Healthy Electric 6 L",
          parent:"T02", offset:70, width:350, depth:330, height:350, z:440}),
        m("S01", "service", 350, {name:"Sink waste outlet", notes:"Right side confirmed. Measure exact distance from the right wall."}),
      ].map(item=>{
        if(item.parent && item.run==="main")item.x=800-item.x-item.width;
        return item;
      }) };
  }

  function reviseStorage(plan) {
    const revised=starter();
    const targets=new Set(["B03","B04","T01","U02","U03","U04"]);
    const builtIns=new Map(revised.items.filter(item=>targets.has(item.id)).map(item=>[item.id,item]));
    return {...plan,items:plan.items.map(item=>{
      const after=builtIns.get(item.id);
      return after&&item.kind===after.kind&&item.run===after.run?{...item,parts:after.parts}:item;
    })};
  }

  function reviseDetails(plan) {
    const revised=new Map(starter().items.map(item=>[item.id,item]));
    function match(item){const candidate=revised.get(item.id);return candidate?.kind===item.kind?candidate:null;}
    const oldTower=plan.items.find(item=>item.id==="T02"&&match(item));
    const oldNinja=oldTower?.parts?.find(part=>part.appliance==="A06");
    const oldMicrowave=oldTower?.parts?.find(part=>part.appliance==="A05");
    return {...plan,items:plan.items.map(item=>{
      const candidate=match(item);
      if(!candidate)return item;
      const parts=interior(item);
      if(item.id==="B03"||item.id==="U03"||item.id==="U04"){
        const shelf=candidate.parts.find(part=>part.kind==="shelf");
        return {...item,parts:[...parts.filter(part=>part.kind!=="shelf"),shelf]};
      }
      if(item.id==="B04"){
        const panel=candidate.parts.find(part=>part.kind==="guard");
        return {...item,parts:parts.some(part=>part.kind==="guard")?parts.map(part=>
          part.kind==="guard"?{...part,name:panel.name,notes:panel.notes}:part):[...parts,panel]};
      }
      if(item===oldTower&&oldNinja&&oldMicrowave&&oldMicrowave.top>oldNinja.top)
        return {...item,parts:parts.map(part=>{
          const counterpart=part===oldNinja?oldMicrowave:part===oldMicrowave?oldNinja:null;
          return counterpart?{...part,bottom:counterpart.bottom,top:counterpart.top}:part;
        })};
      if(item.parent==="T02"&&oldNinja&&oldMicrowave&&oldMicrowave.top>oldNinja.top){
        if(item.id==="A05")return {...item,z:oldTower.z+oldTower.height*oldNinja.top};
        if(item.id==="A06")return {...item,z:oldTower.z+oldTower.height*oldMicrowave.top};
      }
      return item;
    })};
  }

  function reviseLandingPanel(plan){
    const panel=starter().items.find(item=>item.id==="B04").parts.find(part=>part.kind==="guard");
    return {...plan,items:plan.items.map(item=>{
      if(item.id==="U03"&&item.kind==="upper")return {...item,depth:600};
      if(item.id!=="B04"||item.kind!=="base")return item;
      const parts=interior(item);
      return {...item,parts:parts.some(part=>part.kind==="guard")?parts.map(part=>
        part.kind==="guard"?{...part,name:panel.name,notes:panel.notes}:part):[...parts,panel]};
    })};
  }

  function reviseSinkUppers(plan) {
    const upper=plan.items.find(item=>item.id==="U01"&&item.kind==="upper"&&item.run==="main"&&
      item.name==="Sink and prep uppers");
    const sinkBase=plan.items.find(item=>item.id==="B01"&&item.kind==="base"&&item.run==="main");
    const prepBase=plan.items.find(item=>item.id==="B02"&&item.kind==="base"&&item.run==="main");
    if (!upper || !sinkBase || !prepBase || prepBase.x+prepBase.width>sinkBase.x ||
        plan.items.length>=300 || plan.items.some(item=>item.id==="U05"||item.parent===upper.id)) return plan;

    const hood=plan.items.find(item=>item.id==="A02"&&item.kind==="hood"&&item.run==="main");
    const prepBottom=Math.max(1770,hood ? hood.z+hood.height : 0);
    if (prepBottom>=upper.z+upper.height) return plan;
    const sections=sinkUppers(upper,sinkBase,prepBase,prepBottom);
    const hoodUpper=plan.items.find(item=>item.id==="U04"&&item.kind==="upper"&&item.run==="main"&&
      item.x===1171&&item.width===900);
    return {...plan,items:plan.items.flatMap(item=>{
      if (item===upper) return sections;
      if (item===hoodUpper && prepBase.x>item.x && prepBase.x<item.x+item.width)
        return [{...item,width:prepBase.x-item.x}];
      return [item];
    })};
  }

  function revisePeninsulaWidths(plan) {
    const tower = plan.items.find(item => item.id === "T02" && item.kind === "tall" && item.run === "peninsula");
    const drawers = plan.items.find(item => item.id === "B05" && item.kind === "base" && item.run === "peninsula");
    const storage = plan.items.find(item => item.id === "B06" && item.kind === "base" && item.run === "peninsula");
    if (tower?.width !== 600 || drawers?.width !== 640 || storage?.width !== 640 ||
        drawers.x !== tower.x + tower.width || storage.x !== drawers.x + drawers.width) return plan;

    const revised = starter().items;
    const towerWidth = revised.find(item => item.id === tower.id).width;
    const baseWidth = peninsulaFrontWidth+storageExtension/2;
    if (tower.x + towerWidth + 2*baseWidth > plan.room.width) return plan;
    return {...plan,items:plan.items.map(item => {
      if (item === tower) return {...item,width:towerWidth};
      if (item === drawers) return {...item,x:tower.x+towerWidth,width:baseWidth};
      if (item === storage) return {...item,x:tower.x+towerWidth+baseWidth,width:baseWidth};
      return item;
    })};
  }

  function reviseJoinedStorage(plan,{includeUnsplit=false}={}) {
    const matches=id=>plan.items.find(item=>item.id===id&&item.kind==="base"&&item.run==="peninsula");
    const storage=matches("B06");
    if(!storage||storage.cornerRadius||storage.depth<=storageRadius/.86)return plan;
    const end=matches("B07");
    if(end?.cornerRadius&&end.parts?.some(member=>member.kind==="slider")&&
        end.width>=storageRadius&&end.x===storage.x+storage.width&&
        ["offset","depth","z","height"].every(key=>end[key]===storage[key])&&
        !plan.items.some(item=>item.parent===end.id)){
      return {...plan,items:plan.items.filter(item=>item!==end)
        .map(item=>item===storage?extendStorage(storage,end.width):item)};
    }
    if(!includeUnsplit||plan.items.some(item=>item.id==="B07"))return plan;
    const drawers=matches("B05"), share=previousExtension/2;
    if(!drawers||drawers.width<=share||storage.width<=share||
        drawers.x+drawers.width!==storage.x)return plan;
    const edge=storage.x+storage.width;
    if(plan.items.some(item=>item.run==="peninsula"&&!item.parent&&cabinetKinds.includes(item.kind)&&
      item.kind!=="upper"&&item!==storage&&item.x+item.width>edge))return plan;
    return {...plan,items:plan.items.map(item=>{
      if(item===drawers)return {...item,width:item.width-share};
      if(item===storage)return extendStorage({...item,x:item.x-share,width:item.width-share},previousExtension);
      return item;
    })};
  }

  function revisePeninsulaStorage(plan,options) {
    const joined=reviseJoinedStorage(plan,options);
    const drawers=joined.items.find(item=>item.id==="B05"&&item.kind==="base"&&item.run==="peninsula");
    const storage=joined.items.find(item=>item.id==="B06"&&item.kind==="base"&&item.run==="peninsula");
    const shift=(previousExtension-storageExtension)/2;
    if(drawers?.width!==peninsulaFrontWidth-shift||storage?.endExtension!==previousExtension||
        storage.width!==peninsulaFrontWidth+storageExtension+shift||
        storage.cornerRadius>storageExtension||drawers.x+drawers.width!==storage.x)return joined;
    return {...joined,items:joined.items.map(item=>{
      if(item===drawers)return {...item,width:peninsulaFrontWidth};
      if(item===storage)return {...item,x:item.x+shift,width:item.width-shift,endExtension:storageExtension};
      return item;
    })};
  }

  function bounds(plan, item, byId = new Map(plan.items.map(unit => [unit.id, unit]))) {
    const host = byId.get(item.parent);
    const run = host?.run ?? item.run;
    const x = (host?.x ?? 0) + item.x;
    const offset = (host?.offset ?? 0) + item.offset;
    const y = run === "main" ? plan.room.depth - plan.room.mainBack - offset - item.depth
      : plan.room.peninsulaBack + offset;
    const tray=host?.parts?.find(member=>member.kind==="tray"&&member.appliance===item.id);
    const z=tray ? host.z+host.height*tray.top : item.z;
    return { x, y, z, w:item.width, d:item.depth, h:item.height, run };
  }

  function intersects(a, b, vertical = false) {
    return a.x < b.x+b.w && b.x < a.x+a.w && a.y < b.y+b.d && b.y < a.y+a.d &&
      (!vertical || (a.z < b.z+b.h && b.z < a.z+a.h));
  }

  function beamCutout(plan,item,b=bounds(plan,item)) {
    if(!item.beamNotch)return null;
    const beam=plan.items.find(row=>row.id===item.beamNotch&&row.kind==="beam"&&row.run===b.run);
    if(!beam)return null;
    const obstruction=bounds(plan,beam);
    if(!intersects(b,obstruction,true)||obstruction.x>b.x||obstruction.x+obstruction.w<b.x+b.w||
        obstruction.z<=b.z||obstruction.z+obstruction.h<b.z+b.h)return null;
    const rear=b.run==="main"?b.y+b.d:b.y;
    if(rear<obstruction.y||rear>obstruction.y+obstruction.d)return null;
    const y=Math.max(b.y,obstruction.y), d=Math.min(b.y+b.d,obstruction.y+obstruction.d)-y;
    if(d>=b.d)return null;
    return {...b,y,d,z:obstruction.z,h:b.z+b.h-obstruction.z};
  }

  function cutBeam(box,cutout) {
    if(!cutout||!intersects(box,cutout,true))return [box];
    const cutBottom=Math.max(box.z,cutout.z);
    const front=box.run==="main"
      ? {...box,d:Math.max(0,cutout.y-box.y)}
      : {...box,y:cutout.y+cutout.d,d:Math.max(0,box.y+box.d-cutout.y-cutout.d)};
    return [{...box,h:cutBottom-box.z},{...front,z:cutBottom,h:box.z+box.h-cutBottom}]
      .filter(piece=>piece.d>0&&piece.h>0);
  }

  function movement(plan, item, box) {
    if (item.kind === "fridge") {
      const hingeX = box.x + (item.hinge === "right" ? box.w : 0);
      const face = box.run === "main" ? box.y : box.y + box.d;
      return { x:box.x, y:face - (box.run === "main" ? box.w : 0), w:box.w, d:box.w,
        z:box.z, h:box.h, shape:"swing", hingeX, face,
        direction:box.run === "main" ? -1 : 1, handed:item.hinge };
    }
    if (item.travel <= 0) return null;
    const host = plan.items.find(row => row.id === item.parent);
    const front = host ? bounds(plan, host) : box;
    const face = box.run === "main" ? front.y : front.y + front.d;
    return { x:box.x, y:face - (box.run === "main" ? item.travel : 0), w:box.w, d:item.travel,
      z:box.z, h:box.h, shape:"tray" };
  }

  function warnings(plan) {
    const messages = [];
    const add = (level, ids, message) => messages.push({ level, ids, message });
    const map = new Map(plan.items.map(item => [item.id,item]));
    const entries = plan.items.map(item => {
      const box=bounds(plan,item,map);
      return {item,box,solids:cutBeam(box,beamCutout(plan,item,box))};
    });
    const hits=(box,entry)=>entry.solids.some(solid=>intersects(box,solid,true));
    const outside = box => box.x < 0 || box.y < 0 || box.x + box.w > plan.room.width ||
      box.y + box.d > plan.room.depth;
    if (plan.room.estimated) add("estimate", [], "Check provisional room dimensions and site fitting on site.");
    for (const {item,box} of entries) {
      const host = map.get(item.parent);
      if (item.estimated) add("estimate",[item.id],item.name + ": confirm provisional dimensions or position.");
      if (outside(box) || box.z+box.h > plan.room.height)
        add("conflict",[item.id],item.name + " extends beyond the room.");
      if (fixtureKinds.includes(item.kind) && item.parent && host) {
        if (item.x < 0 || item.x+item.width > host.width || item.offset+item.depth > host.depth ||
            item.minBase > host.width || (item.kind === "appliance" && box.z+item.height > host.z+host.height))
          add("conflict",[item.id,host.id],item.name + " does not fit in " + host.name + ".");
      }
      if (item.kind === "sink" && !(item.cutWidth && item.cutDepth))
        add("estimate",[item.id],"Confirm the sink model and its countertop cutout.");
      if (item.kind === "hood")
        add("review",[item.id],"Confirm hood mounting height and recirculation clearance.");
      if (item.kind === "fridge")
        add("review",[item.id],"Confirm fridge ventilation space and door clearance beside adjacent cabinets.");
      if (item.kind === "appliance" && item.model.trim().toUpperCase() === "NN-ST21QWYPQ") {
        if (item.parent || item.travel)
          add("review",[item.id],"Panasonic microwave: proposed pull-out use is not approved by the manual. Confirm installation, clearances, shelf load, tower stability and cord travel before use.");
        else
          add("review",[item.id],"Panasonic microwave: check open counter support and ventilation (150 mm above, 100 mm behind, 50 mm at each side).");
      }
      if (item.cutWidth && item.cutWidth > item.width || item.cutDepth && item.cutDepth > item.depth)
        add("conflict",[item.id],item.name + ": the cutout exceeds the appliance footprint.");
      const sweep = movement(plan,item,box);
      if (!sweep) continue;
      if (outside(sweep)) add("conflict",[item.id],item.name + ": its opening reaches outside the room.");
      for (const other of entries) {
        if (other.item.id !== item.id && other.item.id !== item.parent && !other.item.parent &&
            other.item.kind !== "service" && hits(sweep,other))
          add("review",[item.id,other.item.id],item.name + " may hit " + other.item.name + " when opened.");
      }
    }
    for (let i=0;i<entries.length;i++) {
      const a=entries[i];
      for (const b of entries.slice(i+1)) {
        if (a.item.parent === b.item.id || b.item.parent === a.item.id ||
            [a.item.kind,b.item.kind].includes("service")) continue;
        if (a.solids.some(solid=>hits(solid,b)))
          add("conflict",[a.item.id,b.item.id],a.item.name + " overlaps " + b.item.name + ".");
        else if (a.box.run !== b.box.run) {
          const first=movement(plan,a.item,a.box);
          const second=movement(plan,b.item,b.box);
          if (first && second && intersects(first,second,true))
            add("review",[a.item.id,b.item.id],a.item.name + " and " + b.item.name + " may collide when both are open.");
        }
      }
    }
    for (const {item,box} of entries) {
      if (item.id==="U03") add("review",[item.id],"Cabinet above fridge: check LG ventilation, hinge and service clearance before ordering.");
      if (item.id==="U04") add("review",[item.id],"Cabinet above hood: check the recirculation outlet and filter access before ordering.");
      for (const member of interior(item)) {
        const sweep=motion(plan,item,member);
        if(!sweep)continue;
        const extended=applianceOnTray(plan,item,member);
        const payloadBox=extended?.box;
        const projection=payloadBox?{...sweep,h:Math.max(sweep.h,payloadBox.z+payloadBox.h-sweep.z)}:sweep;
        if(outside(projection))add("conflict",[item.id],member.name+" reaches beyond the room.");
        if(extended?.door&&outside(extended.door))
          add("conflict",[item.id,extended.appliance.id],"The estimated open microwave door extends beyond the room.");
        for(const other of entries) {
          if(other.item.id===item.id||other.item.parent||other.item.kind==="service")continue;
          if(hits(projection,other)||(payloadBox&&hits(payloadBox,other)))
            add("review",[item.id,other.item.id],member.name+" may hit "+other.item.name+" when opened.");
          if(extended?.door&&hits(extended.door,other))
            add("review",[item.id,other.item.id],"The estimated microwave door swing may reach "+other.item.name+".");
        }
      }
    }
    return messages;
  }

  function validate(data) {
    if (!data || data.version !== 1 || typeof data.name !== "string" || !data.name.trim() ||
        !data.room || !Array.isArray(data.items) || data.items.length > 300)
      throw new Error("Choose a Kitchen designer JSON file.");
    const positive = (v, max) => Number.isFinite(v) && v > 0 && v <= max;
    const nonnegative = (v, max) => v === 0 || positive(v,max);
    const room = data.room;
    if (!["width","depth","height"].every(key => positive(room[key],30000)) ||
        !["mainBack","peninsulaBack"].every(key => nonnegative(room[key],30000)) ||
        typeof room.estimated !== "boolean") throw new Error("Invalid room dimensions.");
    const ids = new Set();
    for (const item of data.items) {
      if (!item || typeof item.id !== "string" || !/^[a-z0-9-]{1,40}$/i.test(item.id) ||
          ids.has(item.id) || !Object.hasOwn(types,item.kind) || !Object.hasOwn(runs,item.run) ||
          !["name","model","notes","parent"].every(key => typeof item[key] === "string") ||
          !item.name.trim() || typeof item.estimated !== "boolean" ||
          !["width","depth","height"].every(key => positive(item[key],30000)) ||
          !["x","z","offset","travel","minBase","cutWidth","cutDepth"].every(key => nonnegative(item[key],30000)) ||
          !["left","right"].includes(item.hinge)) throw new Error("Invalid or duplicated kitchen item.");
      ids.add(item.id);
      if(item.toCeiling!==undefined && typeof item.toCeiling!=="boolean")
        throw new Error("Invalid ceiling fitting setting.");
      if(item.beamNotch!==undefined&&(!(cabinetKinds.includes(item.kind)||item.kind==="panel")||
          typeof item.beamNotch!=="string"||!/^[a-z0-9-]{1,40}$/i.test(item.beamNotch)))
        throw new Error("Invalid beam notch.");
      if(item.cornerRadius!==undefined&&(!positive(item.cornerRadius,item.width)||
          item.cornerRadius>=item.depth-2*carcass({w:item.width,d:item.depth,h:item.height})||
          item.kind!=="base"||item.run!=="peninsula"))
        throw new Error("Use a corner radius within the peninsula cabinet width and leave room for the end opening.");
      if(item.endExtension!==undefined&&(!item.cornerRadius||!positive(item.endExtension,item.width)||
          item.endExtension>=item.width||item.cornerRadius>item.endExtension))
        throw new Error("The joined extension must leave room for the cabinet doors and contain the corner radius.");
      if(item.parts!==undefined){
        if(!cabinetKinds.includes(item.kind)||!Array.isArray(item.parts)||item.parts.length>40)
          throw new Error("Invalid cabinet interior.");
        const partIds=new Set();
        for(const member of item.parts){
          if(!member || !/^[a-z0-9-]{1,40}$/i.test(member.id)||partIds.has(member.id)||
              !partKinds.includes(member.kind)||!["name","notes","appliance"].every(k=>typeof member[k]==="string")||
              !member.name.trim()||!["left","right"].includes(member.hinge)||
              !["left","right","bottom","top"].every(k=>nonnegative(member[k],1))||
              member.left>=member.right||member.bottom>=member.top||!nonnegative(member.travel,30000))
            throw new Error("Invalid cabinet part or dimensions.");
          if(member.kind==="slider"&&(!item.cornerRadius||item.endExtension))
            throw new Error("Sliding panels require a separate rounded peninsula cabinet.");
          if(member.frontAlignedWith!==undefined&&(member.kind!=="guard"||
              typeof member.frontAlignedWith!=="string"||!/^[a-z0-9-]{1,40}$/i.test(member.frontAlignedWith)))
            throw new Error("Invalid panel front alignment.");
          if(member.levels!==undefined&&(!Number.isInteger(member.levels)||member.levels<1||member.levels>12)||
             member.openSide!==undefined&&!["left","right"].includes(member.openSide)||
             member.pair!==undefined&&typeof member.pair!=="string")
            throw new Error("Invalid rack or door details.");
          partIds.add(member.id);
        }
      }
    }
    for (const item of data.items) {
      for(const member of item.parts??[]){
        if(member.appliance && (member.kind!=="tray"||
            !data.items.some(row=>row.id===member.appliance&&row.kind==="appliance"&&row.parent===item.id)))
          throw new Error("Invalid appliance tray assignment.");
      }
      if (!item.parent) continue;
      const host=data.items.find(row => row.id === item.parent);
      if (!fixtureKinds.includes(item.kind) || !host || host.id===item.id || host.parent ||
          !["base","upper","tall"].includes(host.kind) || host.run!==item.run)
        throw new Error("Invalid cabinet assignment.");
    }
    const landing = data.items.find(item=>item.id==="B04"&&item.kind==="base");
    const panel = landing?.parts?.find(member=>member.id==="fridge-guard"&&member.kind==="guard");
    if(panel?.notes === "Landing-mounted panel up to the cabinet above the fridge. Maintain fridge ventilation and service access.") {
      return {...data,items:data.items.map(item=>item===landing
        ? {...item,parts:item.parts.map(member=>member===panel ? {...member,notes:landingPanelNotes} : member)}
        : item)};
    }
    return data;
  }

  const api = { types, runs, fixtureKinds, cabinetKinds, partKinds, make, part, interior, doorPartners,
    rackLevels,rackShelves,partBounds,carcass,baseHeight,slidingPanel,motion,applianceOnTray,fitCeiling,starter,
    reviseStorage,reviseDetails,reviseLandingPanel,revisePeninsulaWidths,revisePeninsulaStorage,reviseSinkUppers,
    bounds,beamCutout,cutBeam,movement,warnings,validate };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.KitchenModel = api;
})(typeof globalThis === "undefined" ? this : globalThis);

