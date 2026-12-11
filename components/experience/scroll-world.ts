import * as THREE from 'three';
import { clampWorldProgress, sampleWorldCamera, worldTransition, type Triple } from './scroll-math';
import { printStocks } from './scroll-world-print';

type Pose = { at: Triple; angle: Triple; size: Triple };
const mix = THREE.MathUtils.lerp;
const archiveAngle = .64;

function archive(x:number,y:number,z:number): Triple {
  return [3.15 + Math.cos(archiveAngle)*x + Math.sin(archiveAngle)*z, y-.47, -32.1-Math.sin(archiveAngle)*x+Math.cos(archiveAngle)*z];
}
function blend(a: Pose, b: Pose, t:number): Pose {
  const vector = (u:Triple,v:Triple):Triple => [mix(u[0],v[0],t),mix(u[1],v[1],t),mix(u[2],v[2],t)];
  return {at:vector(a.at,b.at), angle:vector(a.angle,b.angle), size:vector(a.size,b.size)};
}

const openingPlates: Triple[] = [
  [2.78,.10,.95], [3.60,-.94,.32], [1.50,1.10,-.44], [3.28,1.36,-1.34],
  [1.00,-.66,-1.68], [4.57,.82,-2.16], [2.40,-1.58,-2.39], [1.30,1.87,-3.33],
];
function plate(index:number, p:number): Pose {
  const phase = index * 2.39996, lane = index % 3, n = Math.floor(index/3);
  const width = index===0 ? 2.85 : 1.65 + .57*(1 + Math.cos(phase));
  const loose:Pose = {
    at:openingPlates[index] || [3.15+(1.50+.32*Math.sin(index))*Math.cos(phase), .14+1.66*Math.sin(phase), -.53*index],
    angle: index===0 ? [.16,-.42,-.22] : [.55*Math.sin(phase-.4), .92*Math.sin(phase+.54), .53*Math.cos(phase+.24)],
    size:[width,width*.588,.055+index%3*.02],
  };
  const side = index%2===0 ? 1 : -1;
  const corridor:Pose = {
    at:[1.32+side*(2.88+.52*Math.cos(phase)),.17+1.42*Math.sin(phase),-.3-index*.82],
    angle:[.12*Math.cos(phase),side*(-.90+.35*Math.cos(phase)),.11*Math.sin(phase)],size:[2.68,1.56,.075],
  };
  const shelf:Pose={
    at:[2.45+(n-5.5)*.49, .19+(lane-1)*1.20 + .22*Math.sin(n*.34), -24.85-(n-5.5)*.39-lane*.38],
    angle:[-.15+(lane-1)*.09,.29+(n-5.5)*.13,-.048*(n-5.5)],size:[1.61,.94,.062],
  };
  const ordered:Pose={
    at:archive((n-5.5)*.46+(lane-1)*.072, .37+(lane===1?.18:0), (lane-1)*.81),
    angle:[-.18,archiveAngle+1.04,-.11],size:[1.37,.91,.068],
  };
  const enter=worldTransition(.085+index%5*.011,.40+index%5*.012,p);
  const turn=worldTransition(.45+lane*.022,.69+lane*.024,p);
  return blend(blend(blend(loose,corridor,enter),shelf,turn),ordered,worldTransition(.70+index%4*.015,.955,p));
}

function portal(index:number,p:number): Pose {
  const phase=index*.92;
  const loose:Pose={at:[3.35+.32*Math.sin(phase),.24*Math.cos(phase),-.48-index*2.15],angle:[-.23*Math.cos(phase),-.45+.23*Math.sin(phase),.34*Math.cos(phase-.6)],size:[4.72,4.44,2.1]};
  const corridor:Pose={at:[1.32+.25*Math.sin(phase),.16*Math.sin(phase+.7),1-index*2.21],angle:[.05*Math.cos(phase),.10*Math.sin(phase),.44*Math.sin(index*.61-.85)],size:[5.05,4.38,1.9]};
  const swing:Pose={at:[2.9+(index-6)*.49,.03,-25.34-(index-6)*.55],angle:[-.10,.51+(index-6)*.14,.085*(index-6)],size:[4.25,3.54,1.08]};
  const ordered:Pose={at:archive((index-6)*.48,.57,0),angle:[-.11,archiveAngle+1.06,-.10],size:[2.86,1.68,1.29]};
  return blend(blend(blend(loose,corridor,worldTransition(.11,.38,p)),swing,worldTransition(.50,.75,p)),ordered,worldTransition(.71,.95,p));
}

