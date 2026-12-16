/* Dimensioned cabinet details for the editor and quote set. */
(function(root){
  "use strict";
  const esc=value=>String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const n=value=>Number(value.toFixed(1)).toLocaleString("en-SG");
  const l=(x,y,X,Y,kind="spec-line")=>'<path class="'+kind+'" d="M'+x+' '+y+'L'+X+' '+Y+'"/>';
  const t=(x,y,value,kind="spec-text",anchor="start")=>'<text class="'+kind+'" text-anchor="'+anchor+'" x="'+x+'" y="'+y+'">'+esc(value)+'</text>';
  const rect=(x,y,w,h,kind)=>'<rect class="'+kind+'" x="'+x+'" y="'+y+'" width="'+w+'" height="'+Math.max(h,1)+'"/>';
  const tick=(x,y)=>l(x-3,y+4,x+3,y-4);
  const cabinets=(plan,model,run)=>plan.items.filter(item=>model.cabinetKinds.includes(item.kind)&&(!run||item.run===run))
    .sort((a,b)=>a.run.localeCompare(b.run)||a.x-b.x||a.z-b.z);

  function dimensions(plan,model,item){
    const b=model.bounds(plan,item);
    const parts=model.interior(item);
    const carcass=model.carcass(b);
    const cap=item.kind==="base"?Math.min(34,b.h*.13):carcass;
    const closure=parts.find(part=>part.kind==="closure");
    const base=b.z+model.baseHeight(item,b);
    const top=closure?Math.min(b.z+b.h-cap,b.z+b.h*closure.bottom):b.z+b.h-cap;
    const shelves=parts.filter(part=>part.kind==="shelf").map(part=>({name:part.name,box:model.partBounds(plan,item,part)}))
      .sort((a,b)=>a.box.z-b.box.z);
    const rows=[];
    const span=(name,bottom,upper,kind,box)=>rows.push({name,at:bottom,to:upper,kind,box,
      info:"Bottom "+n(bottom)+" · Height "+n(upper-bottom)});
    function opening(name,bottom,upper) {
      if(upper>bottom)rows.push({name,at:bottom,to:upper,opening:true,info:"Clear "+n(upper-bottom)+" · From "+n(bottom)});
    }
    for(const [i,{name,box}] of shelves.entries()){
      const surface=box.z+box.h;
      rows.push({name,at:surface,shelf:true,openingBase:base,
        info:"Top "+n(surface)+" FFL · "+n(surface-base)+" from opening base"});
      opening(i===0?"Lower opening":"Opening below shelf "+(i+1),i===0?base:shelves[i-1].box.z+shelves[i-1].box.h,box.z);
      if(i===shelves.length-1)opening("Opening above shelf",surface,top);
    }
    for(const part of parts){
      const box=model.partBounds(plan,item,part);
      if(part.kind==="drawer"||part.kind==="tray"){
        span(part.name,box.z,box.z+box.h,part.kind,box);
        const levels=model.rackShelves(plan,item,part);
        for(const [i,shelf] of levels.entries()){
          const name="Rack shelf "+(i+1), surface=shelf.z+shelf.h;
          const above=levels[i+1]?.z??(box.z+box.h);
          rows.push({name,at:surface,shelf:true,openingBase:box.z,
            info:"Top "+n(surface)+" FFL · "+n(surface-box.z)+" from opening base · Clear above "+n(Math.max(0,above-surface))});
        }
      }else if(part.kind==="guard")span(part.name,box.z,box.z+box.h,"guard");
    }
    if(!rows.length)opening("Cabinet opening",base,top);
    rows.sort((a,b)=>((b.to??b.at)+b.at)-((a.to??a.at)+a.at));
    return {b,base,top,rows};
  }

  function detail(plan,model,item){
    const {b,base,top,rows}=dimensions(plan,model,item);
    const notch=model.beamCutout(plan,item,b);
    const outwardEnd=item.cornerRadius&&!item.endExtension;
    const ceiling=Math.max(b.z+b.h,...rows.map(row=>row.to??row.at));
    const height=Math.max(285,rows.length*33+112);
    const yTop=58,yBottom=height-60;
    const pos=z=>yBottom-(z-b.z)/(ceiling-b.z)*(yBottom-yTop);
    const left=68,right=214,chain=239,textX=289;
    const fy=pos(b.z),cy=pos(b.z+b.h);
    const partX=x=>left+(x-b.x)*(right-left)/b.w;
    const endX=y=>left+(y-b.y)*(right-left)/b.d;
    let body=rect(left,cy,right-left,fy-cy,"spec-shell");
    body+=rect(left,cy,right-left,pos(top)-cy,"spec-cap");
    body+=rect(left,pos(base),right-left,fy-pos(base),"spec-cap");
    if(outwardEnd){
      const tangent=endX(b.y+b.d-item.cornerRadius);
      body+=rect(tangent,pos(top),right-tangent,pos(base)-pos(top),"spec-cap");
      for(const part of model.interior(item).filter(part=>part.kind==="slider")){
        const panel=model.partBounds(plan,item,part);
        const x=endX(panel.y),width=endX(panel.y+panel.d)-x;
        const y=pos(panel.z+panel.h),bottom=pos(panel.z);
        body+=rect(x,y,width,bottom-y,"part-context-door");
        const grip=x+width*(part.hinge==="right"?.15:.85);
        body+=l(grip,(y+bottom)/2-7,grip,(y+bottom)/2+7,"spec-handle");
      }
      body+=t(textX,49,"Two bypass panels · R"+n(item.cornerRadius)+" front corner","spec-note");
    }
    if(item.endExtension){
      const extension=partX(b.x+b.w-item.endExtension);
      body+=l(extension,cy-5,extension,cy-14)+l(right,cy-5,right,cy-14)+
        l(extension,cy-9,right,cy-9)+tick(extension,cy-9)+tick(right,cy-9)+
        t(right+16,cy-6,n(item.endExtension)+" joined end · R"+n(item.cornerRadius),"spec-note");
    }
    body+=l(43,cy,43,fy)+tick(43,cy)+tick(43,fy)+
      t(33,(cy+fy)/2,n(b.h),"spec-text","end");
    body+=l(left,fy+16,right,fy+16)+tick(left,fy+16)+tick(right,fy+16)+
      t((left+right)/2,fy+32,n(b.w)+" W · "+n(b.d)+" D","spec-text","middle");
    body+=t(left,fy+48,"Cabinet bottom "+n(b.z)+" above FFL","spec-note");
    if(notch)body+=t(textX,fy+48,"Rear notch "+n(notch.d)+" D × "+n(notch.h)+" H","spec-note");
    for(const row of rows){
      if(row.kind!=="drawer"||!row.box)continue;
      const {box}=row;
      const y=pos(row.to), bottom=pos(row.at), x=partX(box.x), width=partX(box.x+box.w)-x;
      body+=rect(x,y,width,bottom-y,"spec-drawer");
      if(bottom-y>=7)body+=l(x+width*.36,(y+bottom)/2,x+width*.64,(y+bottom)/2,"spec-handle");
    }
    let shelfIndex=0;
    for(const [index,row] of rows.entries()){
      const y=pos(row.at),upper=row.to===undefined?y:pos(row.to);
      const centre=(y+upper)/2;
      const textY=rows.length<2?Math.max(68,centre):66+index*(height-111)/(rows.length-1);
      if(row.kind==="drawer"&&row.box){
        const edge=partX(row.box.x+row.box.w),x=right+9;
        body+=l(edge,upper,x,upper,"spec-ref")+l(edge,y,x,y,"spec-ref")+
          l(x,upper,x,y)+tick(x,upper)+tick(x,y);
      }else if(row.shelf){
        const x=left+29+(shelfIndex++%3)*24,datum=pos(row.openingBase);
        body+=l(left,y,right,y,"spec-shelf")+l(x,y,x,datum,"spec-offset")+
          l(x-5,y,x+5,y,"spec-offset")+l(x-5,datum,x+5,datum,"spec-offset")+
          '<text class="spec-offset-label" text-anchor="middle" transform="translate('+
          (x-5)+' '+((y+datum)/2)+') rotate(-90)">'+esc(n(row.at-row.openingBase))+'</text>';
      }else{
        const x=row.opening?right-21:right-48;
        body+=l(x,y,x,upper,row.opening?"spec-opening":"spec-line")+tick(x,y)+tick(x,upper);
      }
      const leader=row.kind==="drawer"?right+9:right;
      const datum=row.kind==="drawer"?y:centre;
      body+=l(leader,datum,chain,datum,"spec-ref")+l(chain,datum,textX-7,textY-5,"spec-ref")+
        t(textX,textY-6,row.name)+t(textX,textY+7,row.info,"spec-note");
    }
    return '<svg class="cabinet-detail" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 '+height+
      '" role="img" aria-label="'+esc(item.name+" dimensioned cabinet detail")+'">'+
      t(15,23,item.id+" · "+item.name,"spec-title")+
      t(15,41,(outwardEnd?"OUTWARD END":"CABINET DETAIL")+" · MM · FFL = FINISHED FLOOR LEVEL","spec-note")+
      body+'</svg>';
  }

  function partDetail(plan,model,item,part){
    const world=model.bounds(plan,item),end=item.cornerRadius&&!item.endExtension;
    const endView=b=>end?{...b,x:b.y,w:b.d,d:b.w}:b;
    const cabinet=endView(world);
    const nominal=endView(model.partBounds(plan,item,part));
    const board=model.carcass(world);
    const b=["door","door-pair"].includes(part.kind)?{...nominal,d:board}:nominal;
    const parts=model.interior(item);
    const highlighted=new Set((part.members??[part]).map(member=>member.id));
    const boxes=parts.map(member=>({member,box:endView(model.partBounds(plan,item,member))}));
    const extent=Math.max(cabinet.h,b.z+b.h-cabinet.z,...boxes.map(({box})=>box.z+box.h-cabinet.z));
    const s=Math.min(148/cabinet.w,173/extent);
    const left=65,bottom=252,right=left+cabinet.w*s;
    const x1=left+(b.x-cabinet.x)*s,x2=x1+b.w*s;
    const y1=bottom-(b.z+b.h-cabinet.z)*s,y2=bottom-(b.z-cabinet.z)*s;
    const widthY=y1-14,heightX=right+18;
    const baseDatumX=left-16;
    let body=t(14,23,part.name,"part-spec-title")+t(14,43,item.id+(end?" · OUTWARD END":" · FRONT")+" · mm","part-spec-note");
    body+=rect(left,bottom-cabinet.h*s,right-left,cabinet.h*s,"spec-shell");
    if(end)body+=rect(right-item.cornerRadius*s,bottom-cabinet.h*s,item.cornerRadius*s,cabinet.h*s,"spec-cap");
    const front=member=>member.kind==="door"||member.kind==="slider";
    const priority=member=>highlighted.has(member.id)?2:front(member)?0:1;
    boxes.sort((a,b)=>priority(a.member)-priority(b.member));
    for(const {member,box} of boxes){
      const x=left+(box.x-cabinet.x)*s,y=bottom-(box.z+box.h-cabinet.z)*s;
      const w=box.w*s,h=box.h*s,active=highlighted.has(member.id);
      const type=active?"part-context-selected":front(member)?"part-context-door":"part-context";
      body+='<g aria-label="'+esc(member.name)+'"'+(active?' data-preview-selected="true"':'')+'>'+
        '<title>'+esc(member.name)+'</title>'+rect(x,y,w,h,type);
      if(member.kind==="drawer"&&h>=8)body+=l(x+w*.37,y+h/2,x+w*.63,y+h/2,active?"spec-handle":"part-context-mark");
      if(member.kind==="door"){
        const hinge=x+(member.hinge==="right"?w-2:2);
        body+=l(hinge,y,hinge,y+h,active?"spec-shelf":"part-context-mark");
      }
      if(member.kind==="slider"){
        const grip=x+w*(member.hinge==="right"?.15:.85);
        body+=l(grip,y+h*.43,grip,y+h*.57,"part-context-mark");
      }
      for(const rack of model.rackShelves(plan,item,member)){
        const yy=bottom-(rack.z+rack.h-cabinet.z)*s;
        body+=l(x,yy,x+w,yy,active?"spec-shelf":"part-context-mark");
      }
      body+='</g>';
    }
    body+=l(x1,y1,x1,widthY-4,"spec-ref")+l(x2,y1,x2,widthY-4,"spec-ref")+
      l(x1,widthY,x2,widthY)+tick(x1,widthY)+tick(x2,widthY)+
      t((x1+x2)/2,widthY-5,n(b.w),"part-spec-dim","middle");
    body+=l(x2,y1,heightX+5,y1,"spec-ref")+l(x2,y2,heightX+5,y2,"spec-ref")+
      l(heightX,y1,heightX,y2)+tick(heightX,y1)+tick(heightX,y2)+
      t(heightX+9,(y1+y2)/2+4,n(b.h),"part-spec-dim");
    body+=l(baseDatumX,bottom,baseDatumX,y2,"spec-opening")+tick(baseDatumX,bottom)+tick(baseDatumX,y2)+
      l(baseDatumX,y2,x1,y2,"spec-ref")+l(baseDatumX,bottom,left,bottom,"spec-ref")+
      t(baseDatumX-8,(bottom+y2)/2+4,n(b.z-cabinet.z),"part-spec-dim","end");
    body+=t(14,276,"Bottom from floor: "+n(b.z)+" mm","part-spec-note")+
      t(14,296,"Top from floor: "+n(b.z+b.h)+" mm","part-spec-note")+
      t(14,316,"Depth: "+n(b.d)+" mm"+(part.travel?" · Travel: "+n(part.travel)+" mm":""),"part-spec-note");
    return '<svg class="part-preview-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 330 334" role="img" aria-label="'+
      esc(part.name+" live 2D dimension drawing")+'">'+body+'</svg>';
  }
  function elevationDimensions(plan,model,run,height,width){
    const units=cabinets(plan,model,run);
    const font=Math.max(31,Math.min(53,width/86));
    const cols=Math.min(4,Math.max(1,units.length));
    const col=width/cols,gap=font*.36;
    const margin=font*.52;
    const rowHeight=font*1.36;
    const headerY=height+font*4.7;
    const tick=(x,y)=>l(x-7,y+8,x+7,y-8,"overall-dim");
    const dim=(x,y,value,anchor="start",small=false)=>
      '<text class="'+(small?"overall-note":"overall-label")+'" x="'+x+'" y="'+y+
      '" text-anchor="'+anchor+'" font-size="'+(small?font*.87:font)+'">'+esc(value)+'</text>';
    const grid=units.map(item=>({item,...dimensions(plan,model,item)}));
    let markup=l(0,height,width,height,"overall-datum")+dim(0,height+font,"0 FFL");
    const band=(box,x,low,high)=>{
      const y1=height-high,y2=height-low;
      return l(x,y1,x,y2,"overall-dim")+tick(x,y1)+tick(x,y2)+
        l(box.x,y1,x+7,y1,"overall-ref")+l(box.x,y2,x+7,y2,"overall-ref");
    };
    for(const {item,b,rows} of grid){
      const scale=Math.min(1,b.w/(font*5.5));
      const fontLocal=font*Math.max(.65,scale);
      const edge=b.x+Math.min(23,b.w*.08);
      const heightX=edge+fontLocal*.52;
      const end=b.x+b.w;
      markup+=band(b,edge,b.z,b.z+b.h);
      const atY=height-b.z-b.h/2;
      markup+='<text class="overall-label" text-anchor="middle" font-size="'+fontLocal+
        '" transform="translate('+heightX+' '+atY+') rotate(-90)">'+esc(n(b.h))+'</text>';
      const visible=rows.filter(row=>row.shelf||row.kind==="drawer"||row.kind==="tray");
      const levels=visible.map(row=>({row,y:height-row.at})).sort((a,b)=>a.y-b.y);
      let previous=height-b.z-b.h+fontLocal*1.2,shelfIndex=0;
      for(const {row,y} of levels){
        const point=end-Math.min(11,b.w*.035);
        const labelY=Math.max(y-6,previous+fontLocal*1.16);
        previous=labelY;
        markup+=l(point-fontLocal*.45,y,point,y,row.shelf?"overall-shelf":"overall-ref")+tick(point,y);
        if(Math.abs(labelY-y)>12)markup+=l(point,y,point-4,labelY,"overall-ref");
        markup+='<text class="overall-label" text-anchor="end" x="'+(point-13)+'" y="'+labelY+
          '" font-size="'+fontLocal+'">'+esc(n(row.at))+'</text>';
        if(row.shelf){
          const offsetX=b.x+b.w*(.38+(shelfIndex++%3)*.16),baseY=height-row.openingBase;
          const offsetPath=l(offsetX,y,offsetX,baseY,"overall-offset")+
            l(offsetX-7,y,offsetX+7,y,"overall-offset")+l(offsetX-7,baseY,offsetX+7,baseY,"overall-offset");
          markup+=offsetPath+'<text class="overall-offset-label" text-anchor="middle" font-size="'+fontLocal*.79+
            '" transform="translate('+(offsetX-6)+' '+((y+baseY)*.5)+') rotate(-90)">'+
            esc(n(row.at-row.openingBase))+'</text>';
        }
      }
      const capY=height-b.z-b.h+fontLocal*.89;
      markup+='<text class="overall-label" text-anchor="middle" x="'+(b.x+b.w/2)+'" y="'+capY+
        '" font-size="'+fontLocal+'">'+esc(item.id+" · "+n(b.w))+'</text>';
    }
    markup+=dim(0,headerY,"CABINET DIMENSION REGISTER");
    markup+=dim(0,headerY+font*1.2,"mm · W × D × H · X from left wall · FFL = finished floor level · blue = shelf offset from opening base.", "start",true);
    let y=headerY+font*2;
    for(let i=0;i<grid.length;i+=cols){
      const entries=grid.slice(i,i+cols);
      const boxHeight=(Math.max(...entries.map(entry=>entry.rows.length))+2)*rowHeight+margin*1.5;
      for(const [j,{item,b,rows}] of entries.entries()){
        const x=j*col;
        const available=col-gap-2*margin;
        const shrink=text=>Math.min(1,available/Math.max(1,text.length*font*.5));
        const note=(xx,yy,text,small=false)=>{
          const f=(small?font*.87:font)*shrink(text);
          return '<text class="'+(small?"overall-note":"overall-label")+'" x="'+xx+'" y="'+yy+
            '" font-size="'+f+'">'+esc(text)+'</text>';
        };
        markup+=rect(x,y,col-gap,boxHeight,"overall-cell")+
          note(x+margin,y+rowHeight,item.id+" · "+item.name)+
          note(x+margin,y+2*rowHeight,[b.w,b.d,b.h].map(n).join(" × ")+" · X "+n(b.x)+" · FFL "+n(b.z),true);
        for(const [k,row] of rows.entries()){
          const label=row.name+": "+row.info;
          markup+=note(x+margin,y+(k+3)*rowHeight,label,true);
        }
      }
      y+=boxHeight+gap;
    }
    const appliances=plan.items.filter(item=>item.run===run&&["fridge","hood","sink","induction","gas","appliance"].includes(item.kind));
    if(appliances.length){
      y+=font*.85;
      markup+=dim(0,y,"APPLIANCES AND CUTOUTS");
      for(const item of appliances){
        const box=model.bounds(plan,item);
        const cutout=item.cutWidth&&item.cutDepth?" · Cutout "+n(item.cutWidth)+" × "+n(item.cutDepth):
          item.kind==="sink"?" · Confirm sink cutout":"";
        y+=rowHeight;
        markup+=dim(0,y,item.id+" · "+item.name+(item.model?" ("+item.model+")":"")+
          " · "+[box.w,box.d,box.h].map(n).join(" × ")+" · X "+n(box.x)+" · FFL "+n(box.z)+cutout,"start",true);
      }
    }
    return {markup,bottom:y+font};
  }
  root.KitchenSpec={cabinets,detail,partDetail,elevationDimensions};
})(globalThis);

