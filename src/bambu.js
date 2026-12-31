// Writes a project file (.3mf) that opens in Bambu Studio with the printer, PLA,
// gyroid infill and Arachne walls set. It holds the model and settings, not printer
// instructions: Bambu Studio makes those when it slices.
import { zip } from './zip.js';

/** The printers a file can be made for. `room` is where one nozzle can reach, in mm. The settings are large, so they only load when needed. */
export const PRINTERS = {
  h2d: { name: 'H2D', bed: [350, 320], room: [325, 320, 320], settings: () => import('./bambu-h2d.js') },
  p1s: { name: 'P1S', bed: [256, 256], room: [256, 256, 250], settings: () => import('./bambu-p1s.js') },
};
const HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n';
const MODEL = `${HEAD}<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" requiredextensions="p">\n`;
const REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
const link = (...targets) => `${HEAD}<Relationships xmlns="${REL}">${targets.map((t, i) => `<Relationship Target="${t}" Id="rel-${i + 1}" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>`).join('')}</Relationships>`;
const uuid = n => `${String(n).padStart(8, '0')}-c1a7-4c0f-9d28-80fed5dfa1dc`;
const STILL = '1 0 0 0 1 0 0 0 1';
const safe = s => s.replace(/[&<>"\p{Cc}]/gu, c => `&#${c.charCodeAt(0) < 32 ? 32 : c.charCodeAt(0)};`);

/** Triangle corners to a list of points and which three each triangle uses. */
function shared(pos) {
  const at = new Map(), points = [], corners = [];
  const n = v => +v.toFixed(4) + 0; // no -0
  for (let i = 0; i < pos.length; i += 3) {
    const point = `x="${n(pos[i])}" y="${n(pos[i + 1])}" z="${n(pos[i + 2])}"`;
    let k = at.get(point);
    if (k === undefined) { k = points.length; at.set(point, k); points.push(point); }
    corners.push(k);
  }
  return { points, corners };
}

/**
 * @param model { positions, overall } from build(). With `parts` and `names`, each part becomes an object of its own
 * @param options { printer: 'h2d' | 'p1s', nozzle: '0.2' | '0.4' | '0.6' | '0.8', filament: 'bambu' | 'generic', name }
 * @returns {Promise<Uint8Array>} the .3mf file
 */
export async function toBambu({ positions, overall, parts, names }, { printer, nozzle, filament, name }) {
  const { name: model, bed, room, settings } = PRINTERS[printer];
  if (overall.some((v, i) => v > room[i])) throw Error(`This is too big for the Bambu Lab ${model}, which has room for ${room.join(' × ')} mm.`);
  const { BASE, CHANGES } = await settings();
  const changes = CHANGES[`${nozzle} ${filament}`];
  if (!changes) throw Error('There are no Bambu Studio settings for this nozzle and filament.');
  const title = safe(name);
  // Every object has a mesh, numbered 1, 3 and so on in a file of its own, and a number for the whole, 2, 4 and so on.
  const objects = (names ?? ['']).map((own, i) => {
    const { points, corners } = shared(names ? positions.filter((_, j) => parts[Math.floor(j / 9)] === i + 1) : positions);
    let triangles = '';
    for (let j = 0; j < corners.length; j += 3) triangles += `<triangle v1="${corners[j]}" v2="${corners[j + 1]}" v3="${corners[j + 2]}"/>\n`;
    return { mesh: 2 * i + 1, id: 2 * i + 2, file: `3D/Objects/object_${i + 1}.model`, title: safe(own ? `${name} ${own}` : name), points, triangles, count: corners.length / 3 };
  }), each = make => objects.map(make).join('\n');
  // The model is centred on 0, 0. Turned art can sit a little off it, so centre what was built.
  const mid = [0, 1].map(a => { let lo = Infinity, hi = -Infinity; for (let i = a; i < positions.length; i += 3) { lo = Math.min(lo, positions[i]); hi = Math.max(hi, positions[i]); } return +(bed[a] / 2 - (lo + hi) / 2).toFixed(3); });
  return zip({
    '[Content_Types].xml': `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`,
    '_rels/.rels': link('/3D/3dmodel.model'),
    // Bambu Studio only reads the settings of files that name it as the application.
    '3D/3dmodel.model': `${MODEL}<metadata name="Application">BambuStudio-${BASE.version}</metadata>
<metadata name="BambuStudio:3mfVersion">1</metadata>
<metadata name="Title">${title}</metadata>
<resources>${each(({ id, mesh, file }, i) => `<object id="${id}" p:UUID="${uuid(10 * i + 1)}" type="model"><components><component p:path="/${file}" objectid="${mesh}" p:UUID="${uuid(10 * i + 2)}" transform="${STILL} 0 0 0"/></components></object>`)}</resources>
<build p:UUID="${uuid(3)}">${each(({ id }, i) => `<item objectid="${id}" p:UUID="${uuid(10 * i + 4)}" transform="${STILL} ${mid.join(' ')} 0" printable="1"/>`)}</build>
</model>`,
    '3D/_rels/3dmodel.model.rels': link(...objects.map(o => `/${o.file}`)),
    ...Object.fromEntries(objects.map(({ file, mesh, points, triangles }, i) => [file, `${MODEL}<metadata name="BambuStudio:3mfVersion">1</metadata>
<resources><object id="${mesh}" p:UUID="${uuid(10 * i + 5)}" type="model"><mesh>
<vertices>\n${points.map(p => `<vertex ${p}/>`).join('\n')}\n</vertices>
<triangles>\n${triangles}</triangles>
</mesh></object></resources><build/>
</model>`])),
    'Metadata/project_settings.config': JSON.stringify({ ...BASE, ...changes }, null, 1),
    'Metadata/model_settings.config': `${HEAD}<config>
${each(({ id, mesh, title, count }) => `<object id="${id}"><metadata key="name" value="${title}"/><metadata key="extruder" value="1"/>
<part id="${mesh}" subtype="normal_part"><metadata key="name" value="${title}"/><metadata key="matrix" value="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"/>
<mesh_stat face_count="${count}" edges_fixed="0" degenerate_facets="0" facets_removed="0" facets_reversed="0" backwards_edges="0"/></part></object>`)}
<plate><metadata key="plater_id" value="1"/><metadata key="plater_name" value=""/><metadata key="locked" value="false"/><metadata key="filament_map_mode" value="Auto For Flush"/>
${each(({ id }, i) => `<model_instance><metadata key="object_id" value="${id}"/><metadata key="instance_id" value="0"/><metadata key="identify_id" value="${i + 1}"/></model_instance>`)}</plate>
</config>`,
  });
}
