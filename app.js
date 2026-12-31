'use strict';
{
  const $ = id => document.getElementById(id);
  const E = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const D = Math.PI / 180;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const wide = matchMedia('(min-width:760px)');
  const RMAX = 16000;
  const fmt = n => n.toLocaleString('ja-JP');
  const man = n =>
    n >= 1e8 ? `約${(n / 1e8).toFixed(n >= 1e9 ? 1 : 2).replace(/\.?0+$/, '')}億人`
    : n >= 1e4 ? `約${fmt(Math.round(n / 1e4))}万人`
    : `約${fmt(Math.round(n / 100) * 100 || n)}人`;
  const feat = (c, i) => (c && c.f && c.f[i]) ? c.f[i] : '';

  // ---- 状態
  let data = {};
  let mode = 'today';
  let filter = { country: 'すべて', current: 'すべて', site: 'すべて', japan: 'すべて' };
  let sel = null;
  let flat = false;
  let snap = 'peek';
  let S = null;

  let lon = 128, lat = 24, R = 170;
  let W = 0, H = 0, offX = 0, offY = 0;
  let dirty = true, moving = 0, fly = null;
  let colors = {}, spin = { x: 0, y: 0 }, scroll = {};
  let rafId = 0, last = 0, lastO = 0;

  const base = $('base'), over = $('over');
  const g = base.getContext('2d'), o = over.getContext('2d');
  let cityHits = [], siteHits = [], sprite = null;

  function schedule() {
    if (!rafId && !document.hidden) rafId = requestAnimationFrame(frame);
  }
  function markDirty() {
    dirty = true;
    schedule();
  }

  // ---- 投影（地球儀: 正射図法 / 平面・暗記: メルカトル図法）
  const mercY = y => Math.log(Math.tan(Math.PI / 4 + clamp(y, -1.4844, 1.4844) / 2));
  const mercLat = v => 2 * Math.atan(Math.exp(v)) - Math.PI / 2;
  const merc = (x, y) => [x, mercY(y)];
  merc.invert = (x, y) => [x, mercLat(y)];

  const globeP = d3.geoOrthographic().clipAngle(90).precision(0.4);
  const flatP = d3.geoProjection(merc).precision(0.4);
  const proj = () => flat
    ? flatP.rotate([-lon, 0]).center([0, lat]).scale(R).translate([offX, offY])
    : globeP.rotate([-lon, -lat]).scale(R).translate([offX, offY]);

  const rmin = () => {
    const w = W - panel();
    return flat
      ? Math.max(w / (2 * Math.PI), 50)
      : Math.max(Math.min(w, H - viewBottom('peek')) * 0.42, 40);
  };
  const front = (x, y, k = 0.03) =>
    flat || Math.sin(y * D) * Math.sin(lat * D) + Math.cos(y * D) * Math.cos(lat * D) * Math.cos((x - lon) * D) > k;
  const inView = p => p && p[0] > -20 && p[0] < W + 20 && p[1] > -20 && p[1] < H + 20;

  // ---- 画面とシート
  let PW = 380; // パソコンで左に出る情報の欄の幅(style.css の --pw)
  const panel = () => wide.matches ? PW : 0;
  const navH = () => $('nav').offsetHeight;
  let fitH = 0, topH = 0;

  // iOS はキーボードが出ても画面の高さが変わらないので、隠れた分だけシートを持ち上げる
  const keyboard = () => {
    const v = window.visualViewport;
    if (!v || v.scale > 1.01) return 0;
    const k = H - v.height - v.offsetTop;
    return k > 80 ? k : 0;
  };
  function viewBottom(s) {
    if (wide.matches) return 0;
    const vh = H - keyboard();
    if (s === 'fit') return Math.min(fitH, vh * 0.78);
    const peek = 26 + 60 + 54 + navH();
    return s === 'peek' ? peek : s === 'half' ? Math.round(vh * 0.5) : Math.round(vh * 0.9);
  }
  function setSnap(s) {
    snap = s;
    document.body.classList.toggle('full', s === 'full');
    document.documentElement.style.setProperty('--h', viewBottom(s) + 'px');
    document.documentElement.style.setProperty('--kb', (wide.matches ? 0 : keyboard()) + 'px');
    markDirty();
  }
  const target = () => wide.matches
    ? [panel() + (W - panel()) / 2, (H + topH) / 2]
    : snap === 'fit'
      ? [W / 2, (H + topH - viewBottom(snap)) / 2]
      : [W / 2, (H - Math.min(viewBottom(snap), H * 0.52)) / 2 + (snap === 'peek' ? 12 : 14)];

  function resize() {
    const r = $('map').getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio || 1, 2);
    W = r.width;
    H = r.height;
    if (wide.matches) PW = $('sheet').offsetWidth;
    for (const c of [base, over]) {
      c.width = Math.round(W * dpr);
      c.height = Math.round(H * dpr);
      c.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    if (snap === 'fit' && data.ready) refit();
    else setSnap(snap);
    [offX, offY] = target();
    R = clamp(R, rmin(), RMAX);
    markDirty();
  }

  function readColors() {
    const s = document.createElement('i');
    document.body.append(s);
    for (const k of 'sky sea sea2 sheet ink sub hot onhot cold sun land border lab halo sealab seahalo river ok pick mland mout mline c1 c2 c3 c4 c5 c6 c7'.split(' ')) {
      s.style.color = `var(--${k})`;
      colors[k] = getComputedStyle(s).color;
    }
    s.remove();
    markDirty();
  }

  // ---- 地図データの前処理
  function parts(fc) {
    const out = [];
    for (const f of fc.features) {
      if (!f.geometry) continue;
      const gtype = f.geometry.type;
      const polys = gtype === 'Polygon' ? [f.geometry.coordinates]
        : gtype === 'MultiPolygon' ? f.geometry.coordinates
        : gtype === 'LineString' ? [[f.geometry.coordinates]]
        : f.geometry.coordinates.map(l => [l]);
      for (const c of polys) {
        let X = 0, Y = 0, Z = 0;
        const v = c[0].map(([a, b]) => {
          const k = Math.cos(b * D);
          const q = [k * Math.cos(a * D), k * Math.sin(a * D), Math.sin(b * D)];
          X += q[0]; Y += q[1]; Z += q[2];
          return q;
        });
        const n = Math.hypot(X, Y, Z) || 1;
        X /= n; Y /= n; Z /= n;
        const min = Math.min(...v.map(q => q[0] * X + q[1] * Y + q[2] * Z));
        const isLine = /Line/.test(gtype);
        out.push({
          f, p: f.properties, v: [X, Y, Z], r: Math.acos(clamp(min, -1, 1)), n: c[0].length,
          g: isLine ? { type: 'LineString', coordinates: c[0] } : { type: 'Polygon', coordinates: c }
        });
      }
    }
    return out;
  }

  function visible(list) {
    const k = Math.cos(lat * D);
    const q = [k * Math.cos(lon * D), k * Math.sin(lon * D), Math.sin(lat * D)];
    const half = Math.hypot(W, H) * 0.75;
    const ang = flat ? (R < 400 ? 9 : half / R * 1.6) : (half >= R ? Math.PI / 2 : Math.asin(half / R));
    return list.filter(p => Math.acos(clamp(p.v[0] * q[0] + p.v[1] * q[1] + p.v[2] * q[2], -1, 1)) < ang + p.r);
  }

  const grat = d3.geoGraticule().step([15, 15])();
  const lines = { type: 'MultiLineString', coordinates: [23.4, -23.4].map(y => d3.range(-180, 181, 5).map(x => [x, y])) };
  const equator = { type: 'LineString', coordinates: d3.range(-180, 181, 5).map(x => [x, 0]) };
  const zlev = () => Math.log2(R / 170);
  const REG = ['北海道', '東北', '関東', '中部', '近畿', '中国', '四国', '九州・沖縄'];
  const regCol = [1, 3, 2, 6, 4, 7, 5, 1];

  // ---- ラベル描画（重なり回避）
  let boxes = [];
  function text(ctx, s, x, y, { size = 13, weight = 700, color, halo, pad = 3, align = 'center', force = false }) {
    ctx.font = `${weight} ${size}px "Zen Maru Gothic","Hiragino Maru Gothic ProN","Yu Gothic",sans-serif`;
    const w = ctx.measureText(s).width;
    const l = align === 'center' ? x - w / 2 : x;
    const b = [l - pad, y - size / 2 - pad, l + w + pad, y + size / 2 + pad];
    if (!force && boxes.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) return false;
    boxes.push(b);
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = halo;
    ctx.strokeText(s, x, y);
    ctx.fillStyle = color;
    ctx.fillText(s, x, y);
    return true;
  }

  // ---- ベース地図描画
  function draw() {
    const P = proj(), path = d3.geoPath(P, g);
    const hi = (!moving && !fly) || R > 1400;
    const z = zlev();
    g.clearRect(0, 0, W, H);
    document.body.classList.toggle('flat', flat || R > Math.min(W, H) * 0.75);

    if (flat) {
      g.fillStyle = colors.sea;
      g.fillRect(0, 0, W, H);
    } else {
      g.fillStyle = '#0002';
      g.beginPath();
      g.arc(offX + R * 0.03, offY + R * 0.045, R, 0, Math.PI * 2);
      if (R < 1500) g.fill();
      const grad = g.createRadialGradient(offX - R * 0.35, offY - R * 0.4, R * 0.1, offX, offY, R);
      grad.addColorStop(0, colors.sea);
      grad.addColorStop(1, colors.sea2);
      g.fillStyle = grad;
      g.beginPath();
      g.arc(offX, offY, R, 0, Math.PI * 2);
      g.fill();
    }

    const strokeGeo = (geo, c, w, dash = []) => {
      g.beginPath();
      path(geo);
      g.strokeStyle = c;
      g.lineWidth = w;
      g.setLineDash(dash);
      g.stroke();
      g.setLineDash([]);
    };
    if (R < 2500) {
      strokeGeo(grat, '#ffffff38', 0.8);
      strokeGeo(equator, '#ffffffa0', 1.2);
      strokeGeo(lines, '#ffffff70', 1, [4, 4]);
    }

    P.precision(0);
    const world = visible(hi ? data.world : data.low);
    const fo = foc();
    const selId = fo && fo.t === 'country' ? fo.id : null;
    const political = mode === 'country' || mode === 'today';
    const memo = mode === 'memo';
    const jpn = mode === 'japan';
    if (memo) memoSet = new Set(memoIds());

    const group = new Map();
    for (const p of world) {
      if (memo && p.p.id === 'ATA') continue;
      if (jpn && R > 500 && p.p.id === 'JPN') continue;
      const c = memo ? memoColor(p.p)
        : p.p.id === selId ? colors.hot
        : political ? colors['c' + (p.p.c || 1)]
        : colors.land;
      let list = group.get(c);
      if (!list) group.set(c, list = []);
      list.push(p);
    }

    const bd = memo ? colors.mline : political ? '#ffffffd0' : colors.border;
    g.lineJoin = 'round';
    for (const [c, l] of group) {
      g.beginPath();
      for (const p of l) path(p.g);
      g.fillStyle = c;
      g.fill();
      g.strokeStyle = bd;
      g.lineWidth = memo ? (S ? 0.8 : 0.4) : political ? 1 : 0.7;
      g.stroke();
    }

    if (jpn && R > 500) {
      const ps = visible(data.jp);
      const sp = sel && sel.t === 'pref' ? +sel.id : 0;
      for (const p of ps) {
        g.beginPath();
        path(p.g);
        const pref = data.pref.get(p.p.id);
        const i = pref ? REG.indexOf(pref.region) : 0;
        g.fillStyle = p.p.id === sp ? colors.hot : colors['c' + (regCol[i] || 1)];
        g.fill();
        g.strokeStyle = '#fff';
        g.lineWidth = R > 3000 ? 1.4 : 0.7;
        g.stroke();
      }
    }

    if (hi || R > 600) {
      g.beginPath();
      for (const p of visible(data.lakes)) path(p.g);
      g.fillStyle = colors.sea;
      g.fill();
      if (R > 260 && !memo) {
        for (const p of visible(data.rivers)) {
          if (p.p.r > 2 + z * 1.3) continue;
          strokeGeo(p.g, colors.river, p.p.r < 3 ? 1.4 : 0.9);
        }
      }
    }
    P.precision(0.4);

    // 文字ラベル
    boxes = [];
    cityHits = [];
    const at = (x, y) => {
      if (!front(x, y, R < 600 ? 0.28 : 0.03)) return null;
      const p = P([x, y]);
      return inView(p) ? p : null;
    };
    const cs = { color: colors.lab, halo: colors.halo };
    const ss = { color: colors.sealab, halo: colors.seahalo, weight: 500 };

    if (memo) memoLabels(at, cs);
    if (fo) {
      const m = marker();
      if (m) {
        const p = at(m.x, m.y);
        if (p && m.label) {
          text(g, m.label, p[0], p[1] - (m.pin ? 46 : 0), { size: 16, weight: 900, color: colors.lab, halo: '#fff', force: true });
        }
      }
    }
    if (sel && sel.t === 'site') {
      const p = at(sel.item.x, sel.item.y);
      if (p) boxes.push([p[0] - 90, p[1] - 72, p[0] + 90, p[1] + 24]);
    }
    if (mode !== 'site' && !memo && political && z > 1.6) {
      for (const c of data.caps) {
        const p = at(c[2], c[3]);
        if (p) drawCity(c, p, cs);
      }
    }

    const cn = (memo || (jpn && R > 900)) ? [] : data.names;
    for (const c of cn) {
      if (c.id === selId || (c.r > (political ? 2.6 : 1.8) + z * 1.7 && !(z > 4.4))) continue;
      const p = at(c.x, c.y);
      if (p) text(g, c.name, p[0], p[1], { ...cs, size: c.r <= 2 ? 15 : 13, weight: c.r <= 2 ? 900 : 700, pad: political ? 2 : 6 });
    }

    if (jpn && R > 1300) {
      for (const p of data.prefs) {
        const q = at(p.x, p.y);
        if (!q || (sel && sel.t === 'pref' && +sel.id === p.id)) continue;
        text(g, R > 2600 ? p.name : p.name.replace(/[都府県]$/, ''), q[0], q[1] - (R > 4200 ? 13 : 0), { ...cs, size: R > 4200 ? 15 : 13 });
        if (R > 4200) drawCity([p.capital, '', p.x, p.y, 'JPN', 0, 0, 2], q, cs);
      }
    }

    if (!memo) {
      for (const l of data.labels) {
        if (l[3] > (l[4] === 's' ? 0.6 : -0.8) + z * 1.15) continue;
        const p = at(l[1], l[2]);
        if (p) text(g, l[0], p[0], p[1], l[4] === 's' ? { ...ss, size: l[3] ? 13 : 16 } : { ...cs, color: '#6b4a1e', weight: 500, size: 13 });
      }
    }

    if (hi && R > 260 && !memo) {
      const seen = new Set();
      for (const p of visible(data.rivers)) {
        if (!p.p.n || seen.has(p.p.n) || p.p.r > 1.5 + z || p.n < 6) continue;
        const coord = p.g.coordinates[p.n >> 1];
        const q = at(coord[0], coord[1]);
        if (q && text(g, p.p.n, q[0], q[1], { ...ss, color: '#0a5a75', halo: '#ffffffc0' })) seen.add(p.p.n);
      }
    }

    if (mode !== 'site' && mode !== 'current' && !memo && z > 1.4) {
      let n = 0;
      for (const c of data.cities) {
        if (c[6] > z * 1.35 - (jpn ? 2 : 0.8) || (c[7] === 1 && political) || (c[7] === 2 && jpn)) continue;
        const p = at(c[2], c[3]);
        if (p && drawCity(c, p, cs) && ++n > 90) break;
      }
    }
  }

  const cid = c => c._idx;
  function drawCity(c, p, cs) {
    if (sel && sel.item === c) return false;
    const cap = c[7];
    if (boxes.some(q => p[0] + 4 > q[0] && p[0] - 4 < q[2] && p[1] + 4 > q[1] && p[1] - 4 < q[3])) return false;
    const ok = text(g, c[0], p[0] + 8, p[1], { ...cs, size: 13, weight: cap ? 900 : 500, align: 'left' });
    if (!ok) return false;
    g.beginPath();
    g.arc(p[0], p[1], cap ? 4.5 : 3.2, 0, Math.PI * 2);
    g.fillStyle = cap ? colors.hot : colors.lab;
    g.fill();
    g.strokeStyle = '#fff';
    g.lineWidth = 1.5;
    g.stroke();
    if (cap !== 2) cityHits.push({ name: c[0], x: p[0] + 14, y: p[1], r: 22, go: () => open('city', cid(c)) });
    return true;
  }

  const foc = () => {
    if (sel) return sel;
    if (mode !== 'today' || !data.order) return null;
    const i = data.byId[dayId(st.n)];
    return i ? { t: 'country', id: i.id, item: i } : null;
  };

  function marker() {
    const f = foc();
    if (!f) return null;
    const t = f.t, i = f.item;
    if (t === 'site') return null;
    if (t === 'city') return { x: i[2], y: i[3], label: i[0], pin: 1 };
    if (t === 'country') return { x: i.x, y: i.y, label: i.name, pin: data.tiny.has(i.id) };
    if (t === 'pref') return { x: i.x, y: i.y, label: i.name };
    if (t === 'sea') return { x: i[1], y: i[2], label: i[0] };
    return null;
  }

  // ---- オーバーレイ描画（海流・名所・暗記・ピン）
  const over2 = [];
  function drawOver(t) {
    o.clearRect(0, 0, W, H);
    const P = proj();
    siteHits = [];

    if (mode === 'current') {
      boxes = [];
      const z = zlev(), F = filter.current, todo = [];
      for (const c of data.currents) {
        const on = sel && sel.t === 'current' ? sel.id === c.id : F === 'すべて' || (F === '暖流') === (c.kind === 'w');
        const col = c.kind === 'w' ? colors.hot : colors.cold;
        let seg = [], segs = [];
        for (const q of c.line) {
          const p = front(q[0], q[1]) ? P(q) : null;
          const prev = seg[seg.length - 1];
          if (!p || (prev && Math.hypot(p[0] - prev[0], p[1] - prev[1]) > W * 0.6)) {
            if (seg.length > 1) segs.push(seg);
            seg = p ? [p] : [];
          } else {
            seg.push(p);
          }
        }
        if (seg.length > 1) segs.push(seg);
        c.scr = segs;
        if (!on && !(sel && sel.t === 'current')) continue;

        const w = clamp(5 + z * 1.6, 5, 14) * (on ? 1 : 0.7);
        o.globalAlpha = on ? 1 : 0.28;
        for (const s of segs) {
          o.beginPath();
          s.forEach((p, idx) => (idx ? o.lineTo(p[0], p[1]) : o.moveTo(p[0], p[1])));
          o.lineCap = o.lineJoin = 'round';
          o.strokeStyle = '#ffffffd0';
          o.lineWidth = w + 3;
          o.stroke();
          o.strokeStyle = col;
          o.lineWidth = w;
          o.stroke();

          const e = s[s.length - 1];
          let k = s.length - 2;
          while (k > 0 && Math.hypot(e[0] - s[k][0], e[1] - s[k][1]) < w) k--;
          const a = Math.atan2(e[1] - s[k][1], e[0] - s[k][0]);
          o.save();
          o.translate(e[0], e[1]);
          o.rotate(a);
          o.beginPath();
          o.moveTo(w * 2, 0);
          o.lineTo(-w * 0.2, w * 1.25);
          o.lineTo(-w * 0.2, -w * 1.25);
          o.closePath();
          o.strokeStyle = '#ffffffd0';
          o.lineWidth = 3;
          o.stroke();
          o.fillStyle = col;
          o.fill();
          o.restore();

          if (on) {
            const gap = 30;
            const sp = calm ? 0 : (t / 1000 * 26) % gap;
            let d = 0, nextD = sp;
            o.strokeStyle = '#fff';
            o.lineWidth = 1.8;
            for (let i = 1; i < s.length; i++) {
              const A = s[i - 1], B = s[i];
              const L = Math.hypot(B[0] - A[0], B[1] - A[1]);
              while (nextD <= d + L && L > 0) {
                const f = (nextD - d) / L;
                const x = A[0] + (B[0] - A[0]) * f;
                const y = A[1] + (B[1] - A[1]) * f;
                const r = Math.atan2(B[1] - A[1], B[0] - A[0]);
                const h = w * 0.36;
                o.save();
                o.translate(x, y);
                o.rotate(r);
                o.beginPath();
                o.moveTo(-h, -h);
                o.lineTo(h * 0.6, 0);
                o.lineTo(-h, h);
                o.stroke();
                o.restore();
                nextD += gap;
              }
              d += L;
            }
          }
        }
        o.globalAlpha = 1;
        if (on && segs.length) todo.push([c, segs.reduce((a, b) => (b.length > a.length ? b : a)), col]);
      }

      for (const [c, s, col] of todo) {
        const len = Math.hypot(s[0][0] - s[s.length - 1][0], s[0][1] - s[s.length - 1][1]);
        const name = c.name.replace(/\(.*\)/, '');
        if (len > 44 || sel) {
          for (const f of [0.5, 0.38, 0.62, 0.26, 0.74]) {
            const m = s[(s.length * f) | 0];
            if (m[0] < 30 || m[0] > W - 30 || m[1] < 20 || m[1] > H - viewBottom(snap) - 10) continue;
            if (text(o, name, m[0], m[1], { size: sel && sel.t === 'current' && sel.id === c.id ? 17 : 13, weight: 900, color: col, halo: '#fff' })) break;
          }
        }
      }
    }

    if (mode === 'site') {
      const list = sites();
      const pick = sel && sel.t === 'site' ? sel.id : null;
      const used = [];
      const sorted = [...list].sort((a, b) => (b.id === pick) - (a.id === pick));
      for (const i of sorted) {
        if (!front(i.x, i.y)) continue;
        const p = P([i.x, i.y]);
        if (!inView(p)) continue;
        const on = i.id === pick;
        const r = on ? 30 : R < 330 ? 17 : 22;
        const clash = used.some(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < q[2] + r);
        if (clash) over2.push([p, i]);
        else used.push([p[0], p[1], r, i, on]);
      }
      for (const [p, i] of over2) {
        o.beginPath();
        o.arc(p[0], p[1], 5, 0, Math.PI * 2);
        o.fillStyle = colors.hot;
        o.fill();
        o.strokeStyle = '#fff';
        o.lineWidth = 2;
        o.stroke();
        siteHits.push({ name: i.name, x: p[0], y: p[1], r: 14, go: () => open('site', i.id) });
      }
      over2.length = 0;

      for (const u of used.reverse()) {
        const [px, py, r, i, on] = u;
        const y = py - r - 7;
        o.beginPath();
        o.moveTo(px - 6, y + r - 3);
        o.lineTo(px, py);
        o.lineTo(px + 6, y + r - 3);
        o.fillStyle = on ? colors.hot : '#fff';
        o.fill();
        o.beginPath();
        o.arc(px, y, r, 0, Math.PI * 2);
        o.fill();
        o.save();
        o.beginPath();
        o.arc(px, y, r - (on ? 4 : 2.5), 0, Math.PI * 2);
        o.clip();
        if (sprite && i.img) {
          o.drawImage(sprite, (i.n % 12) * 96, ((i.n / 12) | 0) * 96, 96, 96, px - r, y - r, 2 * r, 2 * r);
        } else {
          o.fillStyle = colors.hot;
          o.fill();
          o.fillStyle = '#fff';
          o.font = `900 ${r}px "Zen Maru Gothic",sans-serif`;
          o.textAlign = 'center';
          o.textBaseline = 'middle';
          o.fillText(i.name[0], px, y);
        }
        o.restore();
        siteHits.push({ name: i.name, x: px, y, r: r + 6, go: () => open('site', i.id) });
        if (on || (R > 1500 && !pick)) {
          text(o, i.name, px, py + 12, { size: on ? 16 : 13, weight: 900, color: colors.lab, halo: '#fff', force: on });
        }
      }
    }

    if (mode === 'memo') memoOver(P);

    const m = marker();
    if (m && m.pin && front(m.x, m.y)) {
      const p = P([m.x, m.y]);
      if (p) {
        const y = p[1] - 22;
        o.beginPath();
        o.arc(p[0], y, 13, Math.PI * 0.8, Math.PI * 0.2);
        o.lineTo(p[0], p[1]);
        o.closePath();
        o.fillStyle = colors.hot;
        o.fill();
        o.strokeStyle = '#fff';
        o.lineWidth = 2.5;
        o.stroke();
        o.beginPath();
        o.arc(p[0], y, 4.5, 0, Math.PI * 2);
        o.fillStyle = '#fff';
        o.fill();
      }
    }
  }

  // ---- オンデマンド描画ループ
  function frame(t) {
    rafId = 0;
    if (document.hidden) return;
    const dt = last ? clamp(t - last, 0, 50) : 16;
    last = t;
    if (!data.ready) return;

    let keepGoing = false;
    const [tx, ty] = target();
    if (Math.abs(tx - offX) + Math.abs(ty - offY) > 0.5) {
      const k = calm ? 1 : 1 - Math.pow(0.001, dt / 280);
      offX += (tx - offX) * k;
      offY += (ty - offY) * k;
      dirty = true;
      keepGoing = true;
    } else if (offX !== tx || offY !== ty) {
      offX = tx;
      offY = ty;
      dirty = true;
    }

    if (fly) {
      const k = fly.ms ? clamp((t - (fly.t0 ??= t)) / fly.ms, 0, 1) : 1;
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      const [x, y] = fly.path(e);
      lon = x;
      lat = y;
      R = Math.exp(fly.r0 + (fly.r1 - fly.r0) * e - fly.dip * Math.sin(Math.PI * e));
      R = Math.max(R, rmin() * 0.8);
      dirty = true;
      if (k === 1) {
        fly = null;
        R = clamp(R, rmin(), RMAX);
      } else {
        keepGoing = true;
      }
    } else if (!ptr.size && Math.hypot(spin.x, spin.y) > 0.02) {
      pan(spin.x * dt, spin.y * dt);
      const f = Math.pow(0.995, dt);
      spin.x *= f;
      spin.y *= f;
      moving = t + 120;
      keepGoing = true;
    }

    if (moving) {
      if (t > moving && !ptr.size) {
        moving = 0;
        dirty = true;
      } else {
        keepGoing = true;
      }
    }

    const needCurrentAnim = mode === 'current' && !calm;
    const anim = needCurrentAnim && t - lastO > 32;
    if (dirty) draw();
    if (dirty || anim) {
      drawOver(t);
      lastO = t;
    }
    dirty = false;

    if (keepGoing || needCurrentAnim) schedule();
    else last = 0;
  }

  function pan(dx, dy) {
    lon -= dx / R / D / Math.max(0.35, flat ? 1 : Math.cos(lat * D));
    lat = clamp(lat + dy / R / D * (flat ? Math.max(0.3, Math.cos(lat * D)) : 1), flat ? -72 : -88, flat ? 80 : 88);
    if (lon > 180) lon -= 360;
    if (lon < -180) lon += 360;
    markDirty();
  }

  function zoomAt(k, x = offX, y = offY) {
    if (!Number.isFinite(k) || k <= 0) return;
    const P = proj();
    const a = P.invert([x, y]);
    R = clamp(R * k, rmin(), RMAX);
    markDirty();
    if (a && Number.isFinite(a[0]) && front(a[0], a[1])) {
      const b = proj()(a);
      if (b) pan(x - b[0], y - b[1]);
    }
    moving = performance.now() + 160;
    schedule();
  }

  const lon0 = x => ((x + 540) % 360) - 180;
  function flyTo(x, y, r, ms = 900) {
    spin.x = spin.y = 0;
    r = clamp(r, rmin(), RMAX);
    const from = [lon, lat];
    const d = d3.geoDistance(from, [x, y]);
    const interp = d < 1e-6 ? () => [x, y] : d3.geoInterpolate(from, [x, y]);
    const dl = ((x - lon + 540) % 360) - 180;
    fly = {
      path: flat ? e => [lon0(from[0] + dl * e), from[1] + (y - from[1]) * e] : interp,
      r0: Math.log(R),
      r1: Math.log(r),
      dip: Math.max(0, Math.min(1.6, d * Math.min(R, r) / 900)),
      ms: calm ? 0 : ms + Math.min(d, 1.5) * 400
    };
    schedule();
  }

  // ---- 指・マウス・キーボード操作
  const ptr = new Map();
  let pinch = 0, start = null, lastTap = { t: 0, x: 0, y: 0 }, oneZoom = null, tapTimer = 0;

  const gap = () => {
    const [a, b] = [...ptr.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  over.addEventListener('pointerdown', e => {
    over.setPointerCapture(e.pointerId);
    fly = null;
    spin.x = spin.y = 0;
    ptr.set(e.pointerId, { x: e.clientX, y: e.clientY, t: e.timeStamp });
    if (ptr.size === 1) {
      start = { x: e.clientX, y: e.clientY, t: e.timeStamp, m: 0 };
      const isDouble = e.timeStamp - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40;
      if (isDouble) {
        clearTimeout(tapTimer);
        oneZoom = { moved: 0 };
      } else {
        oneZoom = null;
      }
    } else {
      clearTimeout(tapTimer);
      oneZoom = null;
      if (start) start.m = 99;
      pinch = gap();
    }
  });

  over.addEventListener('pointermove', e => {
    const p = ptr.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    const dt = Math.max(1, e.timeStamp - p.t);
    p.x = e.clientX;
    p.y = e.clientY;
    p.t = e.timeStamp;
    moving = performance.now() + 160;
    schedule();

    if (ptr.size >= 2) {
      const q = [...ptr.values()];
      const n = gap();
      if (pinch > 1 && n > 1) {
        zoomAt(n / pinch, (q[0].x + q[1].x) / 2, (q[0].y + q[1].y) / 2);
      }
      pinch = n;
      pan(dx / 2, dy / 2);
      return;
    }

    if (!start) return;
    start.m = Math.max(start.m, Math.hypot(e.clientX - start.x, e.clientY - start.y));
    if (oneZoom) {
      if (start.m > 6) {
        oneZoom.moved = 1;
        zoomAt(Math.exp(dy / 130));
      }
      return;
    }
    if (start.m < 6) return;
    over.classList.add('panning');
    pan(dx, dy);
    spin.x = spin.x * 0.6 + (dx / dt) * 0.4;
    spin.y = spin.y * 0.6 + (dy / dt) * 0.4;
  });

  const onPointerUp = e => {
    const p = ptr.get(e.pointerId);
    if (!p) return;
    ptr.delete(e.pointerId);
    if (ptr.size === 0) over.classList.remove('panning');
    markDirty();

    if (ptr.size) {
      spin.x = spin.y = 0;
      if (start) start.m = 99;
      if (ptr.size >= 2) pinch = gap();
      return;
    }
    if (e.timeStamp - p.t > 60) spin.x = spin.y = 0;
    if (e.type === 'pointercancel') {
      oneZoom = null;
      return;
    }
    if (oneZoom) {
      if (!oneZoom.moved) {
        clearTimeout(tapTimer);
        const a = proj().invert([e.clientX, e.clientY]);
        if (a && Number.isFinite(a[0]) && front(a[0], a[1])) {
          flyTo(lon + lon0(a[0] - lon) * 0.5, lat + (a[1] - lat) * 0.5, R * 2, 250);
        }
      }
      oneZoom = null;
      lastTap.t = 0;
      return;
    }
    if (start && start.m < 8 && e.timeStamp - start.t < 500) {
      lastTap = { t: e.timeStamp, x: e.clientX, y: e.clientY };
      const x = e.clientX, y = e.clientY;
      clearTimeout(tapTimer);
      tapTimer = setTimeout(() => tap(x, y), e.pointerType === 'mouse' ? 0 : 240);
    }
  };
  over.addEventListener('pointerup', onPointerUp);
  over.addEventListener('pointercancel', onPointerUp);

  over.addEventListener('wheel', e => {
    e.preventDefault();
    fly = null;
    zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)), e.clientX, e.clientY);
  }, { passive: false });

  function mapKey(key) {
    const k = { ArrowLeft: [50, 0], ArrowRight: [-50, 0], ArrowUp: [0, 50], ArrowDown: [0, -50] }[key];
    fly = null;
    if (k) pan(...k);
    else if (key === '+' || key === ';' || key === '=') zoomAt(1.4);
    else if (key === '-') zoomAt(1 / 1.4);
    else return false;
    hoverOff();
    moving = performance.now() + 160;
    schedule();
    return true;
  }
  const helpBox = $('keys');
  const goBack = () => {
    if (S) return quit();
    if (!sel) return false;
    $('back').click();
    return true;
  };
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || !data.ready || helpBox.open) return;
    const el = document.activeElement, q = $('q'), key = e.key;
    const done = () => { e.preventDefault(); document.body.classList.add('kbd'); };
    if (el === q) {
      if (key === 'Escape') { q.value = ''; q.blur(); list(); done(); }
      else if (key === 'ArrowDown') { $('body').querySelector('.row')?.focus(); done(); }
      return;
    }
    if (key === '?') { helpBox.showModal(); return done(); }
    if (key === '/') {
      if (S) return;
      if (sel || mode === 'today' || mode === 'memo') setMode(mode === 'today' || mode === 'memo' ? 'country' : mode);
      q.focus();
      q.select();
      return done();
    }
    if (key === 'Escape') { if (goBack() !== false) done(); return; }
    // 一覧の行を上下で選ぶ
    if (el && el.classList.contains('row') && (key === 'ArrowDown' || key === 'ArrowUp')) {
      const rows = [...$('body').querySelectorAll('.row')], n = rows[rows.indexOf(el) + (key === 'ArrowDown' ? 1 : -1)];
      if (n) n.focus();
      else if (key === 'ArrowUp' && !$('find').hidden) q.focus();
      return done();
    }
    const onButton = el && el !== over && el.closest('button, a');
    if (S) {
      const btn = a => $('body').querySelector(`[data-a="${a}"]`);
      if (S.check && (key === 'ArrowRight' || key === 'ArrowLeft')) {
        const n = S.ids.length, at = S.ids.indexOf(S.cur);
        checkPick(S.ids[key === 'ArrowRight' ? (at + 1) % n : at < 0 ? n - 1 : (at - 1 + n) % n]);
        return done();
      }
      if (!S.check && !S.done && !S.ans) {
        if (S.w !== 'tap' && /^[1-8]$/.test(key) && S.opt[key - 1]) { answer(S.opt[key - 1]); return done(); }
        if (key === '0') { answer(null); return done(); }
      }
      if (key === 'Enter' && !onButton) {
        const b = btn('next') || btn('again') || $('body').querySelector('.go[data-a="quit"]');
        if (b) { b.click(); return done(); }
      }
    } else if (/^[1-6]$/.test(key)) {
      if (MODES[key - 1][0] !== mode || sel) setMode(MODES[key - 1][0]);
      return done();
    } else if (mode === 'memo' && key === 'Enter' && !onButton) {
      act.go();
      return done();
    }
    if ((!onButton || el === over || !/^Arrow/.test(key)) && mapKey(key)) done();
  });
  addEventListener('pointerdown', () => document.body.classList.remove('kbd'), true);
  $('help').onclick = () => helpBox.showModal();
  helpBox.onclick = e => { if (e.target === helpBox || e.target.closest('button')) helpBox.close(); };

  function find(list, a) {
    for (const p of visible(list)) if (d3.geoContains(p.g, a)) return p;
    return null;
  }

  // その場所にあるもの(名前と、開く動作)。なければ null
  function hitAt(x, y) {
    if (mode === 'current') {
      let best = null, bd = 28;
      for (const c of data.currents) {
        if (filter.current !== 'すべて' && (filter.current === '暖流') !== (c.kind === 'w')) continue;
        for (const s of c.scr || []) {
          for (let i = 1; i < s.length; i++) {
            const A = s[i - 1], B = s[i];
            const L = (B[0] - A[0]) ** 2 + (B[1] - A[1]) ** 2 || 1;
            const f = clamp(((x - A[0]) * (B[0] - A[0]) + (y - A[1]) * (B[1] - A[1])) / L, 0, 1);
            const d = Math.hypot(A[0] + (B[0] - A[0]) * f - x, A[1] + (B[1] - A[1]) * f - y);
            if (d < bd) { bd = d; best = c; }
          }
        }
      }
      return best && { name: best.name, go: () => open('current', best.id) };
    }

    const allHits = mode === 'site' ? siteHits : cityHits;
    const h = allHits
      .filter(item => Math.hypot(item.x - x, item.y - y) < item.r)
      .sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
    if (h) return h;
    if (mode === 'site') return null;

    const a = proj().invert([x, y]);
    if (!a || !Number.isFinite(a[0]) || (!flat && Math.hypot(x - offX, y - offY) > R)) return null;
    if (mode === 'japan') {
      const p = find(data.jp, a);
      if (p) return { name: p.p.name, go: () => open('pref', p.p.id) };
    }
    const p = find(data.world, a);
    if (p) return { name: p.p.name, go: () => open('country', p.p.id) };

    const P = proj();
    const nearName = data.names
      .map(c => [c, front(c.x, c.y) ? P([c.x, c.y]) : null])
      .filter(c => c[1])
      .map(c => [c[0], Math.hypot(c[1][0] - x, c[1][1] - y)])
      .sort((a, b) => a[1] - b[1])[0];
    if (nearName && nearName[1] < 26) return { name: nearName[0].name, go: () => open('country', nearName[0].id) };
    return null;
  }

  function tap(x, y) {
    if (mode === 'memo') return memoTap(x, y);
    const h = hitAt(x, y);
    if (h) h.go();
    else setSnap('peek');
  }

  // ---- マウス: 指した場所の名前を出す
  const tipEl = $('tipbox');
  let hoverAt = 0, hoverTimer = 0;
  function hoverOff() {
    clearTimeout(hoverTimer);
    hoverTimer = 0;
    tipEl.hidden = true;
    over.classList.remove('hit');
  }
  function hover(x, y) {
    hoverTimer = 0;
    hoverAt = performance.now();
    if (!data.ready || ptr.size || fly) return hoverOff();
    let name = '', hit = false;
    if (mode === 'memo') {
      const id = S ? countryAt(x, y) : (() => {
        const a = proj().invert([x, y]);
        const p = a && Number.isFinite(a[0]) && find(data.world, a);
        return p && p.p.id;
      })();
      if (!S) { const rg = id && regOf(id); hit = !!rg; name = rg ? rg.name : ''; }
      else if (S.check) { hit = !!id && S.ids.includes(id); name = hit ? data.byId[id].name : ''; }
      else hit = !!id && S.w === 'tap' && !S.done && !S.ans; // 出題中は答えになるので名前を出さない
    } else {
      const h = hitAt(x, y);
      if (h) { hit = true; name = h.name; }
    }
    over.classList.toggle('hit', hit);
    tipEl.hidden = !name;
    if (!name) return;
    tipEl.textContent = name;
    const w = tipEl.offsetWidth;
    tipEl.style.transform = `translate(${clamp(x + 14, panel() + 6, W - w - 6)}px, ${y > H - 60 ? y - 42 : y + 18}px)`;
  }
  over.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    clearTimeout(hoverTimer);
    if (e.buttons) return hoverOff();
    const x = e.clientX, y = e.clientY;
    hoverTimer = setTimeout(() => hover(x, y), Math.max(0, 45 - (performance.now() - hoverAt)));
  });
  for (const n of ['pointerleave', 'pointerdown', 'wheel']) over.addEventListener(n, hoverOff, { passive: true });

  // ---- シートドラッグ（グローバルリスナーは1回のみ登録）
  {
    let d = null;
    for (const el of [$('grip'), $('find')]) {
      el.addEventListener('pointerdown', e => {
        if (wide.matches || e.target.closest('#clear')) return;
        d = { y: e.clientY, h: viewBottom(snap), m: 0, el };
      });
    }
    addEventListener('pointermove', e => {
      if (!d) return;
      const v = d.y - e.clientY;
      d.m = Math.max(d.m, Math.abs(v));
      if (d.m < 6) return;
      document.body.classList.add('drag');
      d.now = clamp(d.h + v, viewBottom('peek'), viewBottom('full'));
      document.documentElement.style.setProperty('--h', d.now + 'px');
    });
    const endDrag = () => {
      if (!d) return;
      const q = d;
      d = null;
      document.body.classList.remove('drag');
      if (q.m < 6) return;
      q.el.dataset.moved = '1';
      setTimeout(() => delete q.el.dataset.moved, 50);
      const dir = Math.sign(q.now - q.h);
      const order = ['peek', 'half', 'full'];
      const near = order.reduce((a, b) => (Math.abs(viewBottom(b) - q.now) < Math.abs(viewBottom(a) - q.now) ? b : a));
      setSnap(near === snap && Math.abs(q.now - q.h) > 40 ? order[clamp(order.indexOf(snap) + dir, 0, 2)] : near);
    };
    addEventListener('pointerup', endDrag);
    addEventListener('pointercancel', endDrag);
    $('grip').onclick = () => {
      if ($('grip').dataset.moved) return;
      setSnap({ peek: 'half', half: 'full', full: 'peek' }[snap] || 'half');
    };
  }

  // ---- アイコン・一覧・検索
  const ICON = {
    country: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3.5 6 3.5 9s-.5 6-3.5 9c-3-3-3.500-6-3.500-9s.5-6 3.500-9"/>',
    current: '<path d="M3 8c3-3 6-3 9 0s6 3 9 0M3 14c3-3 6-3 9 0s6 3 9 0M17 18l3-1-1-3"/>',
    site: '<path d="M3 21h18M5 21V10M19 21V10M9.500 21v-8M14.500 21v-8M3 10l9-6 9 6z"/>',
    today: '<rect x="3.500" y="5" width="17" height="15.500" rx="2.500"/><path d="M3.500 10h17M8 3v4M16 3v4M12 12.500l1 2.200 2.300.2-1.800 1.500.6 2.300-2.100-1.300-2.100 1.300.6-2.300-1.800-1.500 2.300-.2z"/>',
    memo: '<path d="M4 5.500c3-1.500 6-1 8 1 2-2 5-2.500 8-1V19c-3-1.500-6-1-8 1-2-2-5-2.500-8-1zM12 6.500V20"/>',
    japan: '<path d="M15 3l4 2-2 3-3-1zM15 9l1 5-3 3-5 1-1-1 4-3 3-5zM5 18l1.500 1-1 3H4z"/>',
    city: '<path d="M12 21s-6-6-6-11a6 6 0 0 1 12 0c0 5-6 11-6 11z"/><circle cx="12" cy="10" r="2"/>'
  };
  const svg = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
  const MODES = [['today', '今日の国'], ['country', '国'], ['current', '海流'], ['site', '世界遺産'], ['japan', '日本'], ['memo', '暗記']];
  const AREA = ['アジア', '中東', 'ヨーロッパ', 'アフリカ', '北アメリカ', '南アメリカ', 'オセアニア'];
  const FILT = { country: ['すべて', ...AREA], current: ['すべて', '暖流', '寒流'], site: ['すべて', '日本', ...AREA], japan: ['すべて', ...REG] };

  const sites = () => data.sites.filter(s => filter.site === 'すべて' || s.area === filter.site);
  const flag = (c, b = '') => `<span class="flag ${b}" style="background-position:${(c.n % 15) / 14 * 100}% ${((c.n / 15) | 0) / Math.max(1, data.flagRows - 1) * 100}%"></span>`;
  const pic = s => s.img ? `<span class="pic" style="background-image:url(img/sites/${E(s.id)}.jpg)"></span>` : `<span class="pic">${svg('site')}</span>`;
  const arrow = c => `<span class="arrow ${E(c.kind)}"><svg viewBox="0 0 24 24" style="transform:rotate(${c.turn}deg)"><path d="M12 20V4M6 10l6-6 6 6"/></svg></span>`;
  const row = (t, id, i, a, b, e = '') => `<button class="row" type="button" data-go="${t}-${E(id)}">${i}<span><b>${E(a)}</b><small>${E(b)}</small></span>${e ? `<em>${E(e)}</em>` : ''}</button>`;

  const ROW = {
    country: c => row('country', c.id, flag(c), c.name, '首都 ' + c.capital),
    current: c => row('current', c.id, arrow(c), c.name, c.dir, c.kind === 'w' ? '暖流' : '寒流'),
    site: s => row('site', s.id, pic(s), s.name, (data.byId[s.c] ? data.byId[s.c].name + '・' : '') + (s.year ? s.type + '遺産' : s.type)),
    pref: p => row('pref', p.id, `<span class="dot">${svg('japan')}</span>`, p.name, (p.id === 13 ? '都庁 新宿区' : (p.id === 1 ? '道庁' : p.id === 26 || p.id === 27 ? '府庁' : '県庁') + '所在地 ' + p.capital), p.region),
    city: c => row('city', cid(c), `<span class="dot">${svg('city')}</span>`, c[0], (data.nameOf[c[4]] || '') + (c[7] === 1 ? 'の首都' : 'の都市')),
    sea: l => row('sea', data.labels.indexOf(l), `<span class="dot">${svg(l[4] === 's' ? 'current' : 'city')}</span>`, l[0], l[4] === 's' ? '海' : '地形')
  };

  const hira = s => s.toLowerCase()
    .replace(/[ぁ-ゖ]/g, c => String.fromCharCode(c.charCodeAt(0) + 96))
    .replace(/ヴァ/g, 'バ').replace(/ヴィ/g, 'ビ').replace(/ヴェ/g, 'ベ').replace(/ヴォ/g, 'ボ').replace(/ヴ/g, 'ブ')
    .replace(/[\s・ー=＝\-()]/g, '');
  const loose = s => s.normalize('NFD')
    .replace(/[\u3099\u309a\u0300-\u036f]/g, '')
    .replace(/[ァィゥェォッャュョ]/g, c => String.fromCharCode(c.charCodeAt(0) + 1));

  function search(q) {
    const a = hira(q.normalize('NFKC')), b = loose(a);
    if (!a) return [];
    return data.index.map(x => {
      let s = 0;
      for (const k of x.k) {
        if (k === a) s = Math.max(s, 100);
        else if (k.startsWith(a)) s = Math.max(s, 70);
        else if (k.includes(a)) s = Math.max(s, 45);
      }
      if (!s && b.length > 1) {
        for (const k of x.l) {
          if (k === b) s = Math.max(s, 60);
          else if (k.startsWith(b)) s = Math.max(s, 35);
          else if (k.includes(b)) s = Math.max(s, 15);
        }
      }
      return s ? [x, s + x.w] : null;
    }).filter(Boolean).sort((x, y) => y[1] - x[1]).slice(0, 40).map(x => x[0]);
  }

  function list() {
    if (mode === 'memo') {
      $('bar').hidden = $('find').hidden = $('chips').hidden = true;
      if (pickR === 9 && !due().length) pickR = 0;
      $('body').innerHTML = memoHome();
      chrome();
      refit();
      return;
    }
    if (mode === 'today') {
      $('bar').hidden = $('find').hidden = $('chips').hidden = true;
      $('body').innerHTML = todayView();
      return;
    }
    const q = $('q').value.trim(), B = $('body');
    $('bar').hidden = true;
    $('find').hidden = false;
    $('clear').hidden = !q;
    $('chips').hidden = !!q;
    $('chips').innerHTML = FILT[mode].map(f => `<button type="button" aria-pressed="${f === filter[mode]}">${E(f)}</button>`).join('');
    if (q) {
      const r = search(q);
      B.innerHTML = r.length
        ? r.map(x => ROW[x.t](x.i)).join('')
        : `<p class="none">「${E(q)}」は見つかりませんでした。短い言葉や、カタカナ、英語でも試してみてください。</p>`;
      return;
    }
    const F = filter[mode], ok = v => F === 'すべて' || v === F;
    B.innerHTML = mode === 'country'
      ? data.countries.filter(c => ok(c.region)).map(ROW.country).join('') + '<p class="note">197か国(日本、日本が承認する国、国連加盟国)と4つの地域を収録。国境は日本政府の立場に基づく Natural Earth の地図データで、簡略化しています。</p>'
      : mode === 'current'
        ? data.currents.filter(c => ok(c.kind === 'w' ? '暖流' : '寒流')).map(ROW.current).join('') + '<p class="note">流れの位置はおおよその経路です。実際の海流は季節や年によって動きます。</p>'
        : mode === 'site'
          ? sites().map(ROW.site).join('') + '<p class="note">日本の世界遺産27件すべてと、海外の代表的な世界遺産、有名な建造物や景勝地を収録。</p>'
          : data.prefs.filter(p => ok(p.region)).map(ROW.pref).join('');
  }

  // ---- 詳細ビュー
  const dist = (x, y) => d3.geoDistance([139.69, 35.69], [x, y]) * 6371;
  const near = (x, y, not, max) => data.sites
    .filter(s => s !== not)
    .map(s => [s, d3.geoDistance([x, y], [s.x, s.y]) * 6371])
    .filter(s => s[1] < max)
    .sort((a, b) => a[1] - b[1])
    .slice(0, 8);
  const card = (s, sub) => `<button type="button" data-go="site-${E(s.id)}">${pic(s)}<b>${E(s.name)}</b><small>${E(sub)}</small></button>`;
  const cards = (h, l) => l.length ? `<h3>${h}</h3><div class="cards">${l.join('')}</div>` : '';
  const mapsUrl = (x, y) => `https://www.google.com/maps/search/?api=1&query=${y},${x}`;
  const time = e => `<ol class="time">${(e || []).map(([a, b]) => `<li><b>${E(a)}${/\d$/.test(a) ? '年' : ''}</b><span>${E(b)}</span></li>`).join('')}</ol>`;

  function where(c) {
    const m = data.main[c[4]];
    if (!m) return '';
    const [[a, b], [x, y]] = m;
    const w = ((x - a) + 360) % 360 || 1;
    const u = (((c[2] - a) + 360) % 360) / w;
    const v = (c[3] - b) / ((y - b) || 1);
    if (u < -0.02 || u > 1.02 || v < -0.02 || v > 1.02) return '';
    const s = (v > 0.62 ? '北' : v < 0.38 ? '南' : '') + (u > 0.62 ? '東' : u < 0.38 ? '西' : '');
    return s ? `国の${s}寄り` : '国の真ん中あたり';
  }

  const VIEW = {
    country(c) {
      const j = data.byId.JPN ? data.byId.JPN.area : 377975;
      const t = c.area / j;
      const cp = data.caps.filter(x => x[4] === c.id);
      const cap = cp.find(x => c.capital.startsWith(x[0])) || cp[0];
      const ct = data.cities.filter(x => x[4] === c.id).sort((a, b) => b[5] - a[5]).slice(0, 8);
      return `<div class="head"><div><h2>${E(c.name)}</h2><p>${E(c.official)}</p></div>${flag(c, 'big')}</div>
        <dl>
          <dt>首都</dt><dd>${cap && c.capital.startsWith(cap[0]) ? `<button class="link" type="button" data-go="city-${cid(cap)}">${E(cap[0])}</button>${E(c.capital.slice(cap[0].length))}` : E(c.capital)}</dd>
          <dt>人口</dt><dd>${man(c.pop)}<small>2019年ごろの推計</small></dd>
          <dt>面積</dt><dd>約${c.area >= 1e4 ? fmt(Math.round(c.area / 1e4 * 10) / 10) + '万' : fmt(c.area)}km²${c.id === 'JPN' ? '' : `<small>日本の${t >= 1.05 ? '約' + (t >= 10 ? Math.round(t) : t.toFixed(1)) + '倍' : t >= 0.95 ? 'とほぼ同じ広さ' : t >= 0.01 ? '約' + Math.max(1, Math.round(t * 100)) + '%' : '1%未満'}</small>`.replace('日本のとほぼ', '日本とほぼ')}</dd>
          <dt>言葉</dt><dd>${E(c.lang)}</dd>
          <dt>お金</dt><dd>${E(c.money)}</dd>
        </dl>
        ${c.f ? `<h3>${E(feat(c, 0))}</h3><p class="lead">${E(feat(c, 1))}</p>` : ''}
        <h3>国の成り立ち</h3><p class="lead">${E(c.origin)}</p>
        <h3>かんたんな歴史</h3>${time(c.ev)}
        ${c.f ? `<h3>もっと知る</h3>${topics(c)}<p class="tip"><b>場所の覚え方</b>${E(feat(c, 6))}</p>` : ''}
        ${cards('世界遺産と名所', data.sites.filter(s => s.c === c.id).map(s => card(s, s.year ? s.type + '遺産' : s.type)))}
        ${ct.length ? `<h3>主な都市</h3><div class="tags">${ct.map(x => `<button type="button" data-go="city-${cid(x)}">${E(x[0])}</button>`).join('')}</div>` : ''}`;
    },
    land(p) {
      return `<div class="head"><div><h2>${E(p.name)}</h2><p>${p.sov ? E(p.sov) + 'の領土または自治領' : 'どの国にも属さない地域など'}</p></div></div>
        ${p.id === 'ATA' ? '<p class="lead">南極条約(1959年採択)によって、軍事利用が禁じられ、領土の主張も凍結されている大陸。日本は昭和基地などで観測を続けている。</p>' : '<p class="lead">この地域の歴史はまだ収録していません。</p>'}`;
    },
    city(c) {
      const n = data.byId[c[4]], w = where(c), d = dist(c[2], c[3]);
      return `<div class="head"><div><h2>${E(c[0])}</h2><p>${E(data.nameOf[c[4]] || '')}${c[7] === 1 ? 'の首都' : c[7] === 2 ? 'の都市(道府県庁所在地)' : 'の都市'}</p></div>${n ? flag(n, 'big') : ''}</div>
        <dl>
          ${w ? `<dt>場所</dt><dd>${w}</dd>` : ''}
          ${c[5] ? `<dt>人口</dt><dd>${man(c[5])}<small>都市圏を含む場合があります</small></dd>` : ''}
          ${d > 30 ? `<dt>東京から</dt><dd>約${fmt(Math.round(d / (d > 1000 ? 100 : 10)) * (d > 1000 ? 100 : 10))}km<small>直線距離</small></dd>` : ''}
          <dt>緯度・経度</dt><dd>${c[3] >= 0 ? '北緯' : '南緯'}${Math.abs(c[3]).toFixed(1)}度、${c[2] >= 0 ? '東経' : '西経'}${Math.abs(c[2]).toFixed(1)}度</dd>
        </dl>
        <div class="tags" style="margin-top:16px">
          ${n ? `<button type="button" data-go="country-${E(n.id)}">${E(n.name)}の歴史を見る</button>` : ''}
          <a href="${mapsUrl(c[2], c[3])}" target="_blank" rel="noopener">Googleマップで見る</a>
        </div>
        ${cards('近くの世界遺産と名所', near(c[2], c[3], null, 600).map(([s, k]) => card(s, k < 15 ? 'この街の近く' : `約${fmt(Math.round(k / 10) * 10)}km`)))}`;
    },
    current(c) {
      return `<div class="head"><div><h2>${E(c.name)}</h2><p><span class="badge ${E(c.kind)}">${c.kind === 'w' ? '暖流' : '寒流'}</span> ${E(c.sea)}</p></div>${arrow(c)}</div>
        <h3>流れる向き</h3><p class="lead">${E(c.dir)}</p>
        <h3>どんな海流?</h3><p class="lead">${E(c.text)}</p>
        ${c.kind === 'w'
          ? '<p class="tip"><b>暖流とは</b>周りの海より温度が高い流れ。ふつう赤道の側から高緯度へ向かい、沿岸を暖かく湿った気候にする。</p>'
          : '<p class="tip"><b>寒流とは</b>周りの海より温度が低い流れ。ふつう高緯度の側から赤道へ向かい、沿岸を涼しく乾いた気候にする。</p>'}`;
    },
    site(s) {
      const n = data.byId[s.c], m = s.img;
      return `<div class="head"><div><h2>${E(s.name)}</h2><p>${E(s.official)}</p></div></div>
        ${m ? `<figure><img src="img/sites/${E(s.id)}.jpg" alt="${E(s.name)}の${m.art ? 'イラスト' : '写真'}"><figcaption>${m.art ? '特徴をもとに描いたイラストです。' : `写真: ${E(m.by)} / <a href="${E(m.url)}" target="_blank" rel="noopener">Wikimedia Commons</a>(${m.lurl ? `<a href="${E(m.lurl)}" target="_blank" rel="noopener">${E(m.lic)}</a>` : E(m.lic)})`}</figcaption></figure>` : ''}
        <p style="margin:0 0 12px"><span class="badge">${s.year ? '世界' + E(s.type) + '遺産' : E(s.type)}</span> ${s.year ? `<span class="badge n">${E(s.year)}年登録</span>` : ''}</p>
        <p class="lead">${E(s.text)}</p>
        <p class="tip"><b>旅のヒント</b>${E(s.tip)}</p>
        <div class="tags" style="margin-top:16px">
          <a href="${mapsUrl(s.x, s.y)}" target="_blank" rel="noopener">Googleマップで開く</a>
          ${m && !m.art ? '' : `<a href="https://commons.wikimedia.org/w/index.php?ns6=1&search=${encodeURIComponent(s.en)}" target="_blank" rel="noopener">写真を見る(Wikimedia)</a>`}
          ${n ? `<button type="button" data-go="country-${E(n.id)}">${E(n.name)}の歴史を見る</button>` : ''}
        </div>
        ${cards('近くの名所', near(s.x, s.y, s, 900).map(([k, d]) => card(k, `約${fmt(d < 20 ? Math.max(1, Math.round(d)) : Math.round(d / 10) * 10)}km`)))}
        <p class="note">開館日や料金、立ち入りの条件は変わることがあります。出発前に公式情報を確認してください。</p>`;
    },
    pref(p) {
      const f = data.jp.filter(x => x.p.id === p.id);
      return `<div class="head"><div><h2>${E(p.name)}</h2><p>${E(p.region)}地方</p></div></div>
        <dl><dt>${p.id === 13 ? '都庁' : p.id === 1 ? '道庁' : p.id === 26 || p.id === 27 ? '府庁' : '県庁'}の場所</dt><dd>${E(p.capital.replace('(都庁所在地)', ''))}</dd></dl>
        <h3>成り立ち</h3><p class="lead">${E(p.origin)}</p>
        <h3>有名な場所</h3><div class="tags">${p.spots.map(s => `<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s + ' ' + p.name)}" target="_blank" rel="noopener">${E(s)}</a>`).join('')}</div>
        ${cards('世界遺産と名所', data.sites.filter(s => s.c === 'JPN' && f.some(x => d3.geoContains(x.g, [s.x, s.y]))).map(s => card(s, s.year ? s.type + '遺産' : s.type)))}`;
    },
    sea(l) {
      return `<div class="head"><div><h2>${E(l[0])}</h2><p>${l[4] === 's' ? '海・湾・海峡' : '山脈・高原・砂漠・平野など'}</p></div></div><p class="lead">地図の中心に表示しています。</p>`;
    }
  };

  // ---- 学習記録の保存・同期
  const KEY = 'chikyu-sanpo';
  const today = () => { const d = new Date(); return Math.floor((d.getTime() - d.getTimezoneOffset() * 6e4) / 864e5); };
  const fresh = () => ({ seed: (Math.random() * 2 ** 31) | 0, n: -1, day: 0, rec: {}, flat: false });
  const good = s => s && typeof s.n === 'number' && typeof s.seed === 'number' && s.rec && typeof s.rec === 'object';

  let st = (() => { try { const s = JSON.parse(localStorage.getItem(KEY)); if (good(s)) return s; } catch {} return fresh(); })();
  let store = null, saving = 0, localTouched = false;
  const startedNew = st.n < 0;

  function save(userAction = false) {
    if (userAction) localTouched = true;
    try { localStorage.setItem(KEY, JSON.stringify(st)); } catch {}
    if (store && !saving) saving = setTimeout(push, 1200);
  }
  async function push() {
    try {
      const s = await store.get();
      if (s.exists && !s.metadata?.fromCache) merge(s.data());
      await store.set(JSON.parse(JSON.stringify(st)));
    } catch (e) {
      console.warn('保存できませんでした', e);
    }
    saving = 0;
  }
  // 順番(seed)が違うときは、進みが同じなら保存ずみの側に合わせる(そうしないと2台の「今日の国」が揃わない)
  function merge(r) {
    if (!good(r)) return;
    if (r.seed !== st.seed ? ((startedNew && !localTouched) || r.n >= st.n) : r.n > st.n) {
      Object.assign(st, { seed: r.seed, n: r.n, day: r.day });
    }
    for (const [k, v] of Object.entries(r.rec)) {
      const m = st.rec[k];
      if (Array.isArray(v) && (!m || v[2] > m[2] || (v[2] === m[2] && (v[5] || 0) > (m[5] || 0)))) {
        st.rec[k] = [...v];
      }
    }
  }
  async function cloud() {
    try {
      const C = window.claude;
      if (!C?.use) return;
      const [db, user] = await Promise.all([C.use('db'), C.use('user')]);
      if (!db || !user) return;
      const id = await user.id();
      if (!id) return;
      const ref = db.doc(`data/users/${id}/sanpo`);
      const s = await ref.get();
      if (s.metadata?.fromCache) return;
      store = ref;
      const was = dayId(st.n);
      if (s.exists) merge(s.data());
      advance();
      save();
      if (!sel && !S && (mode === 'memo' || (mode === 'today' && was !== dayId(st.n)))) {
        const y = $('body').scrollTop;
        list();
        $('body').scrollTop = mode === 'memo' ? y : 0;
        if (mode === 'today' && foc()) go('country', foc().item);
      }
      markDirty();
    } catch (e) {
      console.warn('記録を読めませんでした', e);
    }
  }

  // ---- 今日の国
  function lapOrder(lap) {
    let a = (st.seed + lap * 7919) | 0;
    const rnd = () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const l = [...data.learn];
    for (let i = l.length - 1; i > 0; i--) {
      const j = (rnd() * (i + 1)) | 0;
      [l[i], l[j]] = [l[j], l[i]];
    }
    return l;
  }
  function dayId(n) {
    const N = data.learn.length;
    const lap = Math.floor(n / N);
    const k = st.seed + '/' + lap;
    if (!data.order || data.order.k !== k) {
      const l = lapOrder(lap);
      if (lap > 0) {
        const p = lapOrder(lap - 1);
        if (p[N - 1] === l[0]) [l[0], l[1]] = [l[1], l[0]];
      }
      data.order = { k, l };
    }
    return data.order.l[n % N];
  }
  function advance() {
    const d = today();
    if (st.n < 0 || st.day !== d) {
      st.n++;
      st.day = d;
      save();
    }
  }

  const TOP = [[2, '食べもの'], [3, '文化と人'], [4, '日本とのつながり'], [5, 'あいさつ']];
  const topics = c => c.f ? `<dl class="wide">${TOP.map(([i, n]) => `<dt>${n}</dt><dd>${E(feat(c, i))}</dd>`).join('')}</dl>` : '';

  function todayView() {
    const c = data.byId[dayId(st.n)];
    if (!c) return '';
    const N = data.learn.length, p = st.n % N, lap = (st.n / N) | 0;
    const ss = data.sites.filter(s => s.c === c.id).sort((a, b) => !!b.img - !!a.img);
    const d = new Date(), rg = regOf(c.id);
    const past = [];
    for (let k = p - 1; k >= 0 && past.length < 30; k--) {
      const item = data.byId[data.order.l[k]];
      if (item) past.push(item);
    }
    return `<p class="date"><b>${d.getMonth() + 1}月${d.getDate()}日の国</b><span>${lap ? `${lap + 1}周目 ` : ''}${p + 1} / ${N}か国目</span></p>
      <div class="head"><div><h2>${E(c.name)}</h2><p>${E(c.official)}</p></div>${flag(c, 'big')}</div>
      ${c.f ? `<p class="kick">${E(feat(c, 0))}</p><p class="lead">${E(feat(c, 1))}</p>` : ''}
      ${ss.length && ss[0].img ? `<figure class="in"><button type="button" data-go="site-${E(ss[0].id)}"><img src="img/sites/${E(ss[0].id)}.jpg" alt="${E(ss[0].name)}"></button><figcaption>${E(ss[0].name)}(${ss[0].img.art ? 'イラスト' : '写真: ' + E(ss[0].img.by) + ' / ' + E(ss[0].img.lic)})</figcaption></figure>` : ''}
      ${topics(c)}
      <h3>国の成り立ち</h3><p class="lead">${E(c.origin)}</p>
      <h3>歴史の流れ</h3>${time(c.ev)}
      <dl><dt>首都</dt><dd>${E(c.capital)}</dd><dt>人口</dt><dd>${man(c.pop)}</dd><dt>言葉</dt><dd>${E(c.lang)}</dd><dt>お金</dt><dd>${E(c.money)}</dd></dl>
      ${feat(c, 6) ? `<p class="tip"><b>場所の覚え方</b>${E(feat(c, 6))}</p>` : ''}
      ${cards('世界遺産と名所', ss.map(s => card(s, s.year ? s.type + '遺産' : s.type)))}
      <div class="acts">
        <button type="button" class="go" data-a="more">もう1か国読む</button>
        ${rg ? `<button type="button" data-go="memo-${rg.i}">「${E(rg.name)}」の国を暗記する</button>` : ''}
      </div>
      ${past.length ? `<h3>これまでの国</h3>${past.map(ROW.country).join('')}` : ''}
      <p class="note">${N}か国をひと回りするまで、同じ国は出ません。開かなかった日の国は飛ばさず、次に開いた日に続きから出ます。</p>`;
  }

  // ---- 暗記モード
  const GROUPS = [
    ['東アジア', 'アジア', 'JPN CHN KOR PRK MNG', 73, 18, 148, 54],
    ['東南アジア(大陸側)', 'アジア', 'VNM LAO KHM THA MMR', 91, 5, 111, 29],
    ['東南アジア(島の側)', 'アジア', 'MYS SGP IDN BRN PHL TLS', 94, -12, 142, 20],
    ['南アジア', 'アジア', 'IND PAK BGD NPL BTN LKA MDV', 60, -1, 98, 38],
    ['中央アジアとコーカサス', 'アジア', 'KAZ UZB TKM KGZ TJK AFG GEO ARM AZE', 39, 29, 88, 56],
    ['中東(地中海の側)', '中東', 'TUR CYP SYR LBN ISR JOR IRQ', 25, 28, 49, 43],
    ['中東(ペルシャ湾の側)', '中東', 'IRN SAU YEM OMN ARE QAT BHR KWT', 34, 12, 64, 40],
    ['西ヨーロッパ', 'ヨーロッパ', 'GBR IRL FRA NLD BEL LUX MCO', -11, 42, 10, 59],
    ['中央ヨーロッパ', 'ヨーロッパ', 'DEU CHE LIE AUT POL CZE SVK HUN', 5, 45, 25, 55],
    ['北ヨーロッパ', 'ヨーロッパ', 'DNK NOR SWE FIN ISL EST LVA LTU', -25, 53, 32, 71],
    ['南ヨーロッパ', 'ヨーロッパ', 'ITA VAT SMR MLT ESP PRT AND GRC', -10, 34, 29, 47.5],
    ['バルカン半島', 'ヨーロッパ', 'SVN HRV BIH SRB MNE KOS MKD ALB', 13, 39, 23.5, 47.2],
    ['東ヨーロッパ', 'ヨーロッパ', 'UKR BLR MDA RUS ROU BGR', 20, 41, 60, 60],
    ['北アフリカ', 'アフリカ', 'EGY SDN LBY TUN DZA MAR MRT', -18, 8, 38, 38],
    ['西アフリカ(西の海岸)', 'アフリカ', 'SEN GMB GNB GIN SLE LBR CIV CPV', -26, 3, -2, 22],
    ['西アフリカ(ギニア湾と内陸)', 'アフリカ', 'GHA TGO BEN NGA BFA MLI NER', -13, 3, 17, 26],
    ['中部アフリカ', 'アフリカ', 'CMR TCD CAF GNQ GAB COG COD STP', 5, -14, 32, 24],
    ['東アフリカ', 'アフリカ', 'ETH ERI DJI SOM KEN UGA RWA BDI TZA SDS', 22, -12, 52, 19],
    ['南部アフリカ', 'アフリカ', 'AGO ZMB ZWE MWI MOZ NAM BWA ZAF LSO SWZ', 11, -35.5, 41.5, -4],
    ['インド洋の島', 'アフリカ', 'MDG COM SYC MUS', 40, -27, 61, -2],
    ['北アメリカ', '北アメリカ', 'USA CAN MEX', -150, 12, -52, 70],
    ['中央アメリカ', '北アメリカ', 'GTM BLZ SLV HND NIC CRI PAN', -93, 6.5, -76.5, 19],
    ['カリブ海(西の大きな島)', '北アメリカ', 'CUB JAM HTI DOM BHS', -86, 16.5, -67, 28],
    ['カリブ海(東の小さな島)', '北アメリカ', 'ATG KNA DMA LCA VCT GRD BRB TTO', -66, 9.5, -57.5, 18.5],
    ['南アメリカ(北の側)', '南アメリカ', 'COL VEN GUY SUR ECU PER BRA', -82, -20, -34, 13],
    ['南アメリカ(南の側)', '南アメリカ', 'BOL PRY URY ARG CHL', -78, -56, -50, -8],
    ['オーストラリアと周り', 'オセアニア', 'AUS NZL PNG FJI SLB VUT', 112, -48, 182, 0],
    ['赤道の北の島', 'オセアニア', 'KIR NRU PLW FSM MHL', 131, -5, 184, 14],
    ['南太平洋の島', 'オセアニア', 'WSM TON TUV COK NIU', 176, -24, 203, -5]
  ];
  const POS = { RUS: [42, 56], USA: [-98, 39], CAN: [-105, 58], KIR: [173, 1.4], FSM: [158.2, 6.9] };
  const pos = id => POS[id] || (data.byId[id] ? [data.byId[id].x, data.byId[id].y] : [0, 0]);

  function learnBoot() {
    data.groups = GROUPS.map(([name, area, ids, ...box], i) => ({ i, name, area, ids: ids.split(' '), box }));
    data.groupOf = {};
    for (const gr of data.groups) for (const id of gr.ids) data.groupOf[id] = gr;
    data.learn = Object.keys(data.groupOf).sort();
    advance();
    dayId(st.n);
  }

  const REGIONS = [
    ['ヨーロッパ1', [-25, 34, 33, 71.5], 'ISL IRL GBR PRT ESP AND FRA MCO BEL NLD LUX DEU DNK NOR SWE FIN EST LVA LTU CHE LIE AUT ITA SMR VAT MLT'],
    ['ヨーロッパ2', [11, 33.5, 62, 61], 'POL CZE SVK HUN SVN HRV BIH SRB MNE KOS MKD ALB GRC BGR ROU MDA UKR BLR RUS'],
    ['アフリカ1', [-26, -14, 38, 38], 'EGY SDN LBY TUN DZA MAR MRT MLI NER TCD CPV SEN GMB GNB GIN SLE LBR CIV BFA GHA TGO BEN NGA CMR CAF GNQ STP GAB COG COD'],
    ['アフリカ2', [8, -36, 64, 20], 'ETH ERI DJI SOM SDS KEN UGA RWA BDI TZA AGO ZMB MWI MOZ ZWE NAM BWA ZAF LSO SWZ MDG COM SYC MUS'],
    ['アジア1', [60, -12, 149, 54], 'JPN KOR PRK CHN MNG VNM LAO KHM THA MMR MYS SGP IDN BRN PHL TLS IND PAK BGD NPL BTN LKA MDV'],
    ['アジア2', [24, 11, 88, 56], 'TUR CYP SYR LBN ISR JOR IRQ IRN SAU YEM OMN ARE QAT BHR KWT GEO ARM AZE KAZ UZB TKM KGZ TJK AFG'],
    ['アメリカ', [-150, -56, -34, 71], 'CAN USA MEX COL VEN GUY SUR ECU PER BRA BOL PRY URY ARG CHL'],
    ['カリブ海付近', [-93, 6.5, -57, 28], 'GTM BLZ SLV HND NIC CRI PAN CUB JAM HTI DOM BHS ATG KNA DMA LCA VCT GRD BRB TTO'],
    ['オセアニア', [129, -48, 204, 20], 'AUS NZL PNG FJI SLB VUT PLW FSM MHL NRU KIR TUV WSM TON COK NIU']
  ].map(([name, box, ids], i) => ({ i, name, box, ids: ids.split(' ') }));

  const regOf = id => REGIONS.find(r => r.ids.includes(id));
  let pickR = 0;

  const boxView = b => {
    const w = W - panel();
    const h = Math.max(40, H - viewBottom(snap) - topH - 10);
    const a = mercY(b[1] * D), c = mercY(b[3] * D);
    return [
      lon0((b[0] + b[2]) / 2),
      mercLat((a + c) / 2) / D,
      clamp(Math.min(w * 0.96 / ((b[2] - b[0]) * D), h * 0.96 / (c - a)), rmin(), RMAX)
    ];
  };
  const flyView = ([x, y, r], ms = 500) => {
    if (Math.abs(lon0(x - lon)) + Math.abs(y - lat) < 0.01 && Math.abs(r / R - 1) < 0.01 && !fly) return;
    flyTo(x, y, r, ms);
  };
  const flyWorld = () => flyView([150, 29, rmin()], 700);
  const smallAt = (id, r) => !((data.mr[id] || 0) * r / Math.cos(pos(id)[1] * D) >= 6);

  function flyCountry(id, nearMode) {
    const rg = regOf(id);
    const gr = data.groupOf[id];
    if (!rg) return;
    const v = boxView(rg.box);
    flyView((nearMode || smallAt(id, v[2])) && gr ? boxView(gr.box) : v);
  }

  const due = () => data.learn
    .filter(id => st.rec[id] && st.rec[id][1] <= today())
    .sort((a, b) => st.rec[a][1] - st.rec[b][1]);
  const rate = id => { const r = st.rec[id]; return r && r[5] ? Math.round(r[4] / r[5] * 100) : null; };
  const rateAll = ids => {
    let a = 0, b = 0;
    for (const i of ids) { const r = st.rec[i]; if (r && r[5]) { a += r[4]; b += r[5]; } }
    return b ? Math.round(a / b * 100) : null;
  };
  const WAYS = [['name', '国旗と国名'], ['flag', '国旗だけ'], ['tap', '地図をタップ']];
  const way = () => WAYS.some(w => w[0] === st.way) ? st.way : 'name';

  function memoHome() {
    const d = due();
    return `<div class="quizbox">
      <div class="seg" role="group" aria-label="答え方">${WAYS.map(([k, n]) => `<button type="button" data-way="${k}" aria-pressed="${k === way()}">${n}</button>`).join('')}</div>
      <div class="regs">
        ${REGIONS.map(r => {
          const p = rateAll(r.ids);
          return `<button type="button" data-reg="${r.i}" aria-pressed="${r.i === pickR}"><b>${r.name}</b><small>${r.ids.length}か国${p == null ? '' : `・正解${p}%`}</small></button>`;
        }).join('')}
        <button type="button" data-reg="9" aria-pressed="${pickR === 9}"${d.length ? '' : ' disabled'}><b>今日の復習</b><small>${d.length ? d.length + 'か国' : '今はありません'}</small></button>
      </div>
      <div class="duo"><button type="button" data-a="check">確認</button><button type="button" class="go" data-a="go">GO</button></div>
    </div>`;
  }

  const pickIds = () => pickR === 9 ? due().slice(0, 20) : REGIONS[pickR].ids;
  const mix = l => {
    l = [...l];
    for (let i = l.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      [l[i], l[j]] = [l[j], l[i]];
    }
    return l;
  };

  function refit() {
    const b = $('body').firstChild;
    if (!b) return;
    topH = S ? $('ans').offsetHeight : 0;
    fitH = b.offsetHeight + ($('nav').hidden ? 0 : navH());
    setSnap('fit');
  }
  function chrome() {
    const m = mode === 'memo';
    $('grip').hidden = m;
    $('nav').hidden = !!S;
    $('ans').hidden = !S;
    document.body.classList.toggle('memo', m);
    document.body.classList.toggle('quiz', !!S);
  }
  function begin(opt) {
    if (!opt.ids || !opt.ids.length) return;
    sel = null;
    S = { bad: [], ans: null, n: 0, ...opt };
    for (const k of ['find', 'chips', 'bar']) $(k).hidden = true;
    chrome();
    $('body').innerHTML = '';
    if (S.check) paintCheck();
    else next();
  }
  function endSession() {
    if (S) { clearTimeout(S.tm); S = null; topH = 0; }
    chrome();
    if (mode !== 'memo' && snap === 'fit') setSnap('half');
  }

  const tile = (id, sub, x = '') => `<button type="button" class="tile" data-pick="${E(id)}" aria-label="${E(data.byId[id].name)}" ${x}>${flag(data.byId[id])}${sub}</button>`;
  const head = (a, b, c = '') => {
    $('ansText').innerHTML = `<p>${a}</p><p>${b}</p>${c ? `<p class="how">${c}</p>` : ''}`;
  };

  function paintCheck() {
    const pg = [];
    const per = wide.matches ? S.ids.length : 8;
    for (let i = 0; i < S.ids.length; i += per) pg.push(S.ids.slice(i, i + per));
    head('国旗か、地図の国をタップ', '場所と首都が出ます', '&nbsp;');
    $('body').innerHTML = `<div class="quizbox">
      <p class="cap">数字は正解率です</p>
      <div class="pages">${pg.map(l => `<div class="tiles">${l.map(id => {
        const r = rate(id);
        return tile(id, `<small class="${r == null ? '' : r >= 80 ? 'hi' : 'lo'}">${r == null ? 'まだ' : r + '%'}</small>`);
      }).join('')}</div>`).join('')}</div>
      <div class="pager"${pg.length > 1 ? '' : ' hidden'}>
        <button type="button" data-pg="-1" aria-label="前のページ"><svg viewBox="0 0 24 24"><path d="M14 5l-7 7 7 7"/></svg></button>
        <span>${pg.map((_, i) => `<i${i ? '' : ' class="on"'}></i>`).join('')}</span>
        <button type="button" data-pg="1" aria-label="次のページ"><svg viewBox="0 0 24 24"><path d="M10 5l7 7-7 7"/></svg></button>
      </div>
    </div>`;
    const P = $('body').querySelector('.pages');
    const dots = [...$('body').querySelectorAll('.pager i')];
    P.onscroll = () => {
      const k = P.clientWidth ? Math.round(P.scrollLeft / P.clientWidth) : 0;
      dots.forEach((dotEl, i) => dotEl.classList.toggle('on', i === k));
    };
    refit();
    S.reg ? flyView(boxView(S.reg.box)) : flyWorld();
    markDirty();
  }

  function checkPick(id) {
    const c = data.byId[id];
    if (!c) return;
    const P = $('body').querySelector('.pages');
    S.cur = id;
    head(`<span>答え</span><b>${E(c.name)}</b>`, `<span>首都</span>${E(c.capital)}`, E(feat(c, 6)) || '&nbsp;');
    $('body').querySelectorAll('.tile').forEach(t => t.setAttribute('aria-pressed', String(t.dataset.pick === id)));
    P.classList.add('dim');
    if (wide.matches) P.querySelector(`[data-pick="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
    else P.scrollTo({ left: Math.floor(S.ids.indexOf(id) / 8) * P.clientWidth, behavior: calm ? 'auto' : 'smooth' });
    topH = $('ans').offsetHeight;
    flyCountry(id);
    markDirty();
  }

  function next() {
    clearTimeout(S.tm);
    S.ans = null;
    if (S.n >= S.ids.length) return finish();
    const id = S.cur = S.ids[S.n++];
    if (S.w !== 'tap') {
      const l = regOf(id).ids
        .filter(x => x !== id)
        .map(x => [x, d3.geoDistance(pos(id), pos(x))])
        .sort((a, b) => a[1] - b[1])
        .slice(0, 11)
        .map(x => x[0]);
      S.opt = mix([id, ...mix(l).slice(0, 7)]);
    }
    paint();
  }

  function paint() {
    const id = S.cur, c = data.byId[id], a = S.ans, w = S.w;
    const cnt = `<em>${S.n}/${S.ids.length}</em>`;
    if (a) {
      head(
        a.ok ? `<b class="yes">正解</b><b>${E(c.name)}</b>${cnt}` : `<span>答え</span><b>${E(c.name)}</b>${cnt}`,
        `<span>首都</span>${E(c.capital)}`,
        a.ok ? '&nbsp;' : a.id ? `えらんだのは ${E((data.byId[a.id] || {}).name || data.nameOf[a.id] || '別の場所')}` : '&nbsp;'
      );
    } else {
      head(
        w === 'tap' ? `<b>${E(c.name)}</b>${cnt}` : `<b>赤い国はどれ?</b>${cnt}`,
        w === 'tap' ? 'どこにある? 地図をタップ' : w === 'flag' ? '国旗をえらんでください' : '国旗と国名からえらんでください',
        '&nbsp;'
      );
    }
    const hint = feat(c, 6);
    const f = a && !a.ok && hint ? `<p class="tip"><b>場所の覚え方</b>${E(hint)}</p>` : '';
    $('body').innerHTML = `<div class="quizbox">
      ${w === 'tap'
        ? `<div class="one">${flag(c, 'big')}${f}</div>`
        : `<div class="tiles pick${a ? ' dim' : ''}">${S.opt.map(i => tile(
            i,
            w === 'flag' && !a ? '' : `<small>${E(data.byId[i].name).replace(/・/g, '・<wbr>')}</small>`,
            a ? `disabled ${i === id ? 'aria-pressed="true"' : ''}` : ''
          )).join('')}</div>`}
      <div class="foot">${a ? '<button type="button" class="go" data-a="next">つぎへ</button>' : '<button type="button" data-a="skip">わからない</button>'}</div>
    </div>`;

    if (a && !a.ok && a.id && w !== 'tap') {
      $('body').querySelector(`[data-pick="${CSS.escape(a.id)}"]`)?.classList.add('miss');
    }
    if (!a) {
      refit();
      flyCountry(id, w === 'tap');
    }
    markDirty();
  }

  function answer(id) {
    if (S.ans) return;
    const ok = id === S.cur, d = today(), k = S.cur;
    const r = st.rec[k] || [0, 0, 0, 0, 0, 0];
    const n = [...r];
    n[4] = (r[4] || 0) + (ok ? 1 : 0);
    n[5] = (r[5] || 0) + 1;
    if (!ok) {
      n[0] = Math.max(0, r[0] - 1);
      n[1] = d + 1;
      S.bad.push(k);
    } else if (r[2] !== d) {
      n[0] = Math.min(5, r[0] + 1);
      n[1] = d + [1, 1, 2, 4, 8, 16][n[0]];
    }
    n[2] = d;
    n[3] = 0; // 予備スロット（既存データ互換のため維持）
    st.rec[k] = n;
    save(true);
    S.ans = { id, ok };
    paint();
    if (ok) {
      const s = S;
      S.tm = setTimeout(() => S === s && S.ans && next(), 1200);
    }
  }

  function finish() {
    S.cur = null;
    S.done = 1;
    const n = S.ids.length, b = S.bad;
    const p = n ? Math.round((n - b.length) / n * 100) : 0;
    head(`<b>正解率 ${p}%</b>`, `${n}か国のうち${n - b.length}か国に正解`, '&nbsp;');
    $('body').innerHTML = `<div class="quizbox">
      ${b.length
        ? `<p class="cap">間違えた国</p><div class="miss-list tiles">${b.map(id => tile(id, `<small>${E(data.byId[id].name).replace(/・/g, '・<wbr>')}</small>`)).join('')}</div>`
        : '<p class="allok">全部正解です!</p>'}
      <div class="duo">
        ${b.length
          ? '<button type="button" data-a="checkbad">確認</button><button type="button" class="go" data-a="again">間違えた国だけもう一度</button>'
          : '<button type="button" data-a="retry">もう一度</button><button type="button" class="go" data-a="quit">おわる</button>'}
      </div>
    </div>`;
    refit();
    S.reg ? flyView(boxView(S.reg.box)) : flyWorld();
    markDirty();
  }

  function quit() { endSession(); home(); flyWorld(); }
  const startQuiz = ids => begin({ ids: mix(ids), reg: REGIONS[pickR], w: way() });
  const startCheck = ids => begin({ ids, reg: REGIONS[pickR], check: 1 });
  const act = {
    more() { st.n++; st.day = today(); save(true); home(); $('body').scrollTop = 0; if (foc()) go('country', foc().item); },
    check() { startCheck(pickIds()); },
    go() { startQuiz(pickIds()); },
    quit,
    next() { next(); },
    skip() { answer(null); },
    checkbad() { startCheck([...S.bad]); },
    again() { startQuiz(S.bad); },
    retry() { startQuiz(S.ids); }
  };

  // 暗記地図ヘルパー
  const memoIds = () => !S ? (pickR === 9 ? due() : REGIONS[pickR].ids) : (S.cur && !S.reg ? regOf(S.cur).ids : S.reg ? S.reg.ids : S.ids);
  let memoSet = new Set();

  function memoColor(p) {
    const id = p.id, a = S && S.ans;
    if (!S) return memoSet.has(id) ? colors.pick : colors.mland;
    if (id === S.cur) {
      if (S.w !== 'tap' || a || S.done) return a && S.w === 'tap' ? colors.ok : colors.hot;
    }
    if (a && !a.ok && S.w === 'tap' && id === a.id) return colors.hot;
    if (S.done && S.bad.includes(id)) return colors.pick;
    return memoSet.has(id) ? colors.mland : colors.mout;
  }

  function memoLabels(at, cs) {
    const a = S && S.ans;
    if (!a || a.ok || S.w !== 'tap') return;
    for (const id of [S.cur, a.id]) {
      if (data.byId[id]) {
        const q = at(...pos(id));
        if (q) text(g, data.byId[id].name, q[0], q[1] - (smallAt(id, R) ? 24 : 0), { ...cs, size: 15, weight: 900, halo: '#fff', force: id === S.cur });
      }
    }
  }

  function memoOver(P) {
    if (!S) return;
    const a = S.ans, tapQ = S.w === 'tap' && !S.done;
    for (const id of tapQ ? memoIds() : S.cur ? [S.cur] : []) {
      if (!smallAt(id, R)) continue;
      const p = P(pos(id));
      if (!inView(p)) continue;
      const on = id === S.cur && (!tapQ || a);
      const bad = a && !a.ok && tapQ && id === a.id;
      const c = on ? (tapQ ? colors.ok : colors.hot) : bad ? colors.hot : colors.mline;
      o.beginPath();
      o.arc(p[0], p[1], on || bad ? 15 : 10, 0, Math.PI * 2);
      o.strokeStyle = '#fff';
      o.lineWidth = on || bad ? 7 : 5;
      o.stroke();
      o.strokeStyle = c;
      o.lineWidth = on || bad ? 4 : 2;
      o.stroke();
      if (on || bad) {
        o.beginPath();
        o.arc(p[0], p[1], 4, 0, Math.PI * 2);
        o.fillStyle = c;
        o.fill();
      }
    }
  }

  function countryAt(x, y) {
    const P = proj();
    const l = memoIds()
      .map(id => { const p = P(pos(id)); return p ? [id, Math.hypot(p[0] - x, p[1] - y)] : null; })
      .filter(Boolean)
      .sort((a, b) => a[1] - b[1]);
    const r = l.find(q => q[1] < 22 && smallAt(q[0], R));
    if (r) return r[0];
    const a = P.invert([x, y]);
    const p = a && Number.isFinite(a[0]) && find(data.world, a);
    if (p) return p.p.id;
    return l[0] && l[0][1] < 34 ? l[0][0] : null;
  }

  function memoTap(x, y) {
    const id = S ? countryAt(x, y) : (() => {
      const a = proj().invert([x, y]);
      const p = a && Number.isFinite(a[0]) && find(data.world, a);
      return p && p.p.id;
    })();
    if (!id) return;
    if (!S) {
      const r = regOf(id);
      if (r) { pickR = r.i; list(); markDirty(); }
      return;
    }
    if (S.check) {
      if (S.ids.includes(id)) checkPick(id);
    } else if (!S.done && S.w === 'tap' && !S.ans) {
      answer(id);
    }
  }

  // ---- ルーティング・画面遷移
  const LIST = {
    country: i => data.byId[i] || (data.world.find(p => p.p.id === i) || {}).p,
    city: i => data.cities[i],
    current: i => data.currents.find(c => c.id === i),
    site: i => data.sites.find(s => s.id === i),
    pref: i => data.pref.get(+i),
    sea: i => data.labels[i]
  };

  function open(t, id) {
    const h = `${t}-${id}`;
    if (location.hash === '#' + h) show(t, id);
    else location.hash = h;
  }

  function show(t, id, quiet) {
    if (t === 'memo') {
      pickR = clamp(+id || 0, 0, 8);
      history.replaceState(null, '', location.pathname + location.search);
      setMode('memo');
      return;
    }
    const item = LIST[t] && LIST[t](id);
    if (!item) return home();
    endSession();
    if (!sel) scroll[mode] = $('body').scrollTop;
    const m = {
      country: 'country',
      city: 'country',
      sea: (mode === 'japan' || mode === 'memo' || mode === 'today') ? 'country' : mode,
      current: 'current',
      site: 'site',
      pref: 'japan'
    }[t];
    if (m !== mode) { mode = m; nav(); }
    if (t === 'site' && !sites().includes(item)) filter.site = 'すべて';
    if (t === 'current') filter.current = 'すべて';

    sel = { t, id: String(id), item };
    $('find').hidden = $('chips').hidden = true;
    $('bar').hidden = false;
    $('body').innerHTML = VIEW[t === 'country' && !item.origin ? 'land' : t](item);
    $('body').scrollTop = 0;
    document.activeElement?.blur?.();
    setSnap('half');
    if (!quiet) go(t, item);
    markDirty();
  }

  function fit(rad) {
    const w = W - panel();
    const h = Math.max(80, H - viewBottom('half'));
    return Math.min(w, h) * 0.42 / Math.sin(clamp(rad, 0.004, 1.3));
  }

  function go(t, i) {
    const flyMerc = (x, y, r) => flyTo(x, y, flat ? r * Math.cos(y * D) : r);
    if (t === 'country') {
      const l = data.world.filter(p => p.p.id === i.id);
      const m = l.length ? l.reduce((a, b) => (b.r > a.r ? b : a)) : null;
      const rad = m ? m.r * 1.15 : 0.1;
      flyMerc(i.x, i.y, data.tiny.has(i.id) ? 800 : clamp(fit(rad), 0, 5000));
    } else if (t === 'city') {
      flyMerc(i[2], i[3], i[4] === 'JPN' ? 2600 : 1100);
    } else if (t === 'site') {
      flyMerc(i.x, i.y, i.c === 'JPN' ? 2600 : 1100);
    } else if (t === 'current' && i.id === 'acc' && flat) {
      flyMerc(0, -45, rmin() * 1.5);
    } else if (t === 'current') {
      if (!i.line || !i.line.length) return;
      const c = d3.geoCentroid({ type: 'MultiPoint', coordinates: i.line });
      const r = Math.max(...i.line.map(p => d3.geoDistance(c, p)));
      const mid = i.path[(i.path.length / 2) | 0] || c;
      flyMerc(r > 1.3 ? mid[0] : c[0], r > 1.3 ? mid[1] : c[1], fit(Math.max(r * 1.15, 0.16)));
    } else if (t === 'pref') {
      const l = data.jp.filter(p => p.p.id === i.id);
      const m = l.length ? l.reduce((a, b) => (b.n > a.n ? b : a)) : null;
      flyMerc(i.x, i.y, clamp(fit(m ? m.r * 1.8 : 0.04), 0, 7000));
    } else {
      flyMerc(i[1], i[2], [260, 420, 620, 900, 1200][i[3]] || 900);
    }
  }

  function home() {
    sel = null;
    endSession();
    list();
    $('body').scrollTop = scroll[mode] || 0;
    markDirty();
  }

  function nav() {
    $('nav').innerHTML = MODES.map(([k, n]) => `<button type="button" data-m="${k}" aria-current="${k === mode}">${svg(k)}${n}</button>`).join('');
    hoverOff();
    const f = mode === 'memo' || st.flat;
    $('shape').hidden = mode === 'memo';
    if (f !== flat) {
      flat = f;
      fly = null;
      if (data.ready) {
        R = clamp(R, rmin(), RMAX);
        lat = clamp(lat, -72, 80);
      }
      markDirty();
    }
  }

  function setMode(m) {
    const same = m === mode && !sel;
    mode = m;
    $('q').value = '';
    scroll[m] = 0;
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    home();
    nav();
    $('chips').scrollLeft = 0;
    if (same && m !== 'memo') {
      setSnap(snap === 'peek' ? 'half' : 'peek');
    } else if (m === 'today') {
      setSnap('half');
      if (foc()) go('country', foc().item);
    } else if (m === 'memo') {
      flyWorld();
    } else {
      setSnap('peek');
      if (m === 'japan') flyTo(137.2, 37.4, Math.min(W - panel(), 700) * 2.65);
      else if (R > 900 || m === 'current') flyTo(m === 'current' ? 150 : lon, m === 'current' ? 25 : clamp(lat, -40, 50), rmin() * 1.05);
    }
    markDirty();
  }

  function route() {
    const m = /^#(country|city|current|site|pref|sea|memo)-([\w-]+)$/.exec(location.hash);
    if (m) show(m[1], m[2]);
    else home();
  }

  function shape() {
    const b = $('shape');
    b.textContent = flat ? '地球儀' : '平面';
    b.title = flat ? '' : 'メルカトル図法';
    b.setAttribute('aria-label', flat ? '地球儀にする' : '平面の地図にする');
  }

  // ---- イベント委譲（クリック処理を1箇所に統合）
  addEventListener('hashchange', route);
  document.addEventListener('click', e => {
    const q = s => e.target.closest(s);
    let b;
    if (b = q('[data-go]')) {
      const m = /^(\w+)-(.*)$/.exec(b.dataset.go);
      if (m) open(m[1], m[2]);
      return;
    }
    if (b = q('[data-pick]')) {
      if (!S) return;
      const id = b.dataset.pick;
      if (S.check) {
        checkPick(id);
      } else if (S.done) {
        const c = data.byId[id];
        if (!c) return;
        S.cur = id;
        flyCountry(id);
        head(`<b>${E(c.name)}</b>`, `<span>首都</span>${E(c.capital)}`, E(feat(c, 6)) || '&nbsp;');
        markDirty();
      } else {
        answer(id);
      }
      return;
    }
    if (b = q('[data-reg]')) { pickR = +b.dataset.reg; list(); markDirty(); return; }
    if (b = q('[data-way]')) { st.way = b.dataset.way; save(true); list(); return; }
    if (b = q('[data-pg]')) {
      const P = $('body').querySelector('.pages');
      if (P) P.scrollBy({ left: +b.dataset.pg * P.clientWidth, behavior: calm ? 'auto' : 'smooth' });
      return;
    }
    if (b = q('[data-a]')) { act[b.dataset.a]?.(); }
  });

  $('nav').onclick = e => { const b = e.target.closest('button'); if (b) setMode(b.dataset.m); };
  $('back').onclick = () => { history.replaceState(null, '', location.pathname + location.search); home(); setSnap('half'); };
  $('see').onclick = () => setSnap('peek');
  $('chips').onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    filter[mode] = b.textContent;
    const x = $('chips').scrollLeft;
    list();
    $('chips').scrollLeft = x;
    $('body').scrollTop = 0;
    markDirty();
    if (snap === 'peek') setSnap('half');
    const C = { アジア: [100, 28], 中東: [45, 30], ヨーロッパ: [14, 50], アフリカ: [20, 2], 北アメリカ: [-95, 40], 南アメリカ: [-60, -18], オセアニア: [150, -22], 日本: [137, 36] }[b.textContent];
    if (C) flyTo(...C, b.textContent === '日本' ? 900 : { 中東: 560, ヨーロッパ: 480 }[b.textContent] || 260);
    if (mode === 'japan') {
      const l = data.prefs.filter(p => p.region === b.textContent);
      if (l.length) flyTo(d3.mean(l, p => p.x), d3.mean(l, p => p.y), b.textContent.startsWith('九州') ? 1500 : 2600);
      else flyTo(137.2, 37.4, 1000);
    }
  };
  $('q').oninput = () => { list(); $('body').scrollTop = 0; if (snap !== 'full') setSnap('full'); };
  $('q').onfocus = () => setSnap('full');
  $('q').onkeydown = e => {
    if (e.key === 'Enter' && !e.isComposing) {
      const b = $('body').querySelector('[data-go]');
      if (b && $('q').value.trim()) b.click();
    }
  };
  $('clear').onclick = () => { $('q').value = ''; list(); $('q').focus(); };
  $('zin').onclick = () => flyTo(lon, lat, R * 1.8, 250);
  $('zout').onclick = () => flyTo(lon, lat, R / 1.8, 250);
  $('shape').onclick = () => {
    flat = st.flat = !flat;
    save(true);
    lat = clamp(lat, flat ? -72 : -88, flat ? 80 : 88);
    R = clamp(flat && R < 400 ? rmin() * 1.9 : R, rmin(), RMAX);
    shape();
    markDirty();
  };

  // ---- 起動・データ読み込み
  const smooth = p => {
    const out = [];
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i - 1] || p[i], b = p[i], c = p[i + 1], d = p[i + 2] || c;
      for (let k = 0; k < 8; k++) {
        const t = k / 8;
        const f = j => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
        out.push([f(0), f(1)]);
      }
    }
    out.push(p[p.length - 1]);
    return out;
  };

  async function boot(saved) {
    const names = ['world', 'world-low', 'japan', 'lakes', 'rivers', 'countries', 'prefs', 'cities', 'currents', 'sites', 'labels'];
    let done = 0;
    const r = await Promise.all(names.map(async n => {
      const q = await fetch(`data/${n}.json`);
      if (!q.ok) throw Error(n);
      const j = await q.json();
      const loadEl = $('load');
      if (loadEl) loadEl.textContent = `地図を読みこんでいます… ${++done}/${names.length}`;
      return j;
    }));

    const T = (t, k) => topojson.feature(t, t.objects[k]);
    const w = T(r[0], 'countries');
    data = {
      world: parts(w),
      low: parts(T(r[1], 'countries')).filter(p => d3.geoArea({ type: 'Polygon', coordinates: p.g.coordinates }) < 2 * Math.PI),
      jp: parts(T(r[2], 'prefs')),
      lakes: parts(T(r[3], 'lakes')),
      rivers: parts(T(r[4], 'rivers')),
      countries: r[5],
      prefs: r[6],
      cities: r[7],
      currents: r[8],
      sites: r[9],
      labels: r[10]
    };

    data.countries.forEach((c, i) => { c.n = i; });
    data.cities.forEach((c, i) => { c._idx = i; });
    data.sites.forEach((s, i) => { s.n = i; });
    data.flagRows = Math.ceil(data.countries.length / 15);
    data.byId = Object.fromEntries(data.countries.map(c => [c.id, c]));
    data.pref = new Map(data.prefs.map(p => [p.id, p]));
    data.names = w.features.map(f => f.properties).sort((a, b) => (a.id !== 'JPN') - (b.id !== 'JPN') || a.r - b.r);
    data.nameOf = Object.fromEntries(data.names.map(p => [p.id, p.name]));
    data.caps = data.cities.filter(c => c[7] === 1);

    // フィーチャー単位でポリゴンを O(P) でグルーピング
    const byFeat = new Map();
    for (const p of data.world) {
      let arr = byFeat.get(p.f);
      if (!arr) byFeat.set(p.f, arr = []);
      arr.push(p);
    }
    data.main = {};
    data.mr = {};
    data.tiny = new Set();
    for (const f of w.features) {
      if (!f.geometry) continue;
      const list = byFeat.get(f);
      if (!list || !list.length) continue;
      const largest = list.reduce((a, b) => (b.r > a.r ? b : a));
      data.main[f.properties.id] = d3.geoBounds(largest.g);
      data.mr[f.properties.id] = largest.r;
      if (largest.r < 0.004) data.tiny.add(f.properties.id);
    }

    for (const c of data.currents) {
      c.line = smooth(c.path);
      const a = c.path[0], b = c.path[c.path.length - 1];
      c.turn = c.id === 'acc' ? 90 : Math.round(Math.atan2((b[0] - a[0]) * Math.cos((a[1] + b[1]) / 2 * D), b[1] - a[1]) / D);
    }

    const ix = (t, i, k, weight) => {
      k = k.filter(Boolean).map(hira);
      return { t, i, k, l: k.map(loose), w: weight };
    };
    data.index = [
      ...data.countries.map(c => ix('country', c, [c.name, c.official, c.en], 8)),
      ...data.cities.map(c => ix('city', c, [c[0], c[1]], c[7] === 1 ? 7 : Math.max(0, 5 - c[6]))),
      ...data.currents.map(c => ix('current', c, [c.name], 6)),
      ...data.sites.map(s => ix('site', s, [s.name, s.official], 6)),
      ...data.prefs.map(p => ix('pref', p, [p.name, ...p.spots], 8)),
      ...data.labels.filter((l, i, a) => a.findIndex(x => x[0] === l[0]) === i).map(l => ix('sea', l, [l[0]], 5))
    ];

    $('load')?.remove();
    if (data.sites.some(s => s.img)) {
      const im = new Image();
      im.onload = () => { sprite = im; markDirty(); };
      im.src = 'img/sites.webp';
    }

    learnBoot();
    data.ready = true;
    resize();
    R = rmin() * 1.08;
    nav();
    shape();

    if (saved && saved.mode) {
      ({ mode, filter, lon, lat, R } = saved);
      nav();
      shape();
      $('q').value = saved.q || '';
    }
    if (location.hash) {
      route();
    } else {
      home();
      if (saved && saved.snap) setSnap(saved.snap === 'fit' ? 'half' : saved.snap);
      else if (mode === 'today') {
        setSnap('half');
        [offX, offY] = target();
        if (foc()) go('country', foc().item);
      }
    }
    markDirty();
    cloud();
  }

  readColors();
  new MutationObserver(readColors).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  matchMedia('(prefers-color-scheme:dark)').addEventListener('change', readColors);
  addEventListener('resize', resize);
  wide.addEventListener('change', () => { if (S && S.check) paintCheck(); });
  for (const n of ['resize', 'scroll']) window.visualViewport?.addEventListener(n, () => { if (snap !== 'fit') setSnap(snap); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { last = 0; schedule(); }
  });
  document.fonts?.addEventListener('loadingdone', markDirty);
  document.fonts?.ready?.then(markDirty);

  const hot = window.claude?.hot;
  hot?.snapshot?.(() => ({ mode, filter, flat, lon, lat, R, snap, q: $('q').value }));
  const go2 = d => boot(d || {}).catch(e => {
    console.error(e);
    const loadEl = $('load');
    if (loadEl) loadEl.textContent = '地図を読みこめませんでした。通信を確かめて、ページを開き直してください。';
  });
  hot?.ready ? hot.ready(go2) : go2(hot?.data);
}
