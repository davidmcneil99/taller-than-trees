// The things of the street that can be struck, opened or picked up: pots, chests, training posts, what falls
// out of them, and the gate at the end of each district.
import * as THREE from '../lib/three.js';
import { MB, lin } from './geo.js';
import { halo, setHalo } from './machines.js';
import { COLORS } from '../config.js';

const mul = (v, k) => [v[0] * k, v[1] * k, v[2] * k];
let G = null;
function geos() {
  if (G) return G;
  G = { pot: [] };
  for (let v = 0; v < 3; v++) { // three shapes of water pot, a pale band and a row of dark teeth round the shoulder
    const w = v === 1 ? 9 : 11, hh = v === 2 ? 30 : 24, mb = new MB(), clay = lin('#b8643c');
    mb.lathe(0, 0, [[6, 0], [w + 1.8, hh * 0.18], [w + 0.4, hh * 0.47], [w, hh * 0.53], [w - 0.6, hh * 0.6], [w - 0.9, hh * 0.66], [4.6, hh - 4], [5.4, hh - 0.6], [4.2, hh], [3.2, hh - 2.5]], 12, (t, u, y) => (y > hh * 0.59 && y < hh * 0.67 ? lin('#f0d9b0') : y > hh * 0.46 && y < hh * 0.54 ? lin('#2a1830') : y > hh - 1 ? mul(clay, 0.6) : clay));
    G.pot.push(mb.build());
  }
  { // chest: a strapped box, and its barrel lid hinged along one end
    const mb = new MB(), wood = lin('#6b3d2a'), gold = lin('#d9a441');
    mb.box(-19, 0, -12, 19, 16, 12, wood, { top: mul(wood, 0.6) });
    mb.box(-19.6, 6, -12.6, 19.6, 8.6, 12.6, gold); for (const x of [-14, 11]) mb.box(x, -0.2, -12.7, x + 3, 16.2, 12.7, gold);
    mb.box(-2.5, 9, 12, 2.5, 14.5, 13.6, gold);
    G.chest = mb.build();
    const lid = new MB(), lw = lin('#84492f'), n = 8;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI, a1 = ((i + 1) / n) * Math.PI, x0 = 19 - Math.cos(a0) * 19, x1 = 19 - Math.cos(a1) * 19, y0 = Math.sin(a0) * 8, y1 = Math.sin(a1) * 8, am = (a0 + a1) / 2, nx = -Math.cos(am) * 0.4, ny = Math.sin(am) * 0.9 + 0.3, strap = x0 < 8.2 && x1 > 4.8 || x0 < 33.2 && x1 > 29.8;
      lid.quad([x0, y0, 12], [x1, y1, 12], [x1, y1, -12], [x0, y0, -12], [nx, ny, 0], strap ? gold : lw);
      lid.face([x0, 0, 12], [x1, 0, 12], [x1, y1, 12], [0, 0, 1], lw); lid.face([x0, 0, 12], [x1, y1, 12], [x0, y0, 12], [0, 0, 1], lw);
      lid.face([x1, 0, -12], [x0, 0, -12], [x1, y1, -12], [0, 0, -1], lw); lid.face([x0, 0, -12], [x0, y0, -12], [x1, y1, -12], [0, 0, -1], lw);
    }
    G.lid = lid.build();
  }
  { // training post: rope lashings, a padded head
    const mb = new MB(), wood = lin('#7a5038');
    mb.limb(0, -2, 0, 0, 68, 0, 6.2, 5.6, 8, mul(wood, 0.8), wood);
    for (const y of [22, 40, 58]) mb.lathe(0, 0, [[6.4, y - 3.4], [7.6, y - 2], [7.6, y + 2], [6.4, y + 3.4]], 8, lin('#d8c39a'));
    mb.lathe(0, 0, [[6, 65], [10.5, 68], [11, 74], [10, 79], [5, 81.4]], 8, lin('#c96a3a'), { capTop: true });
    G.post = mb.build();
  }
  { // cowrie, and the small bright seed
    const mb = new MB(); mb.ball(0, 0, 0, 4.2, 5.8, 2.6, 6, lin('#fff3d6')); mb.ball(0, 0, 2.2, 0.8, 4.4, 0.9, 4, lin('#7a5a2a')); mb.ball(0, 0, -2.2, 0.8, 4.4, 0.9, 4, lin('#7a5a2a')); G.cowrie = mb.build();
    const s = new MB(); s.ball(0, 0, 0, 3.4, 4.8, 3.4, 6, [1, 1, 1]); G.seed = s.build();
  }
  return G;
}

