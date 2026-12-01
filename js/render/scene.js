import * as T from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { table } from '../config/tableLayout.js';
import { buildTable } from './tableMesh.js';
import { buildBall } from './ballMesh.js';
import { buildEffects } from './effects.js';

const views = [
  {name:'CLASSIC', elevation:74, fov:23},
  {name:'DYNAMIC', elevation:60, fov:30},
  {name:'COCKPIT', elevation:40, fov:44}
];

function bakeReflection(scene, renderer) {
  const panels = new T.Group();
  for (const [x,y,z,w,h,color] of [
    [-6,3,0,14,1.4,0xb5eaff], [6,3,-2,13,1,0xffbb92], [0,7,-8,8,4,0xffffff]
  ]) {
    const panel = new T.Mesh(new T.PlaneGeometry(w,h),
      new T.MeshBasicMaterial({color,side:T.DoubleSide}));
    panel.position.set(x,y,z); panel.lookAt(0,0,0); panels.add(panel);
  }
  scene.add(panels);
  const pmrem = new T.PMREMGenerator(renderer);
  const reflection = pmrem.fromScene(scene,0.025,0.1,60);
  scene.environment = reflection.texture;
  scene.remove(panels);
  for (const panel of panels.children) { panel.geometry.dispose(); panel.material.dispose(); }
  pmrem.dispose();
}

export function createScene(canvas, world) {
  const renderer = new T.WebGLRenderer({canvas, antialias:false, powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  const scene = new T.Scene();
  scene.background = new T.Color(0x091422);
  const camera = new T.PerspectiveCamera(23,1,0.1,120);
  const ambient = new T.HemisphereLight(0xc9eaff,0x293355,1.15);
  scene.add(ambient);
  const lamp = new T.DirectionalLight(0xffe1c5,1.8);
  lamp.position.set(-4,9,-5); scene.add(lamp);
  const syncTable = buildTable(scene,world);
  bakeReflection(scene,renderer);
  const ballMeshes = Array.from({length:3},()=>buildBall(scene)), effects = buildEffects(scene);
  // A dim star chart behind the cabinet gives the moving camera depth cues.
  const sky = new T.BufferGeometry(), stars = [];
  for (let i=0;i<740;i++) {
    const x=((i*193)%997)/997*90-45, z=((i*i*31+i*79)%991)/991*90-45;
    stars.push(x,-2-i%5,z);
  }
  sky.setAttribute('position',new T.Float32BufferAttribute(stars,3));
  scene.add(new T.Points(sky,new T.PointsMaterial({color:0x64869c,size:0.037})));
  const composer = new EffectComposer(renderer);
  composer.renderTarget1.samples = composer.renderTarget2.samples = 2;
  composer.addPass(new RenderPass(scene,camera));
  const bloom = new UnrealBloomPass(new T.Vector2(1,1),0.38,0.20,0.78);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  let view = 0, elevation = views[0].elevation, targetZ = 0, oldWorld;
  const cabinetsEnds = [-table.length/2-0.32,table.length/2+0.32];
  const cabinetHeights = [-0.65,1.8];
  const flashes = new Map();
  const resize = () => {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    camera.aspect = width / height;
    renderer.setSize(width,height,false);
    composer.setSize(width,height);
    bloom.setSize(width * renderer.getPixelRatio(),height * renderer.getPixelRatio());
  };
  new ResizeObserver(resize).observe(canvas); resize();
  return {
    nextView() { view = (view+1)%views.length; return views[view].name; },
    render(w,dt) {
      if (oldWorld !== w) { flashes.clear(); effects.reset(); oldWorld = w; }
      for (const e of w.events) {
        if (['bumper','slingshot','target'].includes(e.type)) flashes.set(e.entityId,e.time+0.18);
      }
      syncTable(w,flashes);
      ballMeshes.forEach((sync,i)=>sync(w.balls[i]));
      const frenzy=w.game.multiball;
      scene.background.setHex(frenzy ? 0x260c29 : 0x091422);
      ambient.color.setHex(frenzy ? 0xf099ff : 0xc9eaff);
      lamp.color.setHex(frenzy ? 0xff6597 : 0xffe1c5);
      const shake = effects.update(w,dt);
      const mode = views[view], blend = 1-Math.exp(-dt*6);
      elevation += (mode.elevation-elevation)*blend;
      camera.fov += (mode.fov-camera.fov)*blend;
      targetZ += ((view===1 ? w.ball.z*0.12 : 0)-targetZ)*blend;
      const angle = T.MathUtils.degToRad(elevation), sin = Math.sin(angle), cos = Math.cos(angle);
      const tangent = Math.tan(T.MathUtils.degToRad(camera.fov)/2);
      // Fit both ends and all four corners even while interpolating camera modes.
      let distance = 0;
      for (const z of cabinetsEnds) {
        const dz = z-targetZ;
        for (const y of cabinetHeights) {
          distance = Math.max(distance, dz*cos+y*sin + Math.max(
            Math.abs(dz*sin-y*cos)/tangent, (table.width/2+0.38)/(camera.aspect*tangent)));
        }
      }
      camera.far=Math.max(120,distance+30);
      camera.position.set(shake*Math.sin(w.time*77),distance*sin,targetZ+distance*cos);
      camera.lookAt(0,0,targetZ+shake*Math.cos(w.time*65));
      camera.updateProjectionMatrix();
      // Center the projected cabinet, including perspective foreshortening at low angles.
      let bottom=Infinity, top=-Infinity;
      for (const z of cabinetsEnds) for (const y of cabinetHeights) {
        const dz=z-targetZ, depth=distance-dz*cos-y*sin;
        const screenY=(y*cos-dz*sin)/(depth*tangent);
        bottom=Math.min(bottom,screenY);
        top=Math.max(top,screenY);
      }
      camera.projectionMatrix.elements[9]=(top+bottom)/2;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      composer.render(dt);
    }
  };
}
