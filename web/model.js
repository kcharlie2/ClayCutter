// The 3D view: drag to turn, scroll or pinch to zoom.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const PLAIN = 0xf4f2ec;
/** Returns null where WebGL is not available. */
export function createModelView(box) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch { return null; }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  box.append(renderer.domElement);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, 1, 8000);
  camera.up.set(0, 0, 1);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x5a6cc8, 1.5));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(-1, -0.6, 1.3);
  scene.add(sun);
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: PLAIN, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
  mesh.visible = false;
  scene.add(mesh);
  // Thin lines along the corners, for flat parts whose shallow design hardly shows otherwise.
  const corners = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x555b75 }));
  corners.visible = false;
  scene.add(corners);
  const orbit = new OrbitControls(camera, renderer.domElement), draw = () => renderer.render(scene, camera);
  orbit.addEventListener('change', draw);
  let overall = [60, 60, 15];

  function frame() {
    const [w, h, z] = overall, far = Math.max(h, w / camera.aspect, z) * 2.3 + z;
    orbit.target.set(0, 0, z > w / 2 ? z / 2 : z / 3); // a roller stands tall
    camera.position.set(-0.25 * far, -0.72 * far, 0.8 * far);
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
    /** @param faces for a tray or two pieces, which part each triangle belongs to; the parts get the colors of the key in style.css */
    show(positions, size, reframe, faces) {
      mesh.geometry.dispose();
      const shape = new THREE.BufferGeometry();
      shape.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      if (faces) {
        const style = getComputedStyle(box), tints = [1, 2, 3].map(n => new THREE.Color(style.getPropertyValue(`--part-${n}`).trim()));
        const colors = new Float32Array(positions.length);
        faces.forEach((n, i) => { for (let j = 0; j < 3; j++) tints[n - 1].toArray(colors, 9 * i + 3 * j); });
        shape.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      }
      if (mesh.material.vertexColors !== !!faces) { mesh.material.vertexColors = !!faces; mesh.material.color.set(faces ? 0xffffff : PLAIN); mesh.material.needsUpdate = true; }
      mesh.geometry = toCreasedNormals(shape, Math.PI / 6); // curves look round, corners stay sharp
      mesh.visible = true; overall = size;
      corners.geometry.dispose();
      corners.geometry = faces ? new THREE.EdgesGeometry(shape, 40) : new THREE.BufferGeometry();
      corners.visible = !!faces;
      if (reframe) frame(); else draw();
    },
    clear() { mesh.visible = corners.visible = false; draw(); },
  };
}
