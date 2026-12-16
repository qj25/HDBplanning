/* Isometric projection of the same kitchen geometry used by the plan. */
(function(root) {
  "use strict";
  const colors={base:"#c5d6bc",upper:"#dbe6cf",tall:"#aec5a6",fridge:"#ded4c2",
    sink:"#a9c5d0",induction:"#4d5552",gas:"#4d5552",hood:"#9fa9a0",
    appliance:"#eee3cc",opening:"#e6d9c3",beam:"#d4d8d6",panel:"#8c9c8c",service:"#dcac64"};
  const members={door:"#cbdcc4",slider:"#cbdcc4",drawer:"#c1d5ba",tray:"#b89163",shelf:"#d9bf96",closure:"#a9bca1",guard:"#8c9c8c"};
  const metal="#67766a";
  const esc=value=>String(value).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
  const epsilon=0.0001;
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const minus=(a,b)=>a.map((value,i)=>value-b[i]);
  function normalOf(vertices){
    const [a,b,c]=vertices;
    const u=minus(b,a),v=minus(c,a);
    return [u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
  }

  // Split faces where their planes cross. A depth average cannot order a long
  // countertop against an overlapping short door, but the split pieces can.
  function paintOrder(faces,eye,output=[]){
    if(faces.length<2){
      if(faces.length)output.push(faces[0]);
      return output;
    }
    let plane=faces[0], best=Infinity;
    const stride=Math.max(1,Math.ceil(faces.length/6));
    for(let i=0;i<faces.length;i+=stride){
      const trial=faces[i];
      let ahead=0,behind=0,splits=0;
      for(const face of faces){
        let pos=false,neg=false;
        for(const vertex of face.vertices){
          const d=dot(vertex,trial.normal)-trial.offset;
          pos ||= d>epsilon;
          neg ||= d< -epsilon;
        }
        if(pos&&neg)splits++;
        else if(pos)ahead++;
        else if(neg)behind++;
      }
      const cost=5*splits+Math.abs(ahead-behind);
      if(cost<best){best=cost;plane=trial;}
      if(cost===0)break;
    }
    const ahead=[],behind=[],coplanar=[];
    for(const face of faces){
      const {vertices}=face;
      const distances=vertices.map(vertex=>dot(vertex,plane.normal)-plane.offset);
      const pos=distances.some(d=>d>epsilon),neg=distances.some(d=>d< -epsilon);
      if(!neg){(pos?ahead:coplanar).push(face);continue;}
      if(!pos){behind.push(face);continue;}
      const front=[],back=[];
      for(let i=0;i<vertices.length;i++){
        const j=(i+1)%vertices.length,current=vertices[i];
        const a=distances[i],b=distances[j];
        if(a>= -epsilon)front.push(current);
        if(a<=epsilon)back.push(current);
        if(a>epsilon&&b< -epsilon||a< -epsilon&&b>epsilon){
          const ratio=a/(a-b);
          const edge=current.map((value,k)=>value+(vertices[j][k]-value)*ratio);
          front.push(edge);back.push(edge);
        }
      }
      ahead.push({...face,vertices:front,split:true});
      behind.push({...face,vertices:back,split:true});
    }
    const frontIsNear=dot(plane.normal,eye)>0;
    paintOrder(frontIsNear?behind:ahead,eye,output);
    for(const face of coplanar)output.push(face);
    paintOrder(frontIsNear?ahead:behind,eye,output);
    return output;
  }

  function render(plan,model,state={}) {
    const {room}=plan;
    const side=state.angle==="peninsula"?-1:1;
    const xDirection=state.angle==="end"&&!state.printing?-1:1;
    const foreground=side===1?"main":"peninsula";
    const screenDirection=state.angle==="main"?-1:1;
    const project=p=>[screenDirection*(xDirection*p[0]-side*p[1])*.866,(xDirection*p[0]+side*p[1])*.5-p[2]];
    const eye=[xDirection,side,1];
    const faces=[], shades=new Map();
    const mirrors=run=>run==="peninsula"&&!state.printing;
    // Keep the mirrored orientation and use the opposite room wall as the anchor.
    const displayPoint=(p,run)=>mirrors(run)?[room.width-p[0],p[1],p[2]]:p;
    function face(vertices,fill,meta={},shade=0) {
      if(mirrors(meta.run))vertices=vertices.map(p=>displayPoint(p,meta.run)).reverse();
      const raw=normalOf(vertices),length=Math.hypot(...raw);
      if(!length||dot(raw,eye)/length<=epsilon)return;
      const normal=raw.map(v=>v/length);
      faces.push({vertices,outline:vertices,fill,meta,shade,normal,offset:dot(vertices[0],normal)});
    }
    function box(b,fill,meta={},transform=p=>p) {
      const {x,y,z,w,d,h}=b;
      if(Math.min(w,d,h)<=0)return;
      const v=[[x,y,z],[x+w,y,z],[x+w,y+d,z],[x,y+d,z],
        [x,y,z+h],[x+w,y,z+h],[x+w,y+d,z+h],[x,y+d,z+h]].map(transform);
      for(const [indices,shade] of [[[4,5,6,7],0],[[0,1,5,4],1],[[1,2,6,5],2],[[2,3,7,6],1],[[3,0,4,7],2]]){
        face(indices.map(i=>v[i]),fill,meta,shade);
      }
    }
    const direction=run=>run==="main"?-1:1;
    const front=b=>b.run==="main"?b.y:b.y+b.d;
    const panel=(b,thickness)=>({...b,y:front(b)-(b.run==="main"?thickness:0),d:thickness});
    function handle(b,thickness,hinge){
      const frontY=front(b)+direction(b.run)*thickness;
      const d=11;
      const y=frontY-(b.run==="main"?d:0);
      if(hinge){
        const h=Math.min(112,b.h*.44), inset=Math.min(46,b.w*.18);
        return {x:hinge==="left"?b.x+b.w-inset-9:b.x+inset,y,z:b.z+(b.h-h)*.5,w:9,d,h};
      }
      const w=Math.min(132,b.w*.45);
      return {x:b.x+(b.w-w)/2,y,z:b.z+b.h*.72,w,d,h:9};
    }
    const progress=(id,part)=>state.progress?.get(id+"/"+part)??0;
    const rotate=(pivotX,pivotY,radians)=>([x,y,z])=>[
      pivotX+(x-pivotX)*Math.cos(radians)-(y-pivotY)*Math.sin(radians),
      pivotY+(x-pivotX)*Math.sin(radians)+(y-pivotY)*Math.cos(radians),z];
    function roundedCabinet(item,b,meta,silhouette=false) {
      const t=model.carcass(b), r=item.cornerRadius;
      const end=b.x+b.w, front=b.y+b.d, cx=end-r, cy=front-r;
      const arc=Array.from({length:17},(_,i)=>{
        const angle=i*Math.PI/32;
        return [cx+r*Math.cos(angle),cy+r*Math.sin(angle)];
      });
      const outline=[[b.x,b.y],[end,b.y],...arc];
      if(cx>b.x)outline.push([b.x,front]);
      const at=(points,z)=>points.map(([x,y])=>[x,y,z]);
      const color=colors[item.kind];
      function walls(points,z,h,fill,curved=false){
        for(let i=1;i<points.length;i++){
          const edge=points.slice(i-1,i+1);
          const shade=curved?1:(i%2?1:2);
          face([...at(edge,z),...at(edge,z+h).reverse()],fill,curved?{...meta,curved:true}:meta,shade);
        }
      }
      const cap=b.z+b.h;
      face(at(outline,cap),"#e9dfca",meta);
      if(silhouette){
        walls([...outline,outline[0]],b.z,b.h,color);
        return;
      }
      const top=Math.min(34,b.h*.13);
      const toe=model.baseHeight(item,b);
      walls([...outline,outline[0]],cap-top,top,"#e9dfca");
      walls([...outline,outline[0]],b.z,toe,color);
      face(at(outline,b.z+toe),color,meta);
      box({...b,w:t},color,meta);
      box({...b,d:t},color,meta);
      const wallHeight=cap-top-b.z-toe;
      walls(arc,b.z+toe,wallHeight,color,true);
      if(item.endExtension){
        walls([[end,b.y+t],arc[0]],b.z+toe,wallHeight,color);
        walls([arc.at(-1),[end-item.endExtension,front]],b.z+toe,wallHeight,color);
        cabinetParts(item,meta,t);
        return;
      }
      const track={x:end-2*t,y:b.y+t,w:2*t,d:cy-b.y-t,run:b.run};
      box({...track,z:cap-top-t,h:t},metal,meta);
      box({...track,z:b.z+toe,h:t*.25},metal,meta);
      for(const part of model.interior(item)){
        const info={...meta,part:part.id,name:part.name};
        if(part.kind==="slider"){
          const p=model.slidingPanel(b,r,part,progress(item.id,part.id));
          box(p,members.slider,info);
          const grip=Math.min(12,p.d*.15);
          const y=part.hinge==="right"?p.y+grip:p.y+p.d-2*grip;
          box({...p,x:p.x+p.w,y,z:p.z+p.h*.42,w:.01,d:grip,h:Math.min(90,p.h*.16)},metal,info);
        }else box(model.partBounds(plan,item,part),members[part.kind],info);
      }
    }

    function cabinet(item,b,meta,notch) {
      const t=model.carcass(b);
      const top=item.kind==="base"?Math.min(34,b.h*.13):t;
      const board=(p,fill=colors[item.kind])=>{
        for(const piece of model.cutBeam(p,notch))box(piece,fill,meta);
      };
      board({...b,w:t});
      board({...b,x:b.x+b.w-t,w:t});
      board({...b,y:b.run==="main"?b.y+b.d-t:b.y,d:t});
      board({...b,h:t});
      if(notch){
        board({...notch,z:notch.z-t,h:t});
        board({...notch,y:b.run==="main"?notch.y-t:notch.y+notch.d,d:t});
      }
      const slab={...b,z:b.z+b.h-top,h:top};
      const openings=plan.items.filter(row=>row.kind==="sink"&&row.parent===item.id)
        .map(row=>sinkOpening(model.bounds(plan,row)));
      let pieces=[slab];
      for(const opening of openings)pieces=pieces.flatMap(piece=>cutRect(piece,opening));
      for(const piece of pieces)board(piece,item.kind==="base"?"#e9dfca":colors[item.kind]);
      cabinetParts(item,meta,t);
    }
    function cabinetParts(item,meta,t) {
      for(const part of model.interior(item)){
        const p=model.partBounds(plan,item,part), current=progress(item.id,part.id);
        const info={...meta,part:part.id,name:part.name};
        if(part.kind==="door"){
          const hinge=p.x+(part.hinge==="right"?p.w:0);
          const sign=(part.hinge==="right"?-1:1)*direction(p.run);
          const swing=rotate(hinge,front(p),sign*Math.PI/2*current);
          box(panel(p,t),members.door,info,swing);
          box(handle(p,t,part.hinge),metal,info,swing);
        } else if(part.kind==="drawer"){
          const move=direction(p.run)*part.travel*current;
          const base={...insetFront(p,22),h:Math.min(24,p.h)};
          base.y+=move;
          if(part.levels){
            for(const shelf of model.rackShelves(plan,item,part)){
              box({...shelf,y:shelf.y+move},members.tray,info);
              if(current>.01){
                const rail=Math.min(46,p.h*.12),railZ=shelf.z+shelf.h;
                if(part.openSide!=="left")box({...shelf,y:shelf.y+move,w:t,z:railZ,h:rail},metal,info);
                if(part.openSide!=="right")box({...shelf,x:shelf.x+shelf.w-t,y:shelf.y+move,w:t,z:railZ,h:rail},metal,info);
              }
            }
          }else box(base,members.drawer,info);
          if(current>.01){
            if(!part.levels||part.levels===1){
              if(part.openSide!=="left")box({...p,y:p.y+move,w:t},members.drawer,info);
              if(part.openSide!=="right")box({...p,x:p.x+p.w-t,y:p.y+move,w:t},members.drawer,info);
            }
          }
          box({...panel(p,t),y:panel(p,t).y+move},members.drawer,info);
          box(handle({...p,y:p.y+move},t),metal,info);
        } else if(part.kind==="tray"){
          box({...p,y:p.y+direction(p.run)*part.travel*current},members.tray,info);
        } else if(part.kind==="shelf") {
          const shelf=item.endExtension?p:insetFront(p,Math.min(50,p.d*.2));
          if(item.id==="U01"&&part.id.startsWith("drying-rack-")){
            const wire=Math.min(5,shelf.d/12,shelf.w/24,shelf.h);
            box({...shelf,d:wire},metal,info);
            box({...shelf,y:shelf.y+shelf.d-wire,d:wire},metal,info);
            for(let i=0;i<12;i++){
              box({...shelf,x:shelf.x+(shelf.w-wire)*i/11,w:wire},metal,info);
            }
          }else box(shelf,members.shelf,info);
        } else {
          box(p,members[part.kind],info);
        }
      }
    }

    function insetFront(b,amount){
      return {...b,y:b.y+(b.run==="main"?amount:0),d:b.d-amount};
    }
    function sinkOpening(b){
      const rim=Math.min(22,b.w*.12,b.d*.12);
      return {x:b.x+rim,y:b.y+rim,w:b.w-2*rim,d:b.d-2*rim};
    }
    function cutRect(b,hole){
      const x0=Math.max(b.x,hole.x),x1=Math.min(b.x+b.w,hole.x+hole.w);
      const y0=Math.max(b.y,hole.y),y1=Math.min(b.y+b.d,hole.y+hole.d);
      if(x0>=x1||y0>=y1)return [b];
      return [
        {...b,w:x0-b.x},{...b,x:x1,w:b.x+b.w-x1},
        {...b,x:x0,w:x1-x0,d:y0-b.y},{...b,x:x0,y:y1,w:x1-x0,d:b.y+b.d-y1},
      ].filter(piece=>piece.w>0&&piece.d>0);
    }
    function rectangle(b,z){
      return [[b.x,b.y,z],[b.x+b.w,b.y,z],[b.x+b.w,b.y+b.d,z],[b.x,b.y+b.d,z]];
    }
    function cylinder(x,y,z,r,height,fill,meta){
      const ring=Array.from({length:12},(_,i)=>{
        const angle=i*Math.PI/6;
        return [x+r*Math.cos(angle),y+r*Math.sin(angle),z];
      });
      const upper=ring.map(([x,y,z])=>[x,y,z+height]);
      face(upper,fill,meta);
      for(let i=0;i<ring.length;i++){
        const j=(i+1)%ring.length;
        face([ring[i],ring[j],upper[j],upper[i]],fill,meta,1);
      }
    }
    function sink(b,top,meta){
      const opening=sinkOpening(b);
      const inset=Math.min(40,opening.w*.19,opening.d*.19);
      const bottom={x:opening.x+inset,y:opening.y+inset,w:opening.w-2*inset,d:opening.d-2*inset};
      const depth=Math.min(b.h,opening.d*.45);
      const lip=top+7;
      const upper=rectangle(opening,lip),lower=rectangle(bottom,top-depth);
      for(const rim of cutRect({...b,z:top,h:7},opening))box(rim,"#d0dce0",meta);
      face(lower,"#657e88",meta);
      for(let i=0;i<4;i++){
        const j=(i+1)%4;
        face([upper[i],upper[j],lower[j],lower[i]],"#94adb7",meta,i%2===0?1:0);
      }
      const drain=Math.min(29,bottom.w*.11,bottom.d*.11);
      cylinder(bottom.x+bottom.w*.61,bottom.y+bottom.d*.56,top-depth+.3,drain,3,"#40515b",meta);
      if(Math.min(b.w,b.d)<180)return;
      const shaftX=b.x+b.w*.76, rear=b.run==="main"?1:-1;
      const shaftY=b.run==="main"?b.y+b.d-10:b.y+10;
      cylinder(shaftX,shaftY,lip,19,21,"#b6c5c9",meta);
      cylinder(shaftX,shaftY,lip+19,11,215,"#ccd8da",meta);
      const spoutEnd=shaftY-rear*85;
      box({x:shaftX-9,y:Math.min(spoutEnd,shaftY),z:lip+217,w:18,d:85,h:18},"#ccd8da",meta);
      cylinder(shaftX,spoutEnd,lip+202,10,28,"#aebdc3",meta);
    }

    for(const item of plan.items){
      const b=model.bounds(plan,item), faded=state.cutaway&&b.run===foreground;
      const meta={id:item.id,name:item.name,faded,run:b.run};
      const notch=model.beamCutout(plan,item,b);
      if(item.cornerRadius){
        roundedCabinet(item,b,meta,faded);
        continue;
      }
      // The cutaway shows the foreground outline, not its internal shelves.
      if(faded){
        if(model.cabinetKinds.includes(item.kind)||["fridge","hood","beam","panel"].includes(item.kind))
          for(const piece of model.cutBeam(b,notch))box(piece,colors[item.kind],meta);
        continue;
      }
      if(item.kind==="panel"){
        for(const piece of model.cutBeam(b,notch))box(piece,colors.panel,meta);
        continue;
      }
      if(model.cabinetKinds.includes(item.kind)){
        cabinet(item,b,meta,notch);
        continue;
      }
      if(item.kind==="appliance"&&item.parent){
        const host=plan.items.find(row=>row.id===item.parent);
        const tray=host&&model.interior(host).find(part=>part.appliance===item.id);
        const move=tray?direction(b.run)*tray.travel*progress(host.id,tray.id):0;
        box({...b,y:b.y+move},colors[item.kind],tray?
          {...meta,id:host.id,part:tray.id,name:tray.name}:meta);
      } else if(item.kind==="sink"||item.kind==="induction"||item.kind==="gas"){
        const host=plan.items.find(row=>row.id===item.parent);
        if(host){
          const top=host.z+host.height;
          if(item.kind==="sink")sink(b,top,meta);
          else box({...b,z:top,h:10},colors[item.kind],meta);
        } else if(item.kind==="sink")sink(b,b.z+b.h,meta);
        else box(b,colors[item.kind],meta);
      } else box(b,colors[item.kind],meta);
    }

    const floor=[[0,0,0],[room.width,0,0],[room.width,room.depth,0],[0,room.depth,0]];
    const footprint=[...floor,...floor.map(([x,y])=>[x,y,room.height])].map(project);
    const extension=room.width*.08+170;
    const xs=footprint.map(p=>p[0]),ys=footprint.map(p=>p[1]);
    const vx=Math.min(...xs)-extension,vy=Math.min(...ys)-extension;
    const vw=Math.max(...xs)-vx+extension,vh=Math.max(...ys)-vy+extension;
    const points=vertices=>vertices.map(p=>project(p).map(n=>Math.round(n*100)/100).join(",")).join(" ");
    function polygon(f){
      const m=f.meta, active=m.id===state.selected&&(!state.part||state.highlighted?.has(m.part)||m.part===state.part);
      const classes="iso-face"+(active?" iso-selected":"")+(m.faded?" iso-faded":"")+(m.curved?" iso-curved":"");
      const id=state.printing||m.faded?"":' data-draw-id="'+esc(m.id)+'"'+(m.part?' data-part="'+esc(m.part)+'"':"");
      const outline=f.split?originalEdges(f):"";
      return '<polygon class="'+classes+(f.split?' iso-fragment':'')+'" fill="'+shade(f.fill,f.shade)+'" points="'+points(f.vertices)+'"'+id+'>'+
        '<title>'+esc(m.name||"")+'</title></polygon>'+
        (outline?'<path class="'+classes+' iso-edge" d="'+outline+'"/>':"");
    }
    function shade(fill,level){
      if(!level)return fill;
      const key=fill+level;
      if(!shades.has(key)){
        const factor=level===1?.93:.82;
        const rgb=[1,3,5].map(i=>Math.round(parseInt(fill.slice(i,i+2),16)*factor).toString(16).padStart(2,"0"));
        shades.set(key,"#"+rgb.join(""));
      }
      return shades.get(key);
    }
    function originalEdges(face){
      const onSegment=(point,a,b)=>{
        const edge=minus(b,a),lengthSquared=dot(edge,edge);
        if(!lengthSquared)return false;
        const offset=minus(point,a);
        const t=dot(offset,edge)/lengthSquared;
        return t>=-epsilon&&t<=1+epsilon&&Math.hypot(...offset.map((v,i)=>v-t*edge[i]))<epsilon;
      };
      let path="";
      for(let i=0;i<face.vertices.length;i++){
        const a=face.vertices[i],b=face.vertices[(i+1)%face.vertices.length];
        if(face.outline.some((from,j)=>{
          const to=face.outline[(j+1)%face.outline.length];
          return onSegment(a,from,to)&&onSegment(b,from,to);
        }))path+="M"+points([a])+"L"+points([b]);
      }
      return path;
    }
    const geometry=paintOrder(faces,eye).map(polygon).join("");
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+[vx,vy,vw,vh].join(" ")+
      '" role="img" aria-label="Isometric view of main wall and peninsula"><polygon class="iso-floor" points="'+
      points(floor)+'"/>'+geometry+'</svg>';
  }
  root.KitchenIso={render};
})(globalThis);