function portalGeometry() {
  const frame = new THREE.Shape();
  frame.moveTo(-.5,-.5);frame.lineTo(.5,-.5);frame.lineTo(.5,.5);frame.lineTo(-.5,.5);frame.closePath();
  const aperture = new THREE.Path();
  aperture.moveTo(-.449,-.444);aperture.lineTo(-.449,.444);aperture.lineTo(.449,.444);aperture.lineTo(.449,-.444);aperture.closePath();
  frame.holes.push(aperture);
  return new THREE.ExtrudeGeometry(frame,{depth:.115,bevelEnabled:true,bevelSegments:1,bevelSize:.003,bevelThickness:.006,curveSegments:1}).translate(0,0,-.0575);
}

export function createScrollWorld(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'low-power'});
  const scene=new THREE.Scene(), camera=new THREE.PerspectiveCamera(42,1,.065,105);
  const ink=new THREE.Color('#101110'), paper=new THREE.Color('#f1eee7'), backdrop=ink.clone();
  scene.background=backdrop;
  const fog=new THREE.Fog(ink,9,38);
  scene.fog=fog;
  const geometries:THREE.BufferGeometry[]=[];
  const materials:THREE.Material[]=[];
  const instances:THREE.InstancedMesh[]=[];
  const record=<T extends THREE.BufferGeometry>(g:T)=>{geometries.push(g);return g;};
  const finish=(color:string,roughness=.76)=>{
    const m=new THREE.MeshStandardMaterial({color,roughness,metalness:.06});materials.push(m);return m;
  };
  function dispose() {
    instances.forEach(mesh=>mesh.dispose());
    geometries.forEach(geo=>geo.dispose());
    materials.forEach(mat=>{ if(mat instanceof THREE.MeshStandardMaterial) mat.map?.dispose(); mat.dispose(); });
    scene.traverse(object=>{if(object instanceof THREE.DirectionalLight) object.shadow.dispose();});
    renderer.dispose();
  }
  try {
    renderer.outputColorSpace=THREE.SRGBColorSpace;
    renderer.toneMapping=THREE.NoToneMapping;
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=THREE.PCFShadowMap;
    const stocks=printStocks(renderer);materials.push(...stocks);
    const slab=record(new THREE.BoxGeometry(1,1,1));
    const uv=slab.getAttribute('uv');
    for(let i=0;i<uv.count;i++) {
      const face=Math.floor(i/4);
      if(face===4) uv.setX(i,uv.getX(i)*.97);
      else uv.setX(i,face===5?.995:.98);
    }
    const frame=record(portalGeometry()), box=record(new THREE.BoxGeometry(1,1,1));
    const chalk=finish('#f0efea'), alloy=finish('#85898a',.42), charcoal=finish('#292b2d'), vermilion=finish('#fc6338');
    const batch=(geometry:THREE.BufferGeometry,material:THREE.Material,count:number)=>{
      const mesh=new THREE.InstancedMesh(geometry,material,count);
      mesh.frustumCulled=false;mesh.castShadow=true;mesh.receiveShadow=true;
      scene.add(mesh);instances.push(mesh);return mesh;
    };
    const plateCount=36, gateCount=13;
    const plateBatches=stocks.map((material,i)=>batch(slab,material,Math.ceil((plateCount-i)/stocks.length)));
    const gateMats=[chalk,charcoal,alloy,vermilion];
    const gateMatsByIndex=[0,2,1,0,3,1,0,2,1,0,3,1,2];
    const gates=gateMats.map((mat,i)=>batch(frame,mat,gateMatsByIndex.filter(n=>n===i).length));
    const rack=new THREE.Group();scene.add(rack);
    rack.position.set(...archive(0,-.67,0));rack.rotation.y=archiveAngle;
    const rail=(mat:THREE.Material,position:Triple,size:Triple)=>{
      const piece=new THREE.Mesh(box,mat);piece.position.set(...position);piece.scale.set(...size);piece.castShadow=true;piece.receiveShadow=true;rack.add(piece);
    };
    rail(charcoal,[0,0,0],[6.40,.26,3.27]);
    rail(vermilion,[0,.15,1.57],[6.40,.08,.105]);
    for(const z of [-1.4,-.54,.56,1.37]) rail(alloy,[0,.17,z],[6.29,.10,.08]);
    const shade=new THREE.ShadowMaterial({opacity:.16});materials.push(shade);
    const ground=new THREE.Mesh(record(new THREE.PlaneGeometry(200,200)),shade);ground.rotation.x=-Math.PI/2;ground.position.y=-1.38;ground.receiveShadow=true;scene.add(ground);
    const ambient=new THREE.HemisphereLight('#ffffff','#77818a',2.2);scene.add(ambient);
    const key=new THREE.DirectionalLight('#ffffff',2.0);key.castShadow=true;key.shadow.mapSize.set(1024,1024);key.shadow.camera.left=-9;key.shadow.camera.right=9;key.shadow.camera.top=9;key.shadow.camera.bottom=-9;key.shadow.camera.near=.1;key.shadow.camera.far=45;key.shadow.bias=-.00032;key.shadow.normalBias=.018;key.shadow.radius=3.0;scene.add(key,key.target);
    const bounce=new THREE.DirectionalLight('#e9edf4',.63);bounce.position.set(-5,3,-7);scene.add(bounce);
    const fill=new THREE.PointLight('#ffffff',32,22,2);scene.add(fill);
    const offset=new THREE.Vector3(-3.5,8,7.5);
    const jig=new THREE.Object3D();
    const stamp=(mesh:THREE.InstancedMesh,i:number,pose:Pose)=>{
      jig.position.set(...pose.at);jig.rotation.set(...pose.angle);jig.scale.set(...pose.size);jig.updateMatrix();mesh.setMatrixAt(i,jig.matrix);
    };
    return {
      resize(width:number,height:number) {
        camera.aspect=width/Math.max(1,height);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, width<760 || window.matchMedia('(pointer:coarse)').matches ? 1.25 : 1.5));
        renderer.setSize(width,height,false);
      },
      render(value:number) {
        const p=clampWorldProgress(value), shot=sampleWorldCamera(p,camera.aspect);
        camera.position.set(...shot.position);camera.up.set(0,1,0);camera.lookAt(...shot.target);camera.rotateZ(shot.roll);camera.fov=shot.fov;camera.updateProjectionMatrix();
        backdrop.copy(ink).lerp(paper,shot.paper);fog.color.copy(backdrop);fog.near=mix(9,17,shot.paper);fog.far=mix(38,49,shot.paper);
        for(let i=0;i<plateCount;i++) stamp(plateBatches[i%stocks.length],Math.floor(i/stocks.length),plate(i,p));
        const counts=[0,0,0,0];
        for(let i=0;i<gateCount;i++){const kind=gateMatsByIndex[i];stamp(gates[kind],counts[kind]++,portal(i,p));}
        instances.forEach(mesh=>{mesh.instanceMatrix.needsUpdate=true;});
        const assembly=worldTransition(.56,.83,p);rack.visible=assembly>0;ground.visible=p>.72;
        rack.scale.set(1,Math.max(.001,assembly),Math.max(.001,assembly));rack.position.y=-1.07-(1-assembly)*1.85;
        key.target.position.set(mix(2,2.5,p),0,mix(-.9,-31,p));key.position.copy(key.target.position).add(offset);fill.position.set(key.target.position.x+2.0,2.1,key.target.position.z+4.0);
        renderer.render(scene,camera);
      },
      dispose,
    };
  } catch(error) { dispose();throw error; }
}
