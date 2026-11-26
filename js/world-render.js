/* World renderer: draws the REAL tile map from the assignment ("the_spiral",
 * 140×100 tiles) with original, procedurally generated block textures.
 *
 * Recorded: wall/collision cells, room (arena) and building (sector) cells,
 * and the cells of every game object (beds, café counter, seating, ...).
 * Inferred (visual interpretation): the textures, the furniture artwork, the
 * café sign/awning/menu board, wall pictures and door artwork.
 */
(function (root) {
  'use strict';
  const T = 16; // world pixels per tile

  function hash(x, y, s) {
    let h = (x * 374761393 + y * 668265263 + s * 2246822519) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function hex(c) { return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]; }
  const P = (list) => list.map(hex);

  const PAL = {
    grass: P(['#5c9e3c', '#55953a', '#66aa45', '#4d8a32', '#6bb04a']),
    grassLight: P(['#7cbf55', '#74b84f', '#86c75e', '#6dae48']),
    leaves: P(['#2f6b2a', '#286024', '#377a31', '#22541f', '#3e8536']),
    cafePlank: P(['#b9824c', '#ad7743', '#c28c55', '#a36d3c']),
    darkPlank: P(['#7a4f2b', '#6e4626', '#855731', '#633f22']),
    lightPlank: P(['#d3b07a', '#c9a56f', '#dcbb86', '#c09b66']),
    tile: P(['#e8e6df', '#dedbd2']),
    warmTile: P(['#d9c3a0', '#cbb390']),
    stone: P(['#9a9a96', '#8c8c88', '#a7a7a2', '#828280']),
    path: P(['#b39a72', '#a88f68', '#bfa67d', '#9e865f']),
    carpetBlue: P(['#5b6fa8', '#53669c', '#6377b0']),
    carpetRed: P(['#9c4a46', '#8f423f', '#a8524d']),
    carpetGreen: P(['#5f8a62', '#577f5a', '#67926a']),
    brick: P(['#a3493a', '#963f32', '#ad5444']),
    mortar: P(['#cfc3b0']),
    wallStone: P(['#8d8a84', '#827f79', '#98958f']),
    plaster: P(['#e6dcc8', '#ddd2bd']),
    mat: P(['#3d3d42', '#36363b']),
  };

  function floorPalette(arenaName, sectorName) {
    const a = (arenaName || '').toLowerCase(), s = (sectorName || '').toLowerCase();
    if (a.includes('hobbs cafe')) return 'cafePlank';
    if (a.includes('pub')) return 'darkPlank';
    if (a.includes('bathroom')) return 'tile';
    if (a.includes('kitchen')) return 'warmTile';
    if (a.includes('garden') || a.includes('park')) return 'grassLight';
    if (a.includes('common room')) return 'carpetGreen';
    if (a.includes("'s room") || a.includes('bedroom') || a.includes('main room')) return hash(a.length, 3, 9) > 0.5 ? 'carpetBlue' : 'lightPlank';
    if (a.includes('store') || a.includes('supply')) return 'stone';
    if (a.includes('classroom') || a.includes('library') || a.includes('hallway')) return 'lightPlank';
    if (s) return 'path';
    return null;
  }

  function texel(kind, x, y, tx, ty) {
    const pal = PAL[kind]; const r = hash(tx * 16 + x, ty * 16 + y, kind.length);
    switch (kind) {
      case 'cafePlank': case 'darkPlank': case 'lightPlank': {
        const row = Math.floor(y / 4); const offset = (row % 2) * 8 + ((tx * 7 + row * 3) % 16);
        if (y % 4 === 3) return pal[3].map((c) => c - 18);
        if ((x + offset) % 16 === 0) return pal[3].map((c) => c - 10);
        return pal[Math.floor(hash(tx, ty * 4 + row, 7) * 3) % 3].map((c, i) => c + (r < 0.15 ? -8 : 0));
      }
      case 'tile': case 'warmTile': {
        if (x % 8 === 0 || y % 8 === 0) return [180, 176, 168];
        return pal[((x >> 3) + (y >> 3)) % 2].map((c) => c - (r < 0.1 ? 6 : 0));
      }
      case 'stone': case 'path': case 'wallStone': {
        const bx = (x + (Math.floor(y / 5) % 2) * 4) % 8;
        if (y % 5 === 4 || bx === 0) return pal[pal.length - 1].map((c) => c - 22);
        return pal[Math.floor(r * pal.length)];
      }
      case 'brick': {
        const row = Math.floor(y / 4); const bx = (x + (row % 2) * 4) % 8;
        if (y % 4 === 3 || bx === 0) return PAL.mortar[0];
        return pal[Math.floor(r * pal.length)];
      }
      case 'grass': case 'grassLight': {
        if (r > 0.985) return [235, 214, 92];
        if (r > 0.975) return [230, 120, 140];
        return pal[Math.floor(r * pal.length)];
      }
      default:
        return pal[Math.floor(r * pal.length)];
    }
  }

  class World {
    constructor(map) {
      if (!map || !map.layers || !map.layers.collision) throw new Error('Map data missing: data/map.js was not loaded or is malformed.');
      this.map = map; this.w = map.width; this.h = map.height;
      const L = map.layers;
      this.col = L.collision.cells; this.sec = L.sector.cells; this.are = L.arena.cells; this.obj = L.game_object.cells;
      this.secNames = L.sector.names; this.areNames = L.arena.names;
      this.objNames = L.game_object.names.map((n) => (n ? n.split(':').pop() : null));
      this.sectorBoxes = this._boxes(this.sec, this.secNames);
      this.cafe = this.sectorBoxes.find((b) => /Hobbs Cafe/.test(b.name));
      this.doors = this._findDoors();
      this.canvas = null;
    }
    idx(x, y) { return y * this.w + x; }
    inBounds(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
    solid(x, y) { return !this.inBounds(x, y) || this.col[this.idx(x, y)] !== 0; }
    sectorName(x, y) { return this.inBounds(x, y) ? this.secNames[this.sec[this.idx(x, y)]] : null; }
    arenaName(x, y) { return this.inBounds(x, y) ? this.areNames[this.are[this.idx(x, y)]] : null; }
    objectName(x, y) { return this.inBounds(x, y) ? this.objNames[this.obj[this.idx(x, y)]] : null; }
    placeName(x, y) {
      const a = this.arenaName(x, y), s = this.sectorName(x, y), o = this.objectName(x, y);
      return [a || s || 'outdoors', o].filter(Boolean).join(' · ');
    }

    _boxes(cells, names) {
      const boxes = {};
      for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
        const v = cells[this.idx(x, y)]; if (!v) continue;
        const b = boxes[v] || (boxes[v] = { id: v, name: names[v], x0: x, y0: y, x1: x, y1: y });
        b.x0 = Math.min(b.x0, x); b.y0 = Math.min(b.y0, y); b.x1 = Math.max(b.x1, x); b.y1 = Math.max(b.y1, y);
      }
      return Object.values(boxes);
    }

    areaKey(x, y) { return this.inBounds(x, y) ? (this.are[this.idx(x, y)] || -this.sec[this.idx(x, y)] || 0) : 'oob'; }

    _findDoors() {
      // A walkable cell in a wall line whose two sides belong to different rooms/outdoors.
      const doors = [];
      for (let y = 1; y < this.h - 1; y++) for (let x = 1; x < this.w - 1; x++) {
        if (this.solid(x, y)) continue;
        const ns = !this.solid(x, y - 1) && !this.solid(x, y + 1) && (this.solid(x - 1, y) || this.solid(x + 1, y)) &&
          this.areaKey(x, y - 1) !== this.areaKey(x, y + 1) && this.solid(x - 1, y) + this.solid(x + 1, y) >= 1 &&
          (this.solid(x - 1, y - 1) || this.solid(x + 1, y - 1) || this.solid(x - 1, y + 1) || this.solid(x + 1, y + 1));
        const ew = !this.solid(x - 1, y) && !this.solid(x + 1, y) && (this.solid(x, y - 1) || this.solid(x, y + 1)) &&
          this.areaKey(x - 1, y) !== this.areaKey(x + 1, y) &&
          (this.solid(x - 1, y - 1) || this.solid(x + 1, y - 1) || this.solid(x - 1, y + 1) || this.solid(x + 1, y + 1));
        const inBuilding = this.sectorName(x, y - 1) || this.sectorName(x, y + 1) || this.sectorName(x - 1, y) || this.sectorName(x + 1, y);
        if ((ns || ew) && inBuilding) doors.push({ x, y, horizontalWall: ns, open: 0 });
      }
      return doors;
    }

    /* -------- static pre-render -------- */
    render() {
      const W = this.w * T, H = this.h * T;
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const g = c.getContext('2d');
      const img = g.createImageData(W, H); const d = img.data;
      for (let ty = 0; ty < this.h; ty++) for (let tx = 0; tx < this.w; tx++) {
        const kind = this._tileKind(tx, ty);
        for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
          let rgb = texel(kind.tex, x, y, tx, ty);
          if (kind.shade) rgb = rgb.map((v) => v * kind.shade);
          if (kind.wall && kind.front && y >= 10) rgb = rgb.map((v) => v * 0.78);
          if (kind.wall && !kind.front && y < 2) rgb = rgb.map((v) => Math.min(255, v * 1.15));
          const o = ((ty * T + y) * W + tx * T + x) * 4;
          d[o] = rgb[0]; d[o + 1] = rgb[1]; d[o + 2] = rgb[2]; d[o + 3] = 255;
        }
      }
      g.putImageData(img, 0, 0);
      this._drawShadows(g);
      this._drawObjects(g);
      this._drawDecor(g);
      this.canvas = c;
      return c;
    }

    _tileKind(x, y) {
      const sec = this.sectorName(x, y);
      if (this.solid(x, y)) {
        if (!sec && !this._nearSector(x, y)) return { tex: 'leaves' };
        const front = !this.solid(x, y + 1);
        const exterior = !this.sectorName(x, y + 1) || !this.sectorName(x, y - 1) || !this.sectorName(x - 1, y) || !this.sectorName(x + 1, y);
        const cafe = this._inCafeBox(x, y);
        if (this._isInteriorFurniture(x, y)) return { tex: cafe ? 'darkPlank' : 'wallStone', furniture: true };
        return { tex: cafe ? 'brick' : (exterior ? 'wallStone' : 'plaster'), wall: true, front, shade: front ? 1 : 0.82 };
      }
      const pal = floorPalette(this.arenaName(x, y), sec);
      return { tex: pal || 'grass' };
    }
    _nearSector(x, y) {
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (this.sectorName(x + dx, y + dy)) return true;
      return false;
    }
    _inCafeBox(x, y) { const b = this.cafe; return b && x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1; }
    _isInteriorFurniture(x, y) {
      // Solid cell surrounded on both sides (N/S or E/W) by floor of the same building:
      // in the café these are the service counter and tables.
      const s = this.sectorName(x, y); if (!s) return false;
      const b = this.cafe;
      if (b && s === b.name && x > b.x0 + 1 && x < b.x1 - 1 && y > b.y0 + 2 && y < b.y1) return true;
      const floor = (a, b) => !this.solid(a, b) && this.sectorName(a, b) === s;
      return (floor(x, y - 1) && floor(x, y + 1)) || (floor(x - 1, y) && floor(x + 1, y)) ||
        (floor(x, y + 1) && this.arenaName(x, y + 1) && this.arenaName(x, y + 1) === this.arenaName(x, y - 1));
    }

    _drawShadows(g) {
      g.fillStyle = 'rgba(0,0,0,0.18)';
      for (let y = 1; y < this.h; y++) for (let x = 0; x < this.w; x++) {
        if (!this.solid(x, y) && this.solid(x, y - 1) && this.sectorName(x, y)) g.fillRect(x * T, y * T, T, 3);
      }
    }

    _groups() {
      const seen = new Uint8Array(this.w * this.h), groups = [];
      for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
        const v = this.obj[this.idx(x, y)]; if (!v || seen[this.idx(x, y)]) continue;
        const q = [[x, y]], cells = []; seen[this.idx(x, y)] = 1;
        while (q.length) {
          const [cx, cy] = q.pop(); cells.push([cx, cy]);
          for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
            if (this.inBounds(nx, ny) && !seen[this.idx(nx, ny)] && this.obj[this.idx(nx, ny)] === v) { seen[this.idx(nx, ny)] = 1; q.push([nx, ny]); }
          }
        }
        const xs = cells.map((c) => c[0]), ys = cells.map((c) => c[1]);
        groups.push({ name: this.objNames[v], cells, x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) });
      }
      return groups;
    }

    _drawObjects(g) {
      this.groups = this._groups();
      const rect = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
      for (const grp of this.groups) {
        const cafe = this._inCafeBox(grp.x0, grp.y0);
        for (const [cx, cy] of grp.cells) {
          const X = cx * T, Y = cy * T, n = grp.name || '';
          const top = cy === grp.y0, left = cx === grp.x0;
          if (/^bed$/.test(n)) {
            rect(X + 1, Y + (top ? 2 : 0), 14, top ? 14 : 15, '#f2efe6');
            if (top) { rect(X + 3, Y + 3, 10, 5, '#ffffff'); rect(X + 3, Y + 8, 10, 1, '#cfcac0'); }
            else rect(X + 1, Y, 14, 13, '#4f6fb5'), rect(X + 1, Y + 13, 14, 2, '#3a5490');
            rect(X, Y + (top ? 1 : 0), 1, top ? 15 : 16, '#6b4528'); rect(X + 15, Y + (top ? 1 : 0), 1, top ? 15 : 16, '#6b4528');
          } else if (/desk|table|computer/.test(n)) {
            rect(X + 1, Y + 2, 14, 11, '#8a5a32'); rect(X + 1, Y + 2, 14, 2, '#a36d3f'); rect(X + 1, Y + 13, 14, 2, '#5d3c20');
            if (/computer/.test(n) && left && top) { rect(X + 4, Y + 3, 8, 6, '#25272c'); rect(X + 5, Y + 4, 6, 4, '#5fb6d9'); }
            if (/common room table|library table/.test(n) && top && left) rect(X + 5, Y + 5, 4, 3, '#e7d9b5');
          } else if (/closet|bookshelf|shelf|product shelf/.test(n)) {
            rect(X + 1, Y + 1, 14, 14, '#5e3b20'); rect(X + 1, Y + 1, 14, 2, '#7a4f2b');
            const colors = /grocery|pharmacy|product/.test(n) ? ['#d65a4a', '#e8c24a', '#5aa65a', '#4a7ad6', '#f0f0f0'] : ['#8f3a3a', '#3a5f8f', '#3f7a45', '#c49a3a'];
            if (/closet/.test(n)) { rect(X + 7, Y + 3, 1, 11, '#3f2814'); rect(X + 5, Y + 8, 1, 2, '#d8c27a'); rect(X + 10, Y + 8, 1, 2, '#d8c27a'); }
            else for (let r = 0; r < 3; r++) for (let k = 0; k < 6; k++) rect(X + 2 + k * 2, Y + 4 + r * 4, 2, 3, colors[Math.floor(hash(cx * 6 + k, cy * 3 + r, 2) * colors.length)]);
          } else if (/sink/.test(n)) {
            rect(X + 2, Y + 3, 12, 10, '#d9dde0'); rect(X + 4, Y + 5, 8, 6, '#9fb6c2'); rect(X + 7, Y + 2, 2, 3, '#8a8f94');
          } else if (/shower/.test(n)) {
            rect(X + 1, Y + 1, 14, 14, '#a8d4e6'); for (let k = 0; k < 4; k++) rect(X + 3 + k * 3, Y + 3, 1, 10, '#d8eef6');
          } else if (/toilet/.test(n)) {
            rect(X + 4, Y + 2, 8, 4, '#f4f4f4'); rect(X + 3, Y + 6, 10, 8, '#ffffff'); rect(X + 5, Y + 8, 6, 4, '#cfe3ea');
          } else if (/refrigerator/.test(n)) {
            rect(X + 2, Y + 1, 12, 14, '#e9eef0'); rect(X + 2, Y + 6, 12, 1, '#b8c0c4'); rect(X + 11, Y + 3, 1, 2, '#7d868a'); rect(X + 11, Y + 9, 1, 3, '#7d868a');
          } else if (/cooking area|toaster/.test(n)) {
            if (cafe) { // espresso machine on the back counter (visual interpretation)
              rect(X + 1, Y + 6, 14, 9, '#7a5634'); rect(X + 2, Y + 1, 12, 9, '#b9c0c6'); rect(X + 2, Y + 1, 12, 2, '#dfe4e8');
              rect(X + 4, Y + 10, 3, 3, '#2b2b2b'); rect(X + 9, Y + 10, 3, 3, '#2b2b2b'); rect(X + 7, Y + 4, 2, 2, '#e24a3a');
            } else {
              rect(X + 1, Y + 2, 14, 12, '#5a5e63'); for (const [bx, by] of [[3, 4], [9, 4], [3, 9], [9, 9]]) rect(X + bx, Y + by, 4, 3, '#2a2c2f');
            }
          } else if (/cafe customer seating|bar customer seating|garden chair|classroom student seating/.test(n)) {
            rect(X + 4, Y + 4, 8, 8, '#a8442f'); rect(X + 4, Y + 4, 8, 2, '#c45a42'); rect(X + 5, Y + 12, 1, 3, '#3a2a1a'); rect(X + 10, Y + 12, 1, 3, '#3a2a1a');
          } else if (/behind the cafe counter|behind the bar counter|behind the .* counter/.test(n)) {
            rect(X, Y, T, T, 'rgba(40,40,46,0.45)'); for (let k = 0; k < 4; k++) rect(X + 1 + k * 4, Y + 1, 2, 14, 'rgba(0,0,0,0.18)');
          } else if (/sofa/.test(n)) {
            rect(X + 1, Y + 3, 14, 11, '#6d4f8a'); rect(X + 1, Y + 3, 14, 3, '#5a3f74');
          } else if (/piano/.test(n)) {
            rect(X, Y + 2, T, 12, '#1d1b1f'); if (top) for (let k = 0; k < 7; k++) rect(X + 1 + k * 2, Y + 9, 1, 4, '#f2f2f2');
          } else if (/blackboard/.test(n)) {
            rect(X + 1, Y + 2, 14, 10, '#2e4d3a'); rect(X + 3, Y + 5, 6, 1, '#d7e3d9');
          } else if (/game console/.test(n)) {
            rect(X + 2, Y + 3, 12, 8, '#202124'); rect(X + 3, Y + 4, 10, 6, '#3a78c2');
          } else if (/garden/.test(n)) {
            const f = ['#e25b72', '#f0c14b', '#9b6be0', '#ffffff'][Math.floor(hash(cx, cy, 5) * 4)];
            rect(X + 3, Y + 6, 10, 8, '#3f7a35'); rect(X + 5, Y + 5, 2, 2, f); rect(X + 10, Y + 8, 2, 2, f);
          } else if (/counter/.test(n)) {
            rect(X, Y + 3, T, 12, '#8a5a32'); rect(X, Y + 3, T, 2, '#b07a48');
          } else {
            rect(X + 3, Y + 3, 10, 10, '#9a7b55'); rect(X + 3, Y + 3, 10, 2, '#b8976c');
          }
        }
      }
      this._drawFurnitureSolids(g);
    }

    _drawFurnitureSolids(g) {
      // Solid interior cells: café service counter (next to the "behind the cafe counter"
      // area or kitchen) or tables. Artwork is a visual interpretation.
      const rect = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
      for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
        if (!this.solid(x, y) || !this._isInteriorFurniture(x, y)) continue;
        const X = x * T, Y = y * T;
        const cafe = this._inCafeBox(x, y);
        const counter = /counter|cooking|sink|refrigerator/.test(this.objectName(x, y - 1) || '') ||
          (this.solid(x - 1, y) && this.solid(x + 1, y) && this._isInteriorFurniture(x - 1, y) && this._isInteriorFurniture(x + 1, y) && cafe && y < this.cafe.y0 + 5);
        if (counter && cafe) {
          rect(X, Y, T, T, '#6e4626'); rect(X, Y, T, 5, '#d9c7a6'); rect(X, Y + 5, T, 1, '#4a2f19');
          for (let k = 0; k < 2; k++) rect(X + 2 + k * 8, Y + 8, 4, 6, '#5c3a1f');
          const h = hash(x, y, 11);
          if (h < 0.35) { rect(X + 3, Y + 1, 4, 3, '#f4efe6'); rect(X + 4, Y, 2, 1, '#6b3d1e'); } // cups
          else if (h < 0.6) { rect(X + 2, Y, 12, 4, 'rgba(210,235,245,0.85)'); rect(X + 4, Y + 1, 3, 2, '#d9a14a'); rect(X + 9, Y + 1, 3, 2, '#c7773a'); } // pastry case
          else if (h < 0.75) { rect(X + 5, Y, 6, 4, '#3b3f44'); rect(X + 6, Y + 1, 4, 1, '#7ce37c'); } // till
        } else {
          rect(X + 1, Y + 1, 14, 13, '#7a4f2b'); rect(X + 1, Y + 1, 14, 3, '#9a6a3e'); rect(X + 1, Y + 14, 14, 2, 'rgba(0,0,0,0.25)');
          if (cafe && hash(x, y, 4) > 0.45) { rect(X + 5, Y + 5, 4, 3, '#f4efe6'); rect(X + 6, Y + 6, 2, 1, '#6b3d1e'); }
          if (cafe && hash(x, y, 8) > 0.7) { rect(X + 10, Y + 4, 3, 4, '#3f8a3c'); rect(X + 10, Y + 8, 3, 2, '#9a5b33'); }
        }
      }
    }

    _drawDecor(g) {
      const rect = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
      // Windows on exterior walls that face outdoors.
      for (let y = 1; y < this.h - 1; y++) for (let x = 1; x < this.w - 1; x++) {
        if (!this.solid(x, y) || this._isInteriorFurniture(x, y)) continue;
        const sec = this.sectorName(x, y) || this.sectorName(x, y - 1) || this.sectorName(x, y + 1);
        if (!sec) continue;
        const outsideBelow = !this.solid(x, y + 1) && !this.sectorName(x, y + 1);
        if (outsideBelow && (x % 3 === 1) && this.solid(x - 1, y) && this.solid(x + 1, y)) {
          const X = x * T, Y = y * T;
          rect(X + 2, Y + 3, 12, 9, '#4a3220'); rect(X + 3, Y + 4, 10, 7, '#9fd3e8'); rect(X + 8, Y + 4, 1, 7, '#4a3220'); rect(X + 3, Y + 7, 10, 1, '#4a3220');
          rect(X + 4, Y + 5, 2, 1, '#e6f6fc');
        }
      }
      const b = this.cafe; if (!b) return;
      // Café: menu board and pictures on the north wall faces, awning over the front door.
      for (let x = b.x0; x <= b.x1; x++) for (let y = b.y0; y <= b.y1; y++) {
        if (this.solid(x, y) && !this._isInteriorFurniture(x, y) && !this.solid(x, y + 1) && this.sectorName(x, y + 1) && this.arenaName(x, y + 1)) {
          const X = x * T, Y = y * T, h = hash(x, y, 21);
          if (h < 0.3) { rect(X + 3, Y + 3, 10, 8, '#2c2a26'); rect(X + 4, Y + 4, 8, 1, '#f0e6c8'); rect(X + 4, Y + 6, 6, 1, '#f0e6c8'); rect(X + 4, Y + 8, 7, 1, '#f0e6c8'); }
          else if (h < 0.55) { rect(X + 4, Y + 3, 8, 7, '#d8b46a'); rect(X + 5, Y + 4, 6, 5, '#6f9bc7'); rect(X + 5, Y + 7, 6, 2, '#5c8f4a'); }
          else if (h < 0.7) { rect(X + 6, Y + 1, 4, 3, '#3a2a1a'); rect(X + 5, Y + 4, 6, 3, '#f7d774'); }
        }
      }
      const front = this.doors.filter((d) => this._inCafeBox(d.x, d.y - 1) && !this.sectorName(d.x, d.y + 1));
      for (const d of front) {
        for (let k = -2; k <= 2; k++) {
          const X = (d.x + k) * T, Y = d.y * T - 4;
          for (let s = 0; s < 4; s++) rect(X + s * 4, Y, 4, 6, s % 2 ? '#f4ead2' : '#b8433a');
        }
      }
      this.cafeFrontDoors = front;
    }

    /* -------- dynamic layer (drawn every frame in world space) -------- */
    drawDynamic(g, agentsXY, simTime, opts) {
      const rect = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
      for (const d of this.doors) {
        const near = agentsXY.some((a) => Math.abs(a.x - d.x) <= 1.2 && Math.abs(a.y - d.y) <= 1.2);
        d.open += ((near ? 1 : 0) - d.open) * (opts.reducedMotion ? 1 : 0.25);
        const X = d.x * T, Y = d.y * T, o = d.open;
        if (d.horizontalWall) {
          rect(X, Y + 6, T, 4, 'rgba(0,0,0,0.15)');
          const w = Math.round(14 * (1 - o)) + 1;
          rect(X + 1, Y + 5, w, 6, '#7b4b26'); rect(X + 1, Y + 5, w, 1, '#a06a3a');
          if (w > 4) rect(X + w - 2, Y + 7, 1, 2, '#e6c35a');
        } else {
          const h = Math.round(14 * (1 - o)) + 1;
          rect(X + 5, Y + 1, 6, h, '#7b4b26');
        }
      }
      // Café sign: visual staging — OPEN from 08:00 (work start in the saved plans).
      if (this.cafeFrontDoors && this.cafeFrontDoors.length) {
        const d = this.cafeFrontDoors[this.cafeFrontDoors.length - 1];
        const X = (d.x + 1) * T + 2, Y = d.y * T + 2;
        const open = simTime >= 8 * 3600;
        rect(X, Y, 12, 7, '#2a1f17'); rect(X + 1, Y + 1, 10, 5, open ? '#56c25a' : '#c2564a');
        g.fillStyle = '#fff'; g.font = 'bold 4px monospace'; g.textBaseline = 'top';
        g.fillText(open ? 'OPEN' : 'SHUT', X + 2, Y + 2);
      }
      // Steam over the café espresso machine when someone is brewing next to it.
      if (!opts.reducedMotion && opts.brewing) {
        for (const grp of this.groups.filter((gr) => /cooking area/.test(gr.name) && this._inCafeBox(gr.x0, gr.y0))) {
          for (let k = 0; k < 3; k++) {
            const t = (opts.realTime / 900 + k / 3) % 1;
            g.fillStyle = `rgba(255,255,255,${0.55 * (1 - t)})`;
            g.fillRect(grp.x0 * T + 6 + Math.sin((t + k) * 6) * 2, grp.y0 * T - t * 12, 3, 3);
          }
        }
      }
    }

    /** Darkness 0..1 from the simulated clock (visual only). */
    static darkness(simTime) {
      const h = (simTime % 86400) / 3600;
      if (h < 5.5) return 0.55;
      if (h < 7.5) return 0.55 * (7.5 - h) / 2;
      if (h < 17) return 0;
      if (h < 19.5) return 0.55 * (h - 17) / 2.5;
      return 0.55;
    }
  }

  root.CafeWorld = { World, T, hash };
}(typeof self !== 'undefined' ? self : this));
