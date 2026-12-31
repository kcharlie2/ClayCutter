// The 3D view: drag to turn, scroll or pinch to zoom.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

/** Returns null where WebGL is not available. */
export function createModelView(box) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch { return null; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  box.append(renderer.domElement);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, 1, 8000);
  camera.up.set(0, 0, 1);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8f9be0, 1.3));
  scene.add(camera); // the light comes with the camera, so both sides are lit alike
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(-0.9, 0.8, 0.9);
  camera.add(sun, sun.target); sun.target.position.set(0, 0, -1);
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: 0xf4f2ec, roughness: 0.75, vertexColors: true }));
  mesh.visible = false;
  scene.add(mesh);
  const orbit = new OrbitControls(camera, renderer.domElement), draw = () => renderer.render(scene, camera);
  orbit.addEventListener('change', draw);
  let overall = [60, 60, 15];

  /** Looks at the stamping side, or at the back from below. */
  function frame(back = false) {
    const [w, h, z] = overall, far = Math.max(h, w / camera.aspect, z) * 2.1 + z;
    orbit.target.set(0, 0, z / 3);
    camera.position.set((back ? 0.2 : -0.2) * far, (back ? 0.5 : -0.5) * far, (back ? -0.95 : 0.95) * far);
    camera.near = far / 100; camera.far = far * 20;
    camera.updateProjectionMatrix(); orbit.update(); draw();
  }
  new ResizeObserver(() => {
    const w = box.clientWidth, h = box.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); draw();
  }).observe(box);

  return {
    frame,
    /** `recess` is the height of the sunken face on the back, shaded so the text on it stands out. */
    show(positions, size, { reframe, back, recess }) {
      mesh.geometry.dispose();
      const shape = new THREE.BufferGeometry();
      shape.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const tone = new Float32Array(positions.length).fill(1);
      if (recess > 0) for (let i = 0; i < positions.length; i += 9) if ([2, 5, 8].every(j => Math.abs(positions[i + j] - recess) < 1e-3)) tone.fill(0.42, i, i + 9);
      shape.setAttribute('color', new THREE.BufferAttribute(tone, 3));
      mesh.geometry = toCreasedNormals(shape, Math.PI / 6); // curves look round, corners stay sharp
      mesh.visible = true; overall = size;
      if (reframe) frame(back); else draw();
    },
    clear() { mesh.visible = false; draw(); },
  };
}