export class Props3D {
  constructor(stage) {
    this.stage = stage; this.models = new Map(); this.picks = new Map(); this.door = null; this.doorKey = null;
    this.seedMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(COLORS.seed).multiplyScalar(2.4), fog: false });
    this.heartMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff7a8a').multiplyScalar(2.4), fog: false });
  }
  sync(game) {
    const g = geos(), mats = this.stage.mats, root = this.stage.actors;
    for (const it of game.props) {
      let m = this.models.get(it);
      if (!m) {
        m = { group: new THREE.Group() };
        const add = (geo, parent = m.group) => { const x = new THREE.Mesh(geo, mats.lit.plain); x.castShadow = true; x.receiveShadow = true; parent.add(x); return x; };
        if (it.type === 'pot') add(g.pot[it.variant || 0]);
        else if (it.type === 'chest') { add(g.chest); m.lid = new THREE.Group(); m.lid.position.set(-19, 16, 0); add(g.lid, m.lid); m.group.add(m.lid); m.glow = halo(root); }
        else add(g.post);
        m.group.position.set(it.x, -it.y, it.type === 'pot' ? -14 - ((it.x * 7) % 12) : it.type === 'chest' ? -10 : 0);
        root.add(m.group); this.models.set(it, m);
      }
      if (it.type === 'chest') {
        m.group.rotation.z = -it.wob * 0.05;
        const want = it.open ? 1.15 : 0; m.lid.rotation.z += (want - m.lid.rotation.z) * 0.3;
        // its glow stands behind it, so the chest itself stays solid and is not washed out by its own light
        setHalo(m.glow, it.x, -it.y + 18, -26, it.open ? 0 : 46, 0.42 * (0.7 + Math.sin(it.t * 3) * 0.25), 0.32 * (0.7 + Math.sin(it.t * 3) * 0.25), 0.14);
      } else if (it.type !== 'pot') m.group.rotation.z = -it.wob * 0.06;
    }
    for (const [it, m] of this.models) if (it.dead || game.props.indexOf(it) < 0) { root.remove(m.group); if (m.glow) { root.remove(m.glow); m.glow.material.dispose(); } this.models.delete(it); }
    // loot: cowries tumble, seeds and hearts glow
    for (const pk of game.pickups) {
      let m = this.picks.get(pk);
      if (!m) {
        const cow = pk.type === 'cowrie';
        m = { mesh: new THREE.Mesh(cow ? g.cowrie : g.seed, cow ? mats.lit.plain : pk.type === 'seed' ? this.seedMat : this.heartMat), glow: cow ? null : halo(root) };
        m.mesh.castShadow = cow; root.add(m.mesh); this.picks.set(pk, m);
      }
      m.mesh.position.set(pk.x, -pk.y, 6); m.mesh.rotation.set(0, pk.t * 5, -pk.rot);
      if (m.glow) { const c = pk.type === 'seed' ? [0.3, 0.9, 0.5] : [1, 0.35, 0.42]; setHalo(m.glow, pk.x, -pk.y, 8, 18, c[0], c[1], c[2]); }
    }
    for (const [pk, m] of this.picks) if (pk.dead || game.pickups.indexOf(pk) < 0) { root.remove(m.mesh); if (m.glow) { root.remove(m.glow); m.glow.material.dispose(); } this.picks.delete(pk); }
    // the gate out of the district
    const ex = game.level.exit, show = !game.boss && ex.x > 0, key = show ? game.level.seed + ':' + ex.x : null;
    if (key !== this.doorKey) { this.dropDoor(); this.doorKey = key; if (show) this.buildDoor(ex.x, ex.y); }
    if (this.door) {
      const t = game.time, a = 0.55 + Math.sin(t * 2) * 0.12 + (game.exitT > 0 ? 0.5 : 0);
      this.door.veil.material.opacity = a;
      setHalo(this.door.glow, ex.x, -ex.y + 60, -8, 90, 0.1 * a, 0.5 * a, 0.46 * a);
      this.door.motes.forEach((m, i) => { const yy = (t * 40 + i * 23) % 134; m.position.set(-26 + ((i * 37) % 52), yy, -20); });
    }
  }
  buildDoor(x, y) {
    const mats = this.stage.mats, grp = new THREE.Group(), mb = new MB(), glow = new MB(), veil = new MB();
    const wall = lin('#8a4a34'), pier = lin('#7a3f2e'), z0 = -62, z1 = -24;
    mb.taper(-50, -4, z0, 50, 150, z1, 2, 2, 0, mul(wall, 0.8), wall);
    mb.box(-52, 138, z0 - 1, 52, 151, z1 + 1.6, lin('#ead9b5'));
    for (let i = 0; i < 10; i++) mb.face([-50 + i * 10, 139, z1 + 1.9], [-40 + i * 10, 139, z1 + 1.9], [-45 + i * 10, 150, z1 + 1.9], [0, 0, 1], lin('#2f4494'));
    for (const px of [-52, 52]) { mb.lathe(px, z1 - 4, [[14, -4], [12.4, 60], [11.6, 176], [8, 196], [3, 208], [0.6, 215]], 8, (t) => (t > 0.86 ? lin('#ffe9b0') : pier), { capTop: true }); }
    // the dark of the archway, then the veil of light that hangs in it
    const arch = (m, w, h, z, col, colTop) => { const r = w / 2, ys = h - r, pts = []; for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI; pts.push([Math.cos(a) * r, ys + Math.sin(a) * r]); } m.quad([-r, 0, z], [r, 0, z], [r, ys, z], [-r, ys, z], [0, 0, 1], col, null, col, colTop, colTop); m.fanZ(0, ys, z, pts, colTop); };
    arch(mb, 64, 134, z1 + 0.4, lin('#120a1a'), lin('#120a1a'));
    arch(veil, 64, 134, z1 + 1.2, [0.25, 0.88, 0.82], [0.02, 0.07, 0.065]);
    for (let i = 0; i < 12; i++) { const a0 = (i / 12) * Math.PI, a1 = ((i + 1) / 12) * Math.PI; glow.limb(Math.cos(a0) * 32, 102 + Math.sin(a0) * 32, z1 + 1.4, Math.cos(a1) * 32, 102 + Math.sin(a1) * 32, z1 + 1.4, 0.9, 0.9, 4, [0.5, 1.8, 1.65]); }
    for (const sx of [-32, 32]) glow.limb(sx, 0, z1 + 1.4, sx, 102, z1 + 1.4, 0.9, 0.9, 4, [0.5, 1.8, 1.65]);
    const body = new THREE.Mesh(mb.build(), mats.lit.plaster); body.castShadow = true; body.receiveShadow = true;
    const gl = new THREE.Mesh(glow.build(), mats.glow);
    const vm = new THREE.Mesh(veil.build(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.6 })); vm.renderOrder = 8;
    grp.add(body, gl, vm);
    const moteGeo = new THREE.PlaneGeometry(1.6, 9), moteMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.75, 1, 0.96), transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const motes = []; for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(moteGeo, moteMat); m.renderOrder = 9; grp.add(m); motes.push(m); }
    grp.position.set(x, -y, 0); this.stage.actors.add(grp);
    this.door = { grp, veil: vm, motes, glow: halo(this.stage.actors), geos: [body.geometry, gl.geometry, vm.geometry, moteGeo], mats: [vm.material, moteMat] };
  }
  dropDoor() {
    const d = this.door; if (!d) return;
    this.stage.actors.remove(d.grp); this.stage.actors.remove(d.glow); d.glow.material.dispose(); for (const g of d.geos) g.dispose(); for (const m of d.mats) m.dispose();
    this.door = null;
  }
  clear() {
    const root = this.stage.actors;
    for (const m of this.models.values()) { root.remove(m.group); if (m.glow) { root.remove(m.glow); m.glow.material.dispose(); } }
    for (const m of this.picks.values()) { root.remove(m.mesh); if (m.glow) { root.remove(m.glow); m.glow.material.dispose(); } }
    this.models.clear(); this.picks.clear(); this.dropDoor(); this.doorKey = null;
  }
}
