/* Original blocky pixel-art characters, drawn procedurally (no image files).
 * One sprite pixel = one world pixel; a tile is 16 world pixels.
 * Poses and faces are VISUAL INTERPRETATIONS chosen by the replay engine.
 */
(function (root) {
  'use strict';

  const LOOKS = {
    'Bernard Lowe': {
      role: 'Café manager', short: 'Bernard', tag: '#3f4a63',
      skin: '#b07a55', skinDark: '#94623f', hair: '#9a9a9e', hairDark: '#76767b',
      shirt: '#f1f1ee', jacket: '#2f3646', jacketDark: '#232836', tie: '#b3343a',
      legs: '#2a2d36', shoes: '#141416', glasses: true, hairStyle: 'short',
    },
    'Dolores Abernathy': {
      role: 'Barista', short: 'Dolores', tag: '#2f6f9e',
      skin: '#f0c9a6', skinDark: '#d9ab86', hair: '#e2c26a', hairDark: '#c4a14a',
      shirt: '#f6f2e8', jacket: '#3d7fb5', jacketDark: '#2f6592', tie: null,
      legs: '#5a4a3a', shoes: '#3a2a1e', glasses: false, hairStyle: 'long', apron: '#3d7fb5',
    },
    'Maeve Millay': {
      role: 'Barista', short: 'Maeve', tag: '#8e3550',
      skin: '#7a4a32', skinDark: '#623a26', hair: '#1f1a19', hairDark: '#141010',
      shirt: '#f3e9e1', jacket: '#9c3a55', jacketDark: '#7e2d44', tie: null,
      legs: '#2f2a33', shoes: '#1a1418', glasses: false, hairStyle: 'curls', apron: '#9c3a55',
    },
  };
  const FALLBACK = { role: 'Agent', short: '?', tag: '#555', skin: '#c99a76', skinDark: '#a97b58', hair: '#4a3626', hairDark: '#33241a', shirt: '#ddd', jacket: '#777', jacketDark: '#555', legs: '#333', shoes: '#111', hairStyle: 'short' };

  function look(name) { return LOOKS[name] || { ...FALLBACK, short: name.split(' ')[0] }; }

  /**
   * Draw a character with its feet at world (fx, fy).
   * st: { dir, pose, face, walkPhase, speaking, bob }
   */
  function draw(g, name, fx, fy, st) {
    const L = look(name);
    const px = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(Math.round(fx - 6 + x), Math.round(fy - 22 + y), w, h); };
    const dir = st.dir || 'down';

    // shadow
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(Math.round(fx - 5), Math.round(fy - 1), 10, 2);

    if (st.pose === 'sleep') { drawSleeping(g, L, fx, fy, st); return; }

    const sit = st.pose === 'sit';
    const walk = st.pose === 'walk';
    const phase = walk ? Math.floor(st.walkPhase * 4) % 4 : 0;
    const lift = walk ? [0, 1, 0, 1][phase] : 0;
    const bob = (st.bob || 0) + (sit ? 3 : 0) + lift * 0; // body lowered when sitting

    // legs
    if (sit) {
      if (dir === 'left' || dir === 'right') { const s = dir === 'left' ? -1 : 1; px(4 + (s > 0 ? 2 : -2), 18, 6, 3, L.legs); px(s > 0 ? 10 : 0, 19, 2, 2, L.shoes); }
      else { px(3, 18, 3, 3, L.legs); px(6, 18, 3, 3, L.legs); px(3, 21, 3, 1, L.shoes); px(6, 21, 3, 1, L.shoes); }
    } else if (dir === 'left' || dir === 'right') {
      const a = walk ? [-1, 0, 1, 0][phase] : 0;
      px(4 + a, 15, 3, 6, L.legs); px(5 - a, 15, 3, 6, shade(L.legs, -12));
      px(4 + a, 21, 3, 1, L.shoes); px(5 - a, 21, 3, 1, L.shoes);
    } else {
      const l = walk ? [1, 0, 0, 0][phase] : 0, r = walk ? [0, 0, 1, 0][phase] : 0;
      px(3, 15, 3, 6 - l, L.legs); px(6, 15, 3, 6 - r, L.legs);
      px(3, 21 - l, 3, 1, L.shoes); px(6, 21 - r, 3, 1, L.shoes);
    }

    const by = bob; // body offset
    const body = (x, y, w, h, c) => px(x, y + by, w, h, c);

    // torso
    if (dir === 'left' || dir === 'right') {
      body(3, 8, 6, 7, L.jacket);
      if (L.apron) body(dir === 'right' ? 7 : 3, 9, 2, 6, L.apron);
      if (L.tie) body(dir === 'right' ? 8 : 3, 8, 1, 4, L.shirt);
    } else {
      body(2, 8, 8, 7, L.jacket);
      if (dir === 'down') {
        if (L.apron) { body(3, 8, 6, 7, L.shirt); body(3, 10, 6, 5, L.apron); body(4, 10, 4, 1, shade(L.apron, 25)); }
        else { body(5, 8, 2, 5, L.shirt); if (L.tie) body(5, 9, 2, 4, L.tie); }
      }
      body(2, 14, 8, 1, L.jacketDark);
    }

    // arms
    const armSwing = walk ? [1, 0, -1, 0][phase] : 0;
    const working = st.pose === 'work' || st.pose === 'brew';
    const crossed = st.face === 'frown' && !walk && !working && !sit;
    if (dir === 'down' || dir === 'up') {
      if (working && dir === 'down') {
        body(1, 9, 2, 3, L.jacket); body(9, 9, 2, 3, L.jacket); body(3, 11, 6, 2, L.skin);
        if (st.pose === 'brew') { body(5, 10, 3, 3, '#f4efe6'); body(5, 10, 3, 1, '#6b3d1e'); }
      } else if (crossed && dir === 'down') {
        body(1, 9, 2, 3, L.jacket); body(9, 9, 2, 3, L.jacket); body(2, 11, 8, 2, L.jacketDark); body(3, 11, 2, 1, L.skin); body(7, 12, 2, 1, L.skin);
      } else {
        const gesture = st.speaking && !walk ? Math.floor((st.t || 0) / 350) % 2 : 0;
        body(0, 8 + armSwing, 2, 6, L.jacket); body(0, 14 + armSwing, 2, 1, L.skin);
        body(10, 8 - armSwing - gesture * 2, 2, 6, L.jacket); body(10, 14 - armSwing - gesture * 2, 2, 1, L.skin);
      }
    } else {
      const fwd = dir === 'right' ? 1 : -1;
      if (working) { body(6 + fwd * 2, 9, 4, 2, L.jacket); body(dir === 'right' ? 10 : 0, 9, 2, 2, L.skin); }
      else { body(5 + armSwing * fwd, 8, 2, 6, L.jacketDark); body(5 + armSwing * fwd, 14, 2, 1, L.skin); }
    }

    // head (8×8 block)
    const hy = by + (st.nod || 0);
    const head = (x, y, w, h, c) => px(x, y + hy, w, h, c);
    if (dir === 'up') {
      head(2, 0, 8, 8, L.hair); head(2, 7, 8, 1, L.hairDark);
      if (L.hairStyle === 'long') head(2, 6, 8, 4, L.hair);
      if (L.hairStyle === 'curls') { head(1, 0, 10, 7, L.hair); head(1, 1, 1, 1, L.hairDark); head(10, 3, 1, 1, L.hairDark); }
    } else if (dir === 'down') {
      head(2, 0, 8, 8, L.skin);
      hairFront(head, L);
      face(head, L, st, 0);
    } else {
      const s = dir === 'right' ? 1 : -1;
      head(2, 0, 8, 8, L.skin);
      // hair on the back half
      if (s > 0) { head(2, 0, 8, 2, L.hair); head(2, 2, 3, 5, L.hair); } else { head(2, 0, 8, 2, L.hair); head(7, 2, 3, 5, L.hair); }
      if (L.hairStyle === 'long') { if (s > 0) head(2, 2, 3, 8, L.hair); else head(7, 2, 3, 8, L.hair); }
      if (L.hairStyle === 'curls') { head(1, -1, 10, 3, L.hair); if (s > 0) head(1, 2, 4, 6, L.hair); else head(7, 2, 4, 6, L.hair); }
      face(head, L, st, s);
    }
  }

  function hairFront(head, L) {
    if (L.hairStyle === 'short') { head(2, 0, 8, 2, L.hair); head(2, 2, 1, 2, L.hair); head(9, 2, 1, 2, L.hair); }
    else if (L.hairStyle === 'long') { head(2, 0, 8, 2, L.hair); head(2, 2, 1, 7, L.hair); head(9, 2, 1, 7, L.hair); head(3, 1, 2, 1, L.hairDark); }
    else { head(1, -1, 10, 3, L.hair); head(1, 2, 1, 5, L.hair); head(10, 2, 1, 5, L.hair); head(3, -1, 1, 1, L.hairDark); head(7, -1, 1, 1, L.hairDark); }
  }

  /** side: 0 = front, ±1 = profile facing right/left. */
  function face(head, L, st, side) {
    const eye = '#1c1c22', brow = shade(L.hair, -30), mouth = '#6b2e2a';
    const f = st.face || 'neutral';
    const speakingOpen = st.speaking && Math.floor((st.t || 0) / 180) % 2 === 0;
    if (side === 0) {
      if (f === 'sleep') { head(3, 4, 2, 1, eye); head(7, 4, 2, 1, eye); }
      else { head(3, 4, 2, 2, '#ffffff'); head(7, 4, 2, 2, '#ffffff'); head(4, 4, 1, 2, eye); head(7, 4, 1, 2, eye); }
      if (L.glasses) { head(2, 4, 1, 1, '#2a2a2a'); head(5, 4, 2, 1, '#2a2a2a'); head(9, 4, 1, 1, '#2a2a2a'); }
      // brows
      if (f === 'frown') { head(3, 2, 1, 1, brow); head(4, 3, 1, 1, brow); head(8, 2, 1, 1, brow); head(7, 3, 1, 1, brow); }
      else if (f === 'concerned') { head(3, 3, 1, 1, brow); head(4, 2, 1, 1, brow); head(8, 3, 1, 1, brow); head(7, 2, 1, 1, brow); }
      else { head(3, 3, 2, 1, brow); head(7, 3, 2, 1, brow); }
      // mouth
      if (speakingOpen) { head(5, 6, 2, 2, mouth); }
      else if (f === 'smile') { head(4, 6, 1, 1, mouth); head(5, 7, 2, 1, mouth); head(7, 6, 1, 1, mouth); }
      else if (f === 'frown') { head(4, 7, 1, 1, mouth); head(5, 6, 2, 1, mouth); head(7, 7, 1, 1, mouth); }
      else if (f === 'concerned') { head(5, 7, 2, 1, mouth); }
      else head(5, 6, 2, 1, mouth);
    } else {
      const ex = side > 0 ? 7 : 3; // eye column on the facing side
      if (f === 'sleep') head(ex, 4, 2, 1, eye); else { head(ex, 4, 2, 2, '#ffffff'); head(side > 0 ? ex + 1 : ex, 4, 1, 2, eye); }
      if (L.glasses) head(ex - (side > 0 ? 0 : 0), 4, 2, 1, 'rgba(40,40,40,0.6)');
      if (f === 'frown') { head(side > 0 ? ex + 1 : ex, 2, 1, 1, brow); head(side > 0 ? ex : ex + 1, 3, 1, 1, brow); }
      else if (f === 'concerned') { head(side > 0 ? ex : ex + 1, 2, 1, 1, brow); head(side > 0 ? ex + 1 : ex, 3, 1, 1, brow); }
      else head(ex, 3, 2, 1, brow);
      const mx = side > 0 ? 8 : 3;
      if (speakingOpen) head(mx, 6, 1, 2, mouth);
      else if (f === 'smile') { head(mx, 6, 1, 1, mouth); head(side > 0 ? mx - 1 : mx + 1, 7, 1, 1, mouth); }
      else if (f === 'frown') { head(mx, 7, 1, 1, mouth); head(side > 0 ? mx - 1 : mx + 1, 6, 1, 1, mouth); }
      else head(mx, 6, 1, 1, mouth);
      head(side > 0 ? 9 : 2, 4, 1, 2, L.skinDark); // nose edge
    }
  }

  function drawSleeping(g, L, fx, fy, st) {
    const px = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(Math.round(fx - 8 + x), Math.round(fy - 14 + y), w, h); };
    px(4, 0, 8, 7, L.skin); px(4, 0, 8, 2, L.hair);
    if (L.hairStyle === 'curls') px(3, -1, 10, 3, L.hair);
    px(5, 4, 2, 1, '#1c1c22'); px(9, 4, 2, 1, '#1c1c22');
    px(1, 7, 14, 8, L.jacket); px(1, 7, 14, 2, shade(L.jacket, 30));
    if (!st.reducedMotion) {
      const t = ((st.t || 0) / 1400) % 1;
      g.fillStyle = `rgba(255,255,255,${1 - t})`; g.font = 'bold 6px monospace';
      g.fillText('z', Math.round(fx + 4 + t * 4), Math.round(fy - 16 - t * 8));
    }
  }

  function shade(hexc, amt) {
    const n = parseInt(hexc.slice(1), 16);
    const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, v + amt)));
    return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
  }

  /** Small portrait for the UI (canvas element). */
  function portrait(canvas, name, faceName) {
    const g = canvas.getContext('2d'); g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.save(); g.scale(canvas.width / 16, canvas.height / 24);
    draw(g, name, 8, 23, { dir: 'down', pose: 'stand', face: faceName || 'neutral' });
    g.restore();
  }

  root.CafeCharacters = { draw, look, portrait, LOOKS };
}(typeof self !== 'undefined' ? self : this));
