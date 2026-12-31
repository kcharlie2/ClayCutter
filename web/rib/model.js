// The 3D view: the pot on the wheel with the rib held against it. Drag to turn, scroll or pinch to zoom.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

/** Returns null where WebGL is not available. */
export function createModelView(box) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch { return null; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  box.append(renderer.domElement);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 1, 8000);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x5a6cc8, 1.5));
  const sun = new THREE.DirectionalLight(0xfff4e6, 2.6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.6;
  scene.add(sun, sun.target);
  const mat = (color, more) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...more });
  const add = (parent, m) => { const mesh = new THREE.Mesh(new THREE.BufferGeometry(), m); mesh.castShadow = mesh.receiveShadow = true; parent.add(mesh); return mesh; };
  const clay = mat(0xc9704a, { side: THREE.DoubleSide, roughness: 0.62 }), faceClay = mat(0xe09a75, { side: THREE.DoubleSide });
  const potGroup = new THREE.Group(), hand = new THREE.Group(); scene.add(potGroup, hand);
  const pot = add(potGroup, clay), faces = [add(potGroup, faceClay), add(potGroup, faceClay)], rib = add(hand, mat(0xf4f2ec));
  const wheel = add(scene, mat(0x8f9bd8, { roughness: 0.5 })); wheel.castShadow = false;
  const swap = (mesh, g) => { mesh.geometry.dispose(); mesh.geometry = g; };
  const orbit = new OrbitControls(camera, renderer.domElement), draw = () => renderer.render(scene, camera);
  orbit.addEventListener('change', draw);
  let mode = 'both', size = { high: 100, wide: 100, right: 100, thick: 5 };

  function frame() {
    const alone = mode === 'rib', half = mode === 'pot' ? size.wide : (size.right + (alone ? -size.left : size.wide)) / 2;
    const x = mode === 'pot' ? 0 : alone ? (size.right + size.left) / 2 : (size.right - size.wide) / 2, t = Math.tan(15 * Math.PI / 180);
    const far = Math.max((size.high / 2 + (alone ? size.high * 0.12 + 8 : 26)) / t, (half + 14) / t / camera.aspect) + (alone ? 0 : size.wide * 0.5);
    orbit.target.set(x, size.high / 2 - (alone ? -size.high * 0.04 : 4), 0);
    const [a, up] = alone ? [0.45, 0.2] : [0.3, 0.36];
    camera.position.set(x + far * Math.sin(a) * Math.cos(up), size.high / 2 + far * Math.sin(up), far * Math.cos(a) * Math.cos(up));
    camera.near = far / 100; camera.far = far * 10; camera.updateProjectionMatrix(); orbit.update(); draw();
  }
  new ResizeObserver(() => {
    const w = box.clientWidth, h = box.clientHeight; if (!w || !h) return;
    const first = !camera.userData.ready; camera.userData.ready = true;
    renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); if (first) frame(); else draw();
  }).observe(box);

  return {
    frame,
    /** @param s { mesh, pot, foot, right, thick, angle, see, cut } */
    show(s, reframe) {
      mode = s.see;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(s.mesh, 3));
      swap(rib, toCreasedNormals(g, Math.PI / 15)); // the edge looks round, corners stay sharp
      // The rib touches the clay at its foot and swings around it.
      hand.position.set(s.foot, 0, 0); hand.rotation.y = mode === 'rib' ? 0 : -s.angle * Math.PI / 180; rib.position.set(-s.foot, 0, s.flat);
      const pts = s.pot.pts.map(p => new THREE.Vector2(...p));
      swap(pot, new THREE.LatheGeometry(pts, 128, 0, s.cut ? Math.PI * 1.5 : Math.PI * 2));
      faces.forEach((m, i) => { m.visible = s.cut; if (s.cut) { swap(m, new THREE.ShapeGeometry(new THREE.Shape(pts))); m.rotation.y = i ? Math.PI : -Math.PI / 2; } });
      potGroup.visible = mode !== 'rib'; hand.visible = mode !== 'pot'; wheel.visible = mode !== 'rib';
      const R = Math.max(s.right, s.pot.wide) * 1.06; swap(wheel, new THREE.CylinderGeometry(R, R, 8, 96)); wheel.position.y = -4.05;
      size = { high: s.high, wide: s.pot.wide, right: s.right, left: s.left, thick: s.thick };
      const span = Math.max(R, s.high) * 1.3; sun.position.set(-span * 0.9, span * 1.5 + s.high / 2, span * 1.3); sun.target.position.set(0, s.high / 2, 0);
      Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: span * 6 }); sun.shadow.camera.updateProjectionMatrix();
      if (reframe) frame(); else draw();
    },
  };
}
