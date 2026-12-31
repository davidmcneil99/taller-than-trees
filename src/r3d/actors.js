// Everything that moves: the hero, the machines, what they throw. One model per simulated thing, made when
// the thing first appears and thrown away when it is gone.
import * as THREE from '../lib/three.js';
import { Hero3D } from './hero.js';
import { MACHINES, Shot3D, Blobs, Debris, ZM } from './machines.js';
import { RIG_S } from '../rig.js';
import { Boss3D } from './boss.js';
import { Props3D } from './props3d.js';
import { MB, lin } from './geo.js';

export class Actors3D {
  constructor(stage) {
    this.stage = stage;
    this.hero = new Hero3D(stage);
    this.models = new Map(); this.shots = new Map();
    this.blobs = new Blobs(stage);
    this.props = new Props3D(stage);
    this.debris = new Debris(stage);
  }
  sync(game) {
    const p = game.player, lvl = game.level, blobs = this.blobs;
    const titled = game.menus.kind === 'title'; // on the title screen the street is empty: the only giraffe is the large one
    this.hero.update(p, game.time); this.hero.group.visible = !titled;
    this.stage.post.setForeground(titled ? 0 : 0.85);
    blobs.begin();
    if (p.shadowY !== undefined && !p.dead && !titled) {
      const d = Math.min(1, Math.max(0, (p.shadowY - p.y) / 260)); blobs.add(p.x, p.shadowY, 44 * (1 - d * 0.4), p.shadowSpan, 1 - d * 0.8);
      blobs.add(p.x, p.shadowY - 3.3, 40 * (1 - d * 0.4), p.shadowSpan, (1 - d * 0.8) * 0.85, 23.5, 4.6); // and on the kerb stones in front of her, which are the brightest thing under her feet
      // and a small dark patch under each hoof that is on, or nearly on, the ground
      if (d < 0.05) for (const J of p.rig.joints) { const lift = -J.fy * RIG_S; if (lift < 10) blobs.add(p.x + J.fx * RIG_S * p.facing, p.shadowY, 9, p.shadowSpan, 0.9 * (1 - lift / 10), 0, 9); }
    }
    const cx = game.cam.x, reach = game.L.viewW * 0.72 + 190; // machines well off screen are neither posed nor drawn
    for (const en of game.enemies) {
      let m = this.models.get(en);
      if (Math.abs(en.x - cx) > reach && en.kind !== 'undertaker') { if (m) m.hide(); continue; }
      if (!m) { const K = en.kind === 'undertaker' ? Boss3D : MACHINES[en.kind]; if (!K) continue; m = new K(this.stage, en); this.models.set(en, m); }
      m.update(en, game.time);
      // (a machine thrown high still has its shadow on the ground under it, which is how the eye judges its height)
      const far = en.state === 'launched' ? 560 : 300, d = en.grounded && !en.flying ? 0 : lvl.groundBelow(en.x, en.y - 2, far);
      if (d < far) { const k = Math.max(en.state === 'launched' ? 0.35 : 0, 1 - d / 300), rx = (en.kind === 'undertaker' ? 62 : en.hw) * (1.25 + 0.5 * k); blobs.add(en.x, en.y + d, rx, lvl.supportSpan(en.x, en.y + d, rx + 6), 0.6 + 0.4 * k, ZM); blobs.add(en.x, en.y + d - 3.3, rx * 0.9, lvl.supportSpan(en.x, en.y + d, rx + 6), (0.5 + 0.4 * k) * 0.8, 23.5, 4.6); }
    }
    for (const [en, m] of this.models) if (en.dead || game.enemies.indexOf(en) < 0) { m.dispose(); this.models.delete(en); }
    for (const pr of game.projectiles) { let m = this.shots.get(pr); if (!m) { m = new Shot3D(this.stage, pr); this.shots.set(pr, m); } m.update(pr); }
    for (const [pr, m] of this.shots) if (pr.dead || game.projectiles.indexOf(pr) < 0) { m.dispose(); this.shots.delete(pr); }
    blobs.end();
    this.props.sync(game);
    this.debris.sync(game.fx.parts);
    this.title(game);
  }
  // The title screen: the street is dimmed by a sheet of dusk hung in front of it, and a second, large giraffe
  // stands this side of the sheet, close to the lens, running through her forms.
  title(game) {
    const H = game.menus.kind === 'title' ? game.menus.hero : null, st = this.stage;
    if (!H) { if (this.tHero) { this.tHero.dispose(); this.tHero = null; st.scene.remove(this.dim); st.actors.remove(this.tBlob); st.actors.remove(this.tLedge); } return; }
    if (!this.tHero) {
      this.tHero = new Hero3D(st);
      if (!this.dim) {
        const g = new THREE.BufferGeometry(), xs = [-0.5, 0, 0.5], al = [0.93, 0.66, 0.2], pos = [], col = [], idx = [];
        for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { pos.push(xs[i], [-0.5, -0.22, 0.5][j], 0); col.push(0.004, 0.003, 0.008, j === 0 ? Math.max(al[i], 0.86) : al[i]); }
        for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const a = j * 3 + i; idx.push(a, a + 1, a + 4, a, a + 4, a + 3); }
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex(idx);
        this.dim = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false })); this.dim.frustumCulled = false; this.dim.renderOrder = 40;
        const bg = new THREE.PlaneGeometry(2, 2); bg.rotateX(-Math.PI / 2);
        this.tBlob = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ map: this.blobs.tex, transparent: true, depthWrite: false, color: 0x06030a, opacity: 0.55, fog: false })); this.tBlob.renderOrder = 41;
      }
      if (!this.tLedge) { // a parapet for her to stand on, running off the right of the picture
        const mb = new MB(), c = lin('#4a2228'), top = lin('#5e3836'), lip = lin('#8a5a4a');
        mb.box(-150, -700, -26, 700, 0, 30, c, { top }); for (let x = -152; x < 700; x += 22) mb.box(x + 0.8, -6, 26, x + 21.2, 1.8 + ((x * 7) % 5) * 0.3, 34, lip, { top: lip }); // a narrow wall-top with its row of coping stones
        this.tLedge = new THREE.Mesh(mb.build(), st.mats.lit.plaster); this.tLedge.receiveShadow = true; this.tLedge.frustumCulled = false;
      }
      st.scene.add(this.dim); st.actors.add(this.tBlob); st.actors.add(this.tLedge);
    }
    const d = st.d, vH = st.viewH, vW = vH * st.aspect, cx = st.cx, cy = -st.cy;
    // the sheet hangs in front of everything in the street, the grass at the near edge included
    const zd = 380, kd = (d - zd) / d; this.dim.position.set(cx, cy, zd); this.dim.scale.set(vW * kd * 1.05, vH * kd * 1.05, 1);
    // how much larger than life she should look fixes how near the lens she stands
    const m = Math.max(1.6, (0.74 * vH) / 150), z = d * (1 - 1 / m), k = (d - z) / d, tp = H.p; tp.rig = H.rig;
    this.tHero.update(tp, game.menus.t);
    const X = cx + (0.8 - 0.5) * vW * k, Y = cy - (0.955 - 0.5) * vH * k;
    this.tHero.group.position.set(X, Y, z);
    this.tBlob.position.set(X, Y + 0.8, z); this.tBlob.scale.set(52, 1, 22); this.tLedge.position.set(X, Y, z);
  }
  // a new district: nothing of the old one's cast carries over
  clear() { for (const m of this.models.values()) m.dispose(); this.models.clear(); for (const m of this.shots.values()) m.dispose(); this.shots.clear(); this.props.clear(); this.debris.clear(); }
}
