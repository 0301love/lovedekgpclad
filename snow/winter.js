'use strict';
const byId = id => document.getElementById(id);
const stage = byId('stage');
const fx = byId('fx');
const pen = fx.getContext('2d');
const tau = 2 * Math.PI;
const clamp = x => Math.min(1, Math.max(0,x));
function smooth(x) {
  const u = clamp(x);
  return u*u*(3-2*u);
}
let seed = 391;
function random() {
  seed = (seed*16807)%2147483647;
  return seed/2147483647;
}
function icon(button) {
  const canvas = button.querySelector('canvas');
  canvas.width = canvas.height = 72;
  const g = canvas.getContext('2d');
  g.scale(3,3);
  g.translate(12,12);
  g.strokeStyle = getComputedStyle(button).color;
  g.lineWidth = 1.7;
  g.lineJoin = g.lineCap = 'round';
  function stroke(path) {g.stroke(new Path2D(path))}
  if(button.id === 'snow'){
    for(let i=0;i<6;i++){
      stroke('M0 0V-10 M-3 -7L0 -4L3 -7');
      g.rotate(tau/6);
    }
  } else if(button.id === 'lights'){
    stroke('M-3 5C-3 2 -7 1 -7 -4A7 7 0 0 1 7 -4C7 1 3 2 3 5Z M-2 8H2 M-1 10H1 M0 5V0L-2 -2 M0 0L2 -2');
  } else if(button.id === 'replay'){
    stroke('M-9 -2A9 9 0 1 1 -8 5 M-9 -8V-2H-3');
  } else {
    stroke('M-4 -1L2 -7V-10L10 -3L2 4V1Q-4 1 -8 6 Q-8 1 -4 -1 M-2 -8H-7Q-10 -8 -10 -5V6Q-10 9 -7 9H5Q8 9 8 6V4');
  }
  if(button.getAttribute('aria-pressed')==='false'){
    g.lineWidth=3.5;
    g.strokeStyle='#132b47';
    stroke('M-10 -10L10 10');
    g.lineWidth=1.6;
    g.strokeStyle='#dae8ff';
    stroke('M-10 -10L10 10');
  }
}
document.querySelectorAll('button').forEach(icon);
let width, height, scale, baseline, density;
let angle = 0, velocity = 0, drag = null;
let snowing = true, illuminated = true;
let time = 0, elapsed = 0, progress = 0;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
let model, frameId, last = 0;
let flakes = [], sparks = [];
const wishes = ['愿你心愿成真','愿你一路有光','愿你每天都有小惊喜','愿你平安喜乐，圣诞快乐'];
let wishIndex=0;
let hint = byId('notice').textContent;
let dismiss;
function say(message, long=false) {
  clearTimeout(dismiss);
  byId('copy').style.display = 'none';
  byId('notice').classList.toggle('long',long);
  byId('notice').textContent = message;
  dismiss = setTimeout(()=>{
    byId('notice').classList.remove('long');
    byId('notice').textContent = hint;
    byId('copy').style.display = 'none';
  },long?9000:2700);
}
function createModel() {
  const T = window.THREE;
  const renderer = new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});
  renderer.domElement.id='model';
  stage.append(renderer.domElement);
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-5,5,6,-3,.1,70);
  camera.position.set(0,2.8,23);
  camera.lookAt(0,0,0);
  const vector = (x,y,z)=>new T.Vector3(x,y,z);
  function group(parent,x=0,y=0,z=0) {
    const node = new T.Group();
    parent.add(node);
    node.position.set(x,y,z);
    return node;
  }
  const tree = group(scene);
  const decor = group(tree);
  const top = group(tree,0,6.39,0);
  const gifts = group(scene);
  scene.add(new T.HemisphereLight(0xfffaff,0x91b6ed,1.65));
  function sun(color,strength,x,y,z){
    const light=new T.DirectionalLight(color,strength);
    light.position.set(x,y,z);
    scene.add(light);
  }
  sun(0xffe0ad,2.15,-4,6,5);
  sun(0xbbe7ff,2.75,3,5,-3);
  const fire = new T.PointLight(0xffab3d,4,5);
  fire.position.set(0,1.3,2.6);
  scene.add(fire);
  const soft = new T.MeshPhongMaterial({shininess:12,specular:0x121318});
  const gloss = new T.MeshPhongMaterial({shininess:65,specular:0xffedd1});
  const sphere = new T.SphereGeometry(1,16,12);
  const cube = new T.BoxGeometry();
  const cylinder = new T.CylinderGeometry(1,1,1,20);
  const cone = new T.CylinderGeometry(.02,1,1,16);
  const ring = new T.TorusGeometry(1,.105,7,20);
  // Batch repeated shapes per moving part, so ornaments can turn with the tree.
  const batches=[];
  function shape(parent,geometry,material,color,x,y,z,sx,sy,sz,rx=0,ry=0,rz=0) {
    let batch=batches.find(b=>b.parent===parent && b.geometry===geometry && b.material===material);
    if(!batch) {
      batch={parent,geometry,material,items:[]};
      batches.push(batch);
    }
    const m=new T.Matrix4().compose(vector(x,y,z),
      new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz)), vector(sx,sy,sz));
    batch.items.push({matrix:m,color:new T.Color(color)});
  }
  function ball(parent,color,x,y,z,r,sy=r,sz=r,material=soft) {
    shape(parent,sphere,material,color,x,y,z,r,sy,sz);
  }
  function rod(parent,points,radius,color,material=soft) {
    const path = new T.CatmullRomCurve3(points.map(p=>vector(...p)));
    const tube = new T.TubeGeometry(path,Math.max(6,points.length*2),radius,6,false);
    shape(parent,tube,material,color,0,0,0,1,1,1);
  }
  // A folded, two-sided gold star with a raised centre.
  const starGeometry = new T.BufferGeometry();
  const faces=[];
  for(let i=0;i<10;i++){
    function tip(j){
      const a=j*tau/10, r=j%2?.174:.41;
      return [Math.sin(a)*r,Math.cos(a)*r,0];
    }
    faces.push(0,0,.155,...tip(i+1),...tip(i),0,0,-.155,...tip(i),...tip(i+1));
  }
  starGeometry.setAttribute('position',new T.Float32BufferAttribute(faces,3));
  starGeometry.computeVertexNormals();
  const goldStar = new T.MeshPhongMaterial({emissive:0xff9900,shininess:32,specular:0xfffee2});
  shape(top,starGeometry,goldStar,0xffc030,0,0,0,1,1,1);
  shape(tree,cylinder,soft,0x582f1d,0,1,0,.19,2,.19);
  const loader = new T.TextureLoader();
  const layers=[[],[]];
  // Each bough has a central spray and lateral sprays of individual needles.
  function spray(start,end,halfWidth,tilt,frost,brightness){
    const axis=end.clone().sub(start).normalize();
    const across=axis.clone().cross(vector(0,1,0)).normalize();
    across.applyAxisAngle(axis,tilt).multiplyScalar(halfWidth);
    const corners=[start.clone().sub(across),start.clone().add(across),
                   end.clone().sub(across),end.clone().add(across)];
    layers[Number(frost)].push({corners,brightness});
  }
  for(let i=0;i<22;i++) {
    const y=1.13+i*.229;
    const radius=(6.31-y)*.346+.07;
    const count=Math.round(9+radius*8);
    for(let j=0;j<count;j++){
      const a=tau*(j+random()*.35)/count+i*2.36;
      const r=radius*(.92+random()*.13);
      const drop=.34*r+random()*.18;
      function point(f,side=0,lift=0) {
        return vector(Math.sin(a)*f*r+Math.cos(a)*side,
            y+.21-drop*Math.sin(f*1.88)+lift,
            Math.cos(a)*f*r-Math.sin(a)*side);
      }
      const v=.58+.46*random();
      const span=Math.min(.39,r*.44);
      spray(point(.02),point(1),span,.34,false,v);
      spray(point(.13),point(1.04,0,.09),span,-.63,false,v);
      for(let k=0;k<4;k++){
        const f=.25+k*.157;
        for(const sign of [-1,1]){
          const lift=.04+.21*random();
          spray(point(f),point(f+.28,sign*span*(1.04-f*.77),lift),
            span*.49,sign*(random()*1.3-.4), k>=2 && random()<.145, v*(.95+.22*random()));
        }
      }
    }
  }
  for(const [index,layer] of layers.entries()){
    const positions=[],uv=[],colors=[];
    for(const {corners,brightness} of layer){
      for(const i of [0,1,2,1,3,2]){
        positions.push(...corners[i].toArray());
        uv.push(i>>1,i%2);
        const value=brightness*(i>1?1.16:.5);
        colors.push(value,value,value);
      }
    }
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    const texture=loader.load(index?'ice.png':'pine.png',()=>draw());
    texture.colorSpace=T.SRGBColorSpace;
    const material=new T.MeshBasicMaterial({map:texture,vertexColors:true,alphaTest:.38,side:T.DoubleSide});
    tree.add(new T.Mesh(geometry,material));
  }
  for(let k=0;k<8;k++){
    const y=.57+k*.64, r=(6.29-y)*.23;
    shape(tree,cone,soft,0x092f21,0,y+.59,0,r,1.44,r);
  }
  const bulbs=[], strand=[];
  const palette=[0xc30822,0xf1a414,0xd30726,0xffdc76,0xe5f5ff,0x008c85,0xd30020];
  for(let level=0;level<9;level++){
    const y=.93+.565*level, r=(6.28-y)*.333+.07;
    const count=Math.floor(4+r*6.8);
    for(let j=0;j<count;j++){
      const a=tau*(j+.1+level*.47+random()*.23)/count;
      const radius=r*(.913+.096*random());
      const x=Math.sin(a)*radius, z=Math.cos(a)*radius;
      const h=y+random()*.22;
      const size=(.105+.064*random())*(1-level*.048);
      const color=palette[(j+level*3)%palette.length];
      ball(decor,color,x,h,z,size,size*1.07,size,gloss);
      shape(decor,cylinder,gloss,0xeeb953,x,h+size*1.1,z,size*.29,size*.32,size*.29);
      if((j+level)%3===0) shape(decor,ring,gloss,0xffdf8c,x,h,z,size,size,size,Math.PI/2,0,.3);
      if((j+level)%5===1)shape(decor,starGeometry,gloss,0xffd251,x,h+.24,z,.34,.34,.34,0,a);
    }
  }
  for(let i=0;i<=320;i++){
    const u=i/320, a=u*tau*7.35+1.3;
    const y=.71+u*5.34+.083*Math.sin(a*3);
    const r=(6.32-y)*.345+.1;
    const p=[Math.sin(a)*r,y,Math.cos(a)*r];
    strand.push(p);
    if(i%2===0 && (u<.71 || i%4===0))bulbs.push(p);
  }
  rod(decor,strand,.013,0xf9bd50,gloss);
  const lightGeometry=new T.BufferGeometry().setFromPoints(bulbs.map(p=>vector(...p)));
  const lights=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,premultipliedAlpha:true,
    uniforms:{clock:{value:0},size:{value:1}},
    vertexShader:`
      uniform float clock, size;
      varying float blink;
      varying vec3 hue;
      void main(){
        blink=.74+.26*sin(position.y*22.+clock*3.+position.x*7.);
        hue = mix(vec3(1.,.45,.07),vec3(1.,.78,.35),.5+.5*sin(position.y*56.));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        gl_PointSize=size*(.82+blink*.25);
      }`,
    fragmentShader:`
      varying float blink;
      varying vec3 hue;
      void main(){
        float r=length(gl_PointCoord-.5)*2.;
        float glow=pow(max(0.,1.-r),3.);
        float core=1.-smoothstep(.07,.20,r);
        gl_FragColor=vec4((hue*glow*.83+vec3(1.,.95,.68)*core)*blink,glow*.6+core);
      }`
  });
  decor.add(new T.Points(lightGeometry,lights));
  const shadowTexture=document.createElement('canvas');
  shadowTexture.width=shadowTexture.height=128;
  const ctx=shadowTexture.getContext('2d');
  const grad=ctx.createRadialGradient(64,64,0,64,64,64);
  grad.addColorStop(0,'#122951ed');
  grad.addColorStop(.5,'#2239628a');
  grad.addColorStop(1,'#182b5400');
  ctx.fillStyle=grad;
  ctx.fillRect(0,0,128,128);
  const shadowMat=new T.MeshBasicMaterial({map:new T.CanvasTexture(shadowTexture),transparent:true,depthWrite:false});
  function shadow(parent,x,z,w,d){
    const plane=new T.Mesh(new T.PlaneGeometry(w,d),shadowMat);
    plane.position.set(x,0,z);
    plane.rotation.x=-Math.PI/2;
    parent.add(plane);
  }
  shadow(tree,0,0,5.65,5.3);
  const friends=group(scene);
  function snowman(x,z,yaw,s,red){
    const snow=0xe4f2ff, coal=0x201821, carrot=0xff6504;
    const scarf=red?0xb80923:0x007775;
    const man=group(friends,x,0,z);
    man.rotation.y=yaw;
    man.scale.setScalar(s);
    shadow(man,0,0,1.95,1.95);
    ball(man,snow,0,.42,0,.49,.485,.475);
    ball(man,snow,0,.94,0,.371,.365,.37);
    ball(man,snow,0,1.41,0,.341,.33,.34);
    ball(man,scarf,0,1.17,0,.366,.114,.364);
    const side=red?-1:1;
    const tail=[[side*.13,1.2,.31],[side*.18,1.05,.34],[side*.2,.88,.345],[side*.25,.69,.32]];
    rod(man,tail,.077,scarf);
    for(const yy of [.77,.84])ball(man,0xffdea1,side*(.25-(yy-.69)*.29),yy,.33,.08,.018,.079);
    for(const sign of [-1,1]){
      ball(man,coal,sign*.122,1.476,.31,.036,.044,.034,gloss);
      ball(man,0xff9180,sign*.21,1.37,.264,.054,.032,.018);
      const raise=(sign===side);
      rod(man,[[sign*.3,.91,0],[sign*.52,1.006,0],[sign*.7,raise?1.26:1.075,.025]],.027,0x452217);
      rod(man,[[sign*.565,raise?1.07:1.028,0],[sign*.56,raise?1.235:1.16,0]],.02,0x452217);
    }
    for(let j=-2;j<=2;j++) ball(man,coal,j*.047,1.292+j*j*.009,.32-j*j*.002,.015);
    for(const [y,f] of [[1,.369],[.81,.353],[.58,.452]])ball(man,coal,0,y,f,.038);
    shape(man,cone,soft,carrot,0,1.398,.436,.071,.28,.071,Math.PI*.52);
    const hat=group(man,0,1.64,0);
    hat.rotation.z=red?.148:-.16;
    if(red) {
      shape(hat,cylinder,soft,0x10223b,0,.18,0,.286,.39,.286);
      shape(hat,cylinder,soft,0x10192e,0,0,0,.441,.066,.441);
      shape(hat,cylinder,soft,scarf,0,.1,0,.3,.105,.3);
      ball(hat,snow,-.1,.39,0,.2,.039,.21);
      ball(hat,0x068345,.16,.095,.23,.111,.045,.047);
      ball(hat,0xe61b1b,.22,.11,.23,.047);
    } else {
      ball(hat,scarf,0,.048,0,.335,.307,.335);
      for(let j=0;j<27;j++){
        const a=j*tau/27;
        ball(hat,scarf,Math.sin(a)*.307,.037,Math.cos(a)*.307,.048,.09,.048);
      }
      ball(hat,snow,0,.36,0,.124);
      ball(hat,0xf7d084,0,.156,0,.317,.041,.317);
    }
  }
  snowman(-2.19,1.16,.34,1.04,true);
  snowman(2.19,1.42,-.4,.89,false);
  function gift(x,z,w,h,color,ribbon,yaw) {
    const box=group(gifts,x,0,z);
    box.rotation.y=yaw;
    shadow(box,0,0,w*1.9,w*1.9);
    shape(box,cube,soft,color,0,h*.5,0,w,h,w);
    shape(box,cube,soft,color,0,h*.91,0,w*1.06,h*.22,w*1.06);
    for(let i=0;i<2;i++)shape(box,cube,gloss,ribbon,0,h*.515,0,w*.144,h*1.035,w*1.08,0,i*Math.PI/2);
    for(const sign of [-1,1])shape(box,ring,gloss,ribbon,sign*w*.145,h*1.04+w*.072,0,w*.17,w*.09,w*.43,0,0,sign*.35);
    ball(box,ribbon,0,h*1.06,0,w*.073);
  }
  gift(-1.14,1.73,.64,.54,0xb90024,0xffbf31,-.21);
  gift(-.56,2.12,.46,.37,0xf6d599,0xc8001c,.26);
  gift(.66,1.76,.72,.585,0x017166,0xffbe38,.23);
  gift(1.18,2.19,.47,.365,0xc71228,0xffd059,-.22);
  gift(.05,2.51,.48,.286,0xb30923,0xffdf72,-.1);
  for(const {parent,material,geometry,items} of batches){
    const mesh = new T.InstancedMesh(geometry,material,items.length);
    items.forEach(({matrix,color},i)=>{
      mesh.setMatrixAt(i,matrix);
      mesh.setColorAt(i,color);
    });
    parent.add(mesh);
  }
  function resize(){
    renderer.setPixelRatio(density);
    renderer.setSize(width,height,false);
    camera.left=-width/(2*scale);
    camera.right=-camera.left;
    camera.top=baseline/scale;
    camera.bottom=(baseline-height)/scale;
    camera.updateProjectionMatrix();
    lights.uniforms.size.value=scale*density*.43;
  }
  function draw(){
    tree.scale.set(Math.max(.001,progress),Math.max(.001,progress)*stretch,Math.max(.001,progress));
    tree.rotation.y=angle;
    decor.visible=elapsed>1.82;
    decor.scale.setScalar(.7+.3*smooth((elapsed-1.82)/.54));
    gifts.scale.setScalar(Math.max(.001,smooth((elapsed-2.25)/.56)));
    top.scale.setScalar(Math.max(.001,smooth((elapsed-2.58)/.55)));
    top.rotation.y=-angle+.25*Math.sin(time*.65);
    lights.uniforms.clock.value=time;
    lights.visible=illuminated;
    goldStar.emissiveIntensity=illuminated?.56:.03;
    fire.intensity=illuminated?4.25:0;
    renderer.render(scene,camera);
  }
  return {draw,resize};
}
function createCard(){
  hint='轻点圣诞树，许下你的心愿';
  byId('notice').textContent=hint;
  stage.setAttribute('aria-label','雪夜里的圣诞树和两位雪人，轻点许愿');
  stage.style.cursor='pointer';
  const canvas=document.createElement('canvas');
  canvas.id='model';
  stage.replaceChildren(canvas);
  const ctx=canvas.getContext('2d');
  const cards=[0,1,2].map(index=>{
    const img=new Image();
    img.src='card'+index+'.webp';
    return img;
  });
  function resize(){
    canvas.width=width*density;
    canvas.height=height*density;
    ctx.setTransform(density,0,0,density,0,0);
  }
  function draw(){
    ctx.clearRect(0,0,width,height);
    function place(img,xScale,yScale){
      if(!img.naturalWidth)return;
      const w=scale*6.625*xScale;
      ctx.drawImage(img,(width-w)/2,baseline-7*scale*yScale,w,7.5*scale*yScale);
    }
    place(cards[illuminated?0:1],progress,progress*stretch);
    place(cards[2],1,1);
  }
  return {draw,resize};
}
let stretch=1;
function resize(){
  width=stage.clientWidth;
  height=stage.clientHeight;
  density=Math.min(devicePixelRatio||1,2,Math.sqrt(2300000/(height*width)));
  fx.width=width*density;
  fx.height=height*density;
  pen.setTransform(density,0,0,density,0,0);
  const upper=document.querySelector('header').getBoundingClientRect().bottom+height*.028;
  const lower=height<=460?height*.93:document.querySelector('nav').getBoundingClientRect().top-height*.062;
  scale=Math.min((lower-upper)/7.14,width/6.03);
  stretch=Math.min(1.18,(lower-upper)/scale/7.14);
  baseline=lower-.39*scale;
  flakes=Array.from({length:Math.min(560,width*.6)},()=>{
    const depth=random()**2;
    return {x:random()*width,y:random()*height,r:.46+depth*2.25,phase:random()*tau,speed:22+depth*60,alpha:.28+random()*.65};
  });
  if(model)model.resize();
}
function sparkle(x,y,r,tint){
  pen.fillStyle=tint;
  pen.beginPath();
  pen.moveTo(x,y-r);
  pen.quadraticCurveTo(x+r*.1,y-r*.12,x+r*.75,y);
  pen.quadraticCurveTo(x+r*.1,y+r*.12,x,y+r);
  pen.quadraticCurveTo(x-r*.1,y+r*.12,x-r*.75,y);
  pen.quadraticCurveTo(x-r*.1,y-r*.12,x,y-r);
  pen.fill();
}
function burst(x,y,n){
  if(reduced.matches)return;
  for(let i=0;i<n;i++){
    const speed=scale*(.32+random()*2.35);
    const a=random()*tau;
    sparks.push({x,y,vx:Math.sin(a)*speed,vy:Math.cos(a)*speed,age:0,size:1+random()*4});
  }
  sparks=sparks.slice(-220);
}
function weather(dt){
  pen.clearRect(0,0,width,height);
  if(snowing){
    pen.fillStyle='#fff';
    for(const flake of flakes){
      flake.y=(flake.y+flake.speed*dt)%height;
      flake.x=(width+flake.x+dt*(10+15*Math.sin(time+flake.phase)))%width;
      pen.globalAlpha=flake.alpha;
      pen.beginPath();
      pen.arc(flake.x,flake.y,flake.r,0,tau);
      pen.fill();
    }
  }
  pen.globalAlpha=1;
  if(illuminated && elapsed>2.6){
    const x=width/2,y=baseline-6.345*scale*stretch;
    const r=scale*(.98+.13*Math.sin(time*3));
    const glow=pen.createRadialGradient(x,y,0,x,y,r);
    glow.addColorStop(0,'#fff8c9ed');
    glow.addColorStop(.31,'#ffcf5b65');
    glow.addColorStop(1,'#ffae1800');
    pen.globalAlpha=smooth((elapsed-2.6)*2);
    pen.fillStyle=glow;
    pen.fillRect(x-r,y-r,2*r,2*r);
    sparkle(x,y,scale*.237,'#fffae4');
    for(let j=0;j<51;j++){
      const f=((time*.051+j*.617)%1);
      const dx=(.45+f*1.9)*Math.sin(time*.62+j*127);
      pen.globalAlpha=Math.max(0,Math.sin(time*3.6+j*52))**7;
      sparkle(x+scale*dx,y+(f*5.7+.14)*scale*stretch,scale*.083,'#fff0ac');
    }
  }
  if(elapsed<3.25){
    for(let i=0;i<108;i++){
      const f=(elapsed*.63+i*.413)%1;
      const a=elapsed*3+i*2.71;
      const x=width/2+scale*(2.6-2.45*f)*Math.sin(a);
      const y=baseline-scale*stretch*progress*f*6.25;
      pen.globalAlpha=(1-smooth((elapsed-2.43)/.82))*Math.sin(f*Math.PI);
      sparkle(x,y,scale*(.025+.056*f),'#ffdd79');
    }
  }
  sparks=sparks.filter(p=>p.age<1.22);
  for(const p of sparks){
    p.x+=p.vx*dt;
    p.y+=p.vy*dt;
    p.vy+=scale*2*dt;
    p.age+=dt;
    pen.globalAlpha=clamp(1-p.age/1.22);
    sparkle(p.x,p.y,p.size,'#ffe397');
  }
  pen.globalAlpha=1;
}
function animate(now){
  frameId=requestAnimationFrame(animate);
  if(last && now-last<30)return;
  const dt=last?Math.min((now-last)/1000,.5):0;
  last=now;
  if(!reduced.matches)time+=dt;
  const nextElapsed=reduced.matches?4:(now-started)/1000;
  if(elapsed<2.97 && nextElapsed>=2.97 && illuminated)burst(width/2,baseline-scale*stretch*6.35,65);
  elapsed=nextElapsed;
  progress=.095+.905*smooth(elapsed/2.68);
  if(!drag){
    angle+=velocity*dt;
    velocity*=Math.exp(-dt*4);
    if(!reduced.matches) angle+=dt*(elapsed<2.65?.9:.105);
  }
  if(model)model.draw();
  weather(reduced.matches?0:dt);
}
let started;
function replay(){
  started=performance.now();
  angle=velocity=0;
  elapsed=reduced.matches?4:0;
  sparks=[];
  if(reduced.matches)say('已按系统设置显示完整圣诞树');
}
function switchButton(id,active,feedback){
  byId(id).setAttribute('aria-pressed',String(active));
  icon(byId(id));
  say(feedback);
}
byId('snow').onclick=()=>{
  snowing=!snowing;
  switchButton('snow',snowing,snowing?'已开启降雪':'已停止降雪');
};
byId('lights').onclick=()=>{
  illuminated=!illuminated;
  switchButton('lights',illuminated,illuminated?'彩灯已点亮':'彩灯已熄灭');
};
byId('replay').onclick=replay;
byId('share').onclick=async()=>{
  const url=location.href.split(/[?#]/)[0];
  if(/MicroMessenger/i.test(navigator.userAgent)){
    say('轻点微信右上角的「···」，选择「发送给朋友」或「分享到朋友圈」',true);
    return;
  }
  if(navigator.share){
    try {
      await navigator.share({title:document.title,text:'送你一棵雪夜里的圣诞树，愿你岁岁平安。',url});
      return;
    } catch(error){
      if(error.name==='AbortError')return;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    say('链接已复制，快去分享吧');
  }catch{
    say('长按下方网址即可复制',true);
    const input=byId('copy');
    input.value=url;
    input.style.display='block';
    input.select();
  }
};
stage.onpointerdown=e=>{
  if(drag)return;
  stage.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,startX:e.clientX,t:e.timeStamp,moved:false};
  velocity=0;
};
stage.onpointermove=e=>{
  if(!drag||drag.id!==e.pointerId)return;
  const delta=(e.clientX-drag.x)/scale*.87;
  if(Math.hypot(e.clientX-drag.startX,e.clientY-drag.y)>6)drag.moved=true;
  angle+=delta;
  velocity=Math.max(-4,Math.min(4,delta*1000/Math.max(16,e.timeStamp-drag.t)));
  drag.x=e.clientX;
  drag.t=e.timeStamp;
};
stage.onpointerup=e=>{
  if(!drag||drag.id!==e.pointerId)return;
  if(!drag.moved){
    burst(e.clientX,e.clientY,37);
    say(wishes[wishIndex++%wishes.length]);
  }
  if(!drag.moved||e.timeStamp-drag.t>90||reduced.matches)velocity=0;
  drag=null;
};
stage.onpointercancel=()=>{drag=null;velocity=0};
document.addEventListener('visibilitychange',()=>{
  cancelAnimationFrame(frameId);
  if(!document.hidden){
    last=0;
    frameId=requestAnimationFrame(animate);
  }
});
try{
  model=createModel();
  byId('model').addEventListener('webglcontextlost',()=>{
    model=createCard();
    resize();
  });
}catch(error){
  console.warn('3D rendering unavailable',error);
  model=createCard();
}
window.addEventListener('resize',resize);
window.addEventListener('pageshow',resize);
window.addEventListener('load',resize);
resize();
replay();
frameId=requestAnimationFrame(animate);

