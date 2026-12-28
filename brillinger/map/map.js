/* Family journeys map (Atlas with play, trails and speed), for the family archive site.
   Data: data.json "events" and "places" from site/derive_events.py. Basemap: Natural Earth (map/*.json).
   Every pin is one record (or one fact from the tree's own details, said so in the panel).
   Living people never appear: derive_events.py leaves them out. */
(function () {
  let W = 1000, H = 620;   // set to the box's own size in pixels when the map starts, so text is never shrunk
  const CDN = ['https://cdnjs.cloudflare.com/ajax/libs/d3/7.8.5/d3.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/topojson/3.0.2/topojson.min.js'];
  const KIND = {birth: 'birth', baptism: 'birth', marriage: 'marriage', census: 'residence', residence: 'residence', migration: 'voyage',
    military: 'record', probate: 'record', news: 'record', record: 'record', death: 'death', burial: 'burial'};
  const KINDWORD = {birth: 'Birth or baptism', marriage: 'Marriage', residence: 'Census, land or tax', voyage: 'Arrival or oath', record: 'Other record (will, draft card, news)', death: 'Death', burial: 'Burial or grave'};
  const TYPEWORD = {birth: 'Birth', baptism: 'Baptism', marriage: 'Marriage', census: 'Census', residence: 'Land, tax or directory', migration: 'Arrival or oath',
    military: 'Military record', probate: 'Will or estate', news: 'Newspaper', record: 'Record', death: 'Death', burial: 'Burial'};
  const PREC = {site: 'Exact spot', town: 'Town', county: 'Township or county only', region: 'Known only to the state, province or county', country: 'Known only to the country'};
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let libs, BM, WD, LB;

  function load(src) { return new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); }
  function ready() {
    return libs = libs || (async () => {
      if (!window.d3) await load(CDN[0]);
      if (!window.topojson) await load(CDN[1]);
      [BM, WD, LB] = await Promise.all(['map/basemap.topo.json', 'map/world.topo.json', 'map/labels.json'].map(u => window.__FILES && window.__FILES[u] ? Promise.resolve(window.__FILES[u]) : fetch(u).then(r => r.json())));
    })();
  }

  function glyph(t, r) {
    switch (t) {
      case 'birth': return `M${-r},0a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0`;
      case 'marriage': { const a = r * .75, o = r * .45; return `M${-o - a},0a${a},${a} 0 1,0 ${2 * a},0a${a},${a} 0 1,0 ${-2 * a},0M${o - a},0a${a},${a} 0 1,0 ${2 * a},0a${a},${a} 0 1,0 ${-2 * a},0`; }
      case 'residence': { const a = r * .85; return `M${-a},${-a}h${2 * a}v${2 * a}h${-2 * a}z`; }
      case 'voyage': return `M${-r},${r * .6}L0,${-r}L${r},${r * .6}L0,${r * .15}z`;
      case 'record': { const a = r * .8; return `M${-a},${-r}h${a * 1.2}l${a * .8},${a * .8}v${2 * r - a * .8}h${-2 * a}z`; }
      case 'death': return `M0,${-r}L${r},0L0,${r}L${-r},0z`;
      case 'burial': { const a = r * .8; return `M${-a},${r}v${-r * 1.1}a${a},${a} 0 0,1 ${2 * a},0v${r * 1.1}z`; }
    }
  }
  const STRENGTH = ['possible', 'probable', 'family', 'proven'];
  const weakest = a => a.slice().sort((x, y) => STRENGTH.indexOf(x) - STRENGTH.indexOf(y))[0];

  /* ---------- page ---------- */
  function html(c) {
    const s = c.summary;
    return `<h1>Where the family lived</h1>
    <p class="lede" style="max-width:62ch;margin-bottom:10px">Every pin is a birth, a census, a marriage or a grave, placed where it happened. Press Play to watch the family move.</p>
    <div class="mapfirst"><div class="maptop" id="m-lines" role="group" aria-label="Family lines shown"></div>
    <div class="mapctl">
      <button class="btn" id="m-play" type="button">Play</button>
      <div class="yrs"><label class="yrl" for="m-year">Up to <b id="m-yl"></b></label><input type="range" id="m-year" step="1"></div>
      <label>Go to <select id="m-fly"></select></label>
    </div>
    <div class="mapgrid"><div class="mapbox" id="m-map"><div class="muted" style="padding:30px">Drawing the map…</div></div>
    <aside class="mapside" id="m-side" aria-live="polite"></aside></div></div>
    <details class="mapopt"><summary>Map options</summary>
      <label><input type="checkbox" id="m-trails" checked> Show journeys between places</label>
      <label><input type="checkbox" id="m-alive" checked> Show who was alive in the year you pick</label>
      <label><input type="checkbox" id="m-win"> Show only the 25 years before that year</label>
      <label><input type="checkbox" id="m-graves"> Show graves only</label>
      <div class="mapctl" style="margin:4px 0"><span>Play speed</span><div class="mseg" role="group" aria-label="Play speed">${[['.5', '½×'], ['1', '1×'], ['3', '3×'], ['8', '8×']].map(([v, l]) => `<button type="button" data-s="${v}" aria-pressed="${v === '1'}">${l}</button>`).join('')}</div></div>
    </details>
    <h2 style="margin-top:28px">Lifelines</h2>
    <p class="muted small" style="max-width:62ch">One bar for each person, from birth to death. A tap follows that person on the map; tap again to let go.</p>
    <div class="maptl" id="m-tl"></div>
    <details class="mapnote"><summary>Sizes on this map are true</summary><p>Most web maps use Mercator, which stretches land near the poles: Greenland looks as big as Africa, which is 14 times larger. This map uses an equal-area projection fitted to this family's own places (Albers conic, or Equal Earth when a family spans the world), so every country is shown at its true size. The small world map in the corner shows where you are.</p></details>
    ${c.family ? '' : `<p class="muted small" style="margin-top:14px">${s}</p>`}`;
  }

  // one entry per person per placed event; estate records marked sensitive are held back
  function itemsOf(c) {
    const out = [];
    for (const e of c.events) {
      if (!e.place || e.sensitive || !c.places[e.place]) continue;
      for (const pid of e.people) if (c.P[pid]) out.push({e, pid, q: c.quarterOf(pid), st: c.st(c.P[pid]), k: KIND[e.type] || 'record', y: e.year, pl: e.place});
    }
    return out;
  }
  function mount(el, c) {
    const ev = c.events, its = itemsOf(c), rec = ev.filter(e => e.basis === 'record' && e.place && !e.sensitive).length;
    const nopl = ev.filter(e => !e.place).length, sens = ev.filter(e => e.sensitive).length;
    c.summary = `${its.length} pins for ${new Set(its.map(i => i.pid)).size} people at ${new Set(its.map(i => i.pl)).size} places. ${rec} come straight from a record; the rest come from the tree's own details and say so when you tap them. ${nopl} dated entries have no place yet and are not shown.${sens ? ` ${sens} estate ${sens === 1 ? 'record' : 'records'} listing enslaved people ${sens === 1 ? 'is' : 'are'} not pinned until the family decides how they should be shown.` : ''} Living people never appear. Coordinates come from GeoNames or were placed by hand; each place says which when you tap it.`;
    el.innerHTML = html(c);
    ready().then(() => start(el, c)).catch(e => { el.querySelector('#m-map').innerHTML = '<p class="muted" style="padding:30px">The map could not be drawn here.</p>'; console.error(e); });
  }

  function start(el, c) {
    const {P, esc, hid, first, R, sicon, quarterOf, colorOf, relShort, LINES} = c;
    const places = c.places, items = itemsOf(c);
    const bx0 = el.querySelector('#m-map'); W = Math.max(300, Math.round(bx0.clientWidth)); H = Math.round(W < 600 ? Math.min(460, innerHeight * .6) : Math.max(420, Math.min(W * .68, innerHeight - 326)));
    const small = W < 600;
    const years = items.map(i => i.y).filter(Boolean);
    const Y0 = Math.min(...years), Y1 = Math.max(...years, new Date().getFullYear());
    const S = {year: Y1, win: false, graves: false, trails: true, alive: true, speed: 1, timer: null, sel: null, focus: c.focus || null,
      lines: new Set(['0', '1', '2', '3', 'o'])};
    const yearIn = el.querySelector('#m-year');
    yearIn.min = Math.floor(Y0 / 5) * 5; yearIn.max = Y1; yearIn.value = Y1;
    el.querySelector('#m-yl').textContent = Y1;

    /* projection: equal area, fitted to this tree's own places */
    const pts = [...new Set(items.map(i => i.pl))].map(k => [places[k].lon, places[k].lat]);
    const [lo0, lo1] = d3.extent(pts, p => p[0]), [la0, la1] = d3.extent(pts, p => p[1]);
    const proj = (lo1 - lo0 > 200 || la0 * la1 < 0 || la1 - la0 > 70) ? d3.geoEqualEarth().rotate([-(lo0 + lo1) / 2, 0])
      : d3.geoConicEqualArea().parallels([la0 + (la1 - la0) / 6, la1 - (la1 - la0) / 6]).rotate([-(lo0 + lo1) / 2, 0]);
    proj.fitExtent(small ? [[26, 60], [W - 30, H - 60]] : [[60, 50], [W - 110, H - 60]], {type: 'MultiPoint', coordinates: pts});
    const path = d3.geoPath(proj);
    const pxy = k => proj([places[k].lon, places[k].lat]);

    /* basemap */
    const box = el.querySelector('#m-map'); box.innerHTML = '';
    const svg = d3.select(box).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', 'Map of the places in the family records');
    const defs = svg.append('defs');
    defs.append('pattern').attr('id', 'm-gr').attr('patternUnits', 'userSpaceOnUse').attr('width', 96).attr('height', 96)
      .append('image').attr('href', 'map/grain.png').attr('width', 96).attr('height', 96);
    const land = topojson.feature(BM, BM.objects.land);
    defs.append('clipPath').attr('id', 'm-cl').append('path').datum(land).attr('d', path);
    const g = svg.append('g');
    const lay = n => topojson.feature(BM, BM.objects[n]);
    const ns = s => s.attr('vector-effect', 'non-scaling-stroke');
    g.append('rect').attr('x', -5e3).attr('y', -5e3).attr('width', 1e4).attr('height', 1e4).attr('fill', 'var(--m-sea)');
    ns(g.append('path').datum(d3.geoGraticule().step([5, 5])()).attr('d', path).attr('fill', 'none').attr('stroke', 'var(--m-grat)').attr('stroke-width', .6));
    [[16, .10], [10, .16], [5, .28], [2.2, .5]].forEach(([w, o]) => ns(g.append('path').datum(land).attr('d', path).attr('fill', 'none').attr('stroke', 'var(--m-wl)').attr('stroke-opacity', o).attr('stroke-width', w).attr('stroke-linejoin', 'round')));
    g.append('path').datum(land).attr('d', path).attr('fill', 'var(--m-land)');
    ns(g.append('path').datum(land).attr('d', path).attr('clip-path', 'url(#m-cl)').attr('fill', 'none').attr('stroke', 'var(--m-shore)').attr('stroke-width', 14).attr('stroke-opacity', .55));
    ns(g.append('path').datum(lay('states')).attr('d', path).attr('fill', 'none').attr('stroke', 'var(--m-state)').attr('stroke-width', .8));
    ns(g.append('path').datum(lay('borders')).attr('d', path).attr('fill', 'none').attr('stroke', 'var(--m-border)').attr('stroke-width', 1.3).attr('stroke-dasharray', '5 2 1 2'));
    ns(g.append('path').datum(lay('rivers')).attr('d', path).attr('fill', 'none').attr('stroke', 'var(--m-river)').attr('stroke-width', .9));
    const lakes = lay('lakes');
    ns(g.append('path').datum(lakes).attr('d', path).attr('fill', 'none').attr('stroke', 'var(--m-wl)').attr('stroke-opacity', .35).attr('stroke-width', 4));
    ns(g.append('path').datum(lakes).attr('d', path).attr('fill', 'var(--m-sea)').attr('stroke', 'var(--m-edge)').attr('stroke-width', .7));
    ns(g.append('path').datum(land).attr('d', path).attr('fill', 'none').attr('stroke', 'var(--m-edge)').attr('stroke-width', .9));
    const ctx = svg.append('g').attr('pointer-events', 'none');
    svg.append('rect').attr('width', W).attr('height', H).attr('fill', 'url(#m-gr)').attr('opacity', .5).attr('pointer-events', 'none').style('mix-blend-mode', 'multiply');
    const flows = svg.append('g'), marks = svg.append('g'), dots = svg.append('g'), labels = svg.append('g').attr('pointer-events', 'none');
    const scale = svg.append('g').attr('pointer-events', 'none');
    const bigyear = d3.select(box).append('div').attr('class', 'bigyear');
    // world inset, Equal Earth, with the current view framed
    const iw = 150, ih = 80, inset = svg.append('g').attr('display', small ? 'none' : null).attr('transform', `translate(14,${H - ih - 14})`).attr('pointer-events', 'none');
    const ip = d3.geoEqualEarth().fitExtent([[4, 4], [iw - 4, ih - 4]], {type: 'Sphere'}), ipath = d3.geoPath(ip);
    inset.append('rect').attr('width', iw).attr('height', ih).attr('rx', 6).attr('fill', 'var(--panel)').attr('stroke', 'var(--line)');
    inset.append('path').datum({type: 'Sphere'}).attr('d', ipath).attr('fill', 'var(--m-sea)');
    inset.append('path').datum(topojson.feature(WD, WD.objects.ne_110m_land)).attr('d', ipath).attr('fill', 'var(--m-edge)');
    const ifr = inset.append('path').attr('fill', 'var(--green)').attr('fill-opacity', .2).attr('stroke', 'var(--green)').attr('stroke-width', 1.5);
    const idot = inset.append('circle').attr('r', 3.5).attr('fill', 'var(--green)');
    inset.append('text').attr('x', iw - 6).attr('y', ih - 6).attr('text-anchor', 'end').attr('font-size', 10).attr('fill', 'var(--soft)').text('');

    let t = d3.zoomIdentity;
    const hint = d3.select(box).append('div').attr('class', 'maphint').text('Use ctrl + scroll (or pinch) to zoom');
    let ht;
    let occ = [];   // the space pins and their names take up; country and sea names keep clear of it
    function base() {
      const k = t.k; ctx.selectAll('*').remove(); const placed = occ.slice();
      const fits = (x, y, w, h) => { const b = [x - w / 2, y - h, x + w / 2, y + 4]; if (b[0] < 4 || b[2] > W - 4 || b[1] < 4 || b[3] > H - 4) return false; if (placed.some(q => !(b[2] < q[0] || b[0] > q[2] || b[3] < q[1] || b[1] > q[3]))) return false; placed.push(b); return true; };
      const lv = Math.log2(k);
      LB.forEach(([type, name, lon, lat, rank]) => { const p = proj([lon, lat]); if (!p) return; const [x, y] = t.apply(p);
        if (type === 'sea') { if (rank > 1 + lv) return; const fs = rank === 0 ? 20 : rank <= 2 ? 14 : 12; if (!fits(x, y, name.length * fs * .55, fs)) return;
          ctx.append('text').attr('x', x).attr('y', y).attr('text-anchor', 'middle').attr('font-size', fs).attr('font-style', 'italic').attr('letter-spacing', rank === 0 ? 3 : 1).attr('fill', 'var(--m-sealab)').text(name); }
        else if (type === 'rgn') { if (rank > 1.5 + lv) return; if (!fits(x, y, name.length * 8, 14)) return;
          ctx.append('text').attr('x', x).attr('y', y).attr('text-anchor', 'middle').attr('font-size', 13).attr('font-style', 'italic').attr('letter-spacing', 1).attr('fill', 'var(--m-brown)').attr('opacity', .85).text(name); }
        else if (type === 'city') { if (k < 2.5 || rank > lv) return; if (!fits(x + 4 + name.length * 3.3, y, name.length * 6.6 + 8, 12)) return;
          ctx.append('circle').attr('cx', x).attr('cy', y).attr('r', 2).attr('fill', 'none').attr('stroke', 'var(--soft)');
          ctx.append('text').attr('x', x + 5).attr('y', y + 4).attr('font-size', 13).attr('fill', 'var(--soft)').text(name); } });
      const ce = proj.invert(t.invert([W / 2, H / 2])), c2 = proj.invert(t.invert([W / 2 + 100, H / 2]));
      const kmPer100 = d3.geoDistance(ce, c2) * 6371, nice = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000];
      const km = nice.filter(v => v <= kmPer100 * 1.4).pop() || 1, w = km / kmPer100 * 100;
      scale.selectAll('*').remove(); const sx = W - w - 70, sy = H - 18;
      scale.append('rect').attr('x', sx - 6).attr('y', sy - 18).attr('width', w + 60).attr('height', 26).attr('rx', 4).attr('fill', 'var(--panel)').attr('opacity', .85);
      scale.append('path').attr('d', `M${sx},${sy - 4}v5h${w}v-5`).attr('fill', 'none').attr('stroke', 'var(--ink)').attr('stroke-width', 1.5);
      scale.append('text').attr('x', sx + w + 6).attr('y', sy + 1).attr('font-size', 13).attr('font-weight', 700).attr('fill', 'var(--ink)').text(km >= 1000 ? (km / 1000) + ',000 km' : km + ' km');
      const ring = [[0, 0], [W, 0], [W, H], [0, H]].flatMap(([a, b], i, arr) => { const n = arr[(i + 1) % 4]; return d3.range(0, 1, .25).map(s => proj.invert(t.invert([a + (n[0] - a) * s, b + (n[1] - b) * s]))); }).filter(Boolean);
      ring.push(ring[0]); let poly = {type: 'Polygon', coordinates: [ring]};
      if (d3.geoArea(poly) > 2 * Math.PI) poly = {type: 'Polygon', coordinates: [ring.slice().reverse()]};
      ifr.attr('d', ipath(poly)); const cp = ip(ce); if (cp) idot.attr('cx', cp[0]).attr('cy', cp[1]);
    }
    const zoom = d3.zoom().scaleExtent([.35, 600]).translateExtent([[-2500, -1500], [W + 2500, H + 1500]])
      .filter(e => { if (e.type === 'wheel' && !(e.ctrlKey || e.metaKey)) { hint.classed('on', true); clearTimeout(ht); ht = setTimeout(() => hint.classed('on', false), 1200); return false; } return !e.button; })
      .on('zoom', e => { t = e.transform; g.attr('transform', t); draw(); base(); });
    svg.call(zoom);   // double-click or double-tap zooms in there
    const zu = d3.select(box).append('div').attr('class', 'mapzoom');
    zu.append('button').attr('type', 'button').attr('aria-label', 'Zoom in').text('+').on('click', () => svg.transition().duration(400).call(zoom.scaleBy, 2.5));
    zu.append('button').attr('type', 'button').attr('aria-label', 'Zoom out').text('−').on('click', () => svg.transition().duration(400).call(zoom.scaleBy, .4));
    zu.append('button').attr('type', 'button').attr('aria-label', 'Whole map').attr('title', 'Whole map').text('⤢').on('click', () => fly(null));
    function fly(keys, ms = 900) {
      if (!keys || !keys.length) { svg.transition().duration(reduce ? 0 : 700).call(zoom.transform, d3.zoomIdentity); return; }
      const ps = keys.map(pxy), [x0, x1] = d3.extent(ps, p => p[0]), [y0, y1] = d3.extent(ps, p => p[1]);
      const pr = keys.map(k => places[k].precision);
      const maxK = pr.includes('country') || pr.includes('region') ? 4 : pr.includes('county') ? 30 : 60;
      const k = Math.min(maxK, .8 / Math.max((x1 - x0 + 1) / W, (y1 - y0 + 1) / H));
      svg.transition().duration(reduce ? 0 : ms).call(zoom.transform, d3.zoomIdentity.translate(W / 2, H / 2).scale(Math.max(1, k)).translate(-(x0 + x1) / 2, -(y0 + y1) / 2));
    }

    /* journeys: one person's moves, and each parent to their child's birthplace */
    const byP = d3.group(items, i => i.pid);
    const segs = [], lives = [];
    const ord = k => ['birth', 'residence', 'voyage', 'marriage', 'record', 'death', 'burial'].indexOf(k);
    for (const [pid, its] of byP) {
      const s = its.filter(i => i.y).sort((a, b) => a.y - b.y || ord(a.k) - ord(b.k));
      if (!s.length) continue;
      for (let i = 1; i < s.length; i++) if (s[i].pl !== s[i - 1].pl) segs.push({pid, q: s[i].q, a: s[i - 1].pl, b: s[i].pl, y0: s[i - 1].y, y1: s[i].y, kind: 'life'});
      const p = P[pid], by = +((p.born || '').match(/\d{4}/) || [])[0] || s[0].y, dy = +((p.died || '').match(/\d{4}/) || [])[0] || s.at(-1).y;
      lives.push({pid, q: s[0].q, st: s[0].st, y0: Math.min(by, s[0].y), y1: Math.max(dy, s.at(-1).y), its: s});
    }
    for (const [pid] of byP) {
      for (const kid of c.childrenOf(pid)) {
        const kb = (byP.get(kid) || []).filter(i => i.k === 'birth' && i.y).sort((a, b) => a.y - b.y)[0]; if (!kb) continue;
        const before = (byP.get(pid) || []).filter(i => i.y && i.y <= kb.y).sort((a, b) => b.y - a.y)[0];
        if (before && before.pl !== kb.pl) segs.push({pid, q: before.q, a: before.pl, b: kb.pl, y0: before.y, y1: kb.y, kind: 'gen'});
      }
    }
    const cnt = d3.rollup(segs, v => v.length, s => [s.a, s.b].sort().join('|'));
    segs.forEach(s => s.w = cnt.get([s.a, s.b].sort().join('|')));
    const lineOrder = q => q === undefined ? 9 : +q;
    lives.sort((a, b) => lineOrder(a.q) - lineOrder(b.q) || a.y0 - b.y0);

    /* filters */
    const lineKey = q => q === undefined ? 'o' : String(q);
    const showItem = i => S.lines.has(lineKey(i.q)) && (!S.focus || i.pid === S.focus);
    const visItems = () => items.filter(i => showItem(i) && (i.y ? i.y <= S.year && (!S.win || i.y > S.year - 25) : S.year >= Y1) && (!S.graves || i.k === 'burial'));
    function curve(a, b, bend) { const dx = b[0] - a[0], dy = b[1] - a[1]; return `M${a[0]},${a[1]}Q${(a[0] + b[0]) / 2 - dy * bend},${(a[1] + b[1]) / 2 + dx * bend} ${b[0]},${b[1]}`; }

    function draw() {
      const k = t.k, vis = visItems(), by = d3.group(vis, i => i.pl);
      bigyear.text(S.year < Y1 || S.timer ? S.year : '');
      // trails
      const vs = S.trails && !S.graves ? segs.filter(s => s.y1 <= S.year && (!S.win || s.y1 > S.year - 25) && S.lines.has(lineKey(s.q)) && (!S.focus || s.pid === S.focus)) : [];
      flows.selectAll('path.tr').data(vs, s => s.pid + s.a + s.b + s.kind + s.y1).join('path').attr('class', 'tr')
        .attr('d', s => curve(t.apply(pxy(s.a)), t.apply(pxy(s.b)), s.kind === 'gen' ? -.18 : .22))
        .attr('fill', 'none').attr('stroke', s => colorOf(s.q)).attr('stroke-linecap', 'round')
        .attr('stroke-width', s => Math.min(7, 1.2 + s.w * .9)).attr('stroke-dasharray', s => s.kind === 'gen' ? '5 4' : null)
        .attr('stroke-opacity', s => S.focus ? .95 : Math.max(.2, 1 - (S.year - s.y1) / 60));
      // place pins: rough places (state, country) as halos, the rest as pies of line colours, nearby pins clustered
      const rows = [...by].map(([pl, its]) => { const [x, y] = t.apply(pxy(pl)); return {pl, its, x, y, prec: places[pl].precision, name: places[pl].name, grave: its.every(i => i.k === 'burial')}; });
      const halo = rows.filter(r => r.prec === 'region' || r.prec === 'country'), pins = rows.filter(r => !halo.includes(r)).sort((a, b) => b.its.length - a.its.length);
      flows.selectAll('circle.halo').data(halo, d => d.pl).join('circle').attr('class', 'halo').attr('cx', d => d.x).attr('cy', d => d.y).attr('r', Math.min(70, 26 * Math.sqrt(k)))
        .attr('fill', d => colorOf(d.its[0].q)).attr('fill-opacity', .14).attr('stroke', d => colorOf(d.its[0].q)).attr('stroke-dasharray', '3 3').attr('stroke-opacity', .6)
        .style('cursor', 'pointer').on('click', (e, d) => { S.sel = d.pl; side(d.pl, d.its); });
      const cl = []; pins.forEach(d => { const q = cl.find(q => Math.hypot(q.x - d.x, q.y - d.y) < 18); if (q) { q.mem.push(d); q.its = q.its.concat(d.its); } else cl.push({...d, mem: [d]}); });
      cl.forEach(q => { if (q.mem.length > 1) { q.pl = 'cl:' + q.mem.map(d => d.pl).join(','); q.grave = false; q.prec = 'town'; } });
      marks.selectAll('g.pin').data(cl, d => d.pl).join('g').attr('class', 'pin').style('cursor', 'pointer')
        .attr('transform', d => `translate(${d.x},${d.y})`).attr('tabindex', 0).attr('role', 'button')
        .attr('aria-label', d => d.mem.length > 1 ? `${d.mem.length} places, ${d.its.length} records: tap to zoom in` : `${d.name}: ${d.its.length} records`)
        .each(function (d) {
          const gg = d3.select(this); gg.selectAll('*').remove();
          const n = d.its.length, r = d.r0 = Math.min(18, 5 + Math.sqrt(n) * 3) * (d.prec === 'county' ? 1.15 : 1);
          const qs = d3.rollup(d.its, v => v.length, i => lineKey(i.q));
          if (d.grave) {
            const st = weakest(d.its.map(i => i.st)), cols = [...qs.keys()];
            cols.forEach((q, j) => { gg.append('path').attr('d', glyph('burial', r * .9)).attr('transform', `translate(${(j - (cols.length - 1) / 2) * r * .9},0)`)
              .attr('fill', st === 'possible' ? 'none' : colorOf(q === 'o' ? undefined : q)).attr('fill-opacity', st === 'probable' ? .5 : 1)
              .attr('stroke', st === 'family' ? 'var(--s-family)' : 'var(--bg)').attr('stroke-width', st === 'family' ? 2.4 : 1.2); });
          } else {
            if (d.prec === 'county') gg.append('circle').attr('r', r + 5).attr('fill', 'none').attr('stroke', 'var(--ink)').attr('stroke-opacity', .35).attr('stroke-dasharray', '2 2');
            const arc = d3.arc().innerRadius(0).outerRadius(r);
            d3.pie().sort(null).value(v => v[1])([...qs]).forEach(s => gg.append('path').attr('d', arc(s)).attr('fill', colorOf(s.data[0] === 'o' ? undefined : s.data[0])).attr('stroke', 'var(--bg)').attr('stroke-width', 1));
            if (d.its.filter(i => i.st !== 'proven').length / n > .5) gg.append('circle').attr('r', r * (n > 1 && r >= 10 ? .66 : .45)).attr('fill', 'var(--bg)').attr('fill-opacity', .8);
          }
          if (d.mem.length > 1) gg.append('circle').attr('r', r + 3.5).attr('fill', 'none').attr('stroke', 'var(--ink)').attr('stroke-width', 1.6);
          if (S.sel && (S.sel === d.pl || d.mem.some(m => m.pl === S.sel))) gg.append('circle').attr('r', r + 6).attr('fill', 'none').attr('stroke', 'var(--green)').attr('stroke-width', 2.5);
          if (n > 1 && !d.grave) { const pale = d.its.filter(i => i.st !== 'proven').length / n > .5; if (r >= 10) gg.append('text').attr('dy', '.35em').attr('text-anchor', 'middle').attr('font-size', n > 99 ? 11.5 : 13).attr('font-weight', 700).attr('fill', pale ? 'var(--ink)' : '#fff').attr('paint-order', 'stroke').attr('stroke', pale ? 'none' : 'rgba(0,0,0,.6)').attr('stroke-width', 3).attr('stroke-linejoin', 'round').text(n); }
        })
        .on('click', (e, d) => { if (d.mem.length > 1) { fly(d.mem.map(m => m.pl)); return; } S.sel = d.pl; side(d.pl, d.its); draw(); })
        .on('keydown', function (e, d) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.dispatchEvent(new MouseEvent('click')); } });
      // who was alive that year, at the last place a record puts them
      const al = S.alive && !S.graves && (S.year < Y1 || S.timer) ? lives.filter(l => l.y0 <= S.year && l.y1 >= S.year && S.lines.has(lineKey(l.q)) && (!S.focus || l.pid === S.focus))
        .map(l => ({l, i: l.its.filter(i => i.y <= S.year).pop() || l.its[0]})) : [];
      const jit = new Map(), off = d => { const n = jit.get(d.i.pl) || 0; jit.set(d.i.pl, n + 1); const a = n * 2.4, r = n ? 4 + n * 1.3 : 0; return [Math.cos(a) * r, Math.sin(a) * r]; };
      dots.selectAll('circle').data(al, d => d.l.pid).join(en => en.append('circle').attr('r', 0).call(s => s.transition().duration(reduce ? 0 : 400).attr('r', 5.5)))
        .each(function (d) { const [x, y] = t.apply(pxy(d.i.pl)), o = off(d); d3.select(this).attr('cx', x + o[0]).attr('cy', y + o[1]); })
        .attr('fill', d => colorOf(d.l.q)).attr('fill-opacity', d => d.l.st === 'probable' ? .55 : d.l.st === 'possible' ? .2 : 1)
        .attr('stroke', d => d.l.st === 'family' ? 'var(--s-family)' : 'var(--bg)').attr('stroke-width', d => d.l.st === 'family' ? 2.4 : 1.5)
        .style('cursor', 'pointer').on('click', (e, d) => follow(d.l.pid)).selectAll('title').data(d => [d]).join('title').text(d => `${P[d.l.pid].name}, ${places[d.i.pl].name}, ${d.i.y}`);
      // labels, with simple collision
      labels.selectAll('*').remove(); const placed = cl.map(d => [d.x - d.r0 - 4, d.y - d.r0 - 4, d.x + d.r0 + 4, d.y + d.r0 + 4]).concat(small ? [] : [[8, H - ih - 20, iw + 20, H - 8]], [[W - 170, H - 40, W, H]]);
      const free = b => b[0] > 4 && b[2] < W - 4 && b[1] > 4 && b[3] < H - 4 && !(b[2] > W - 64 && b[1] < 160) && !placed.some(q => !(b[2] < q[0] || b[0] > q[2] || b[3] < q[1] || b[1] > q[3]));
      cl.filter(d => k > 2.2 || d.its.length >= 4).forEach(d => {
        const name = d.mem.length > 1 ? d.mem.slice().sort((a, b) => b.its.length - a.its.length)[0].name.split(',')[0] + ' area' : d.name.split(',')[0];
        const w = name.length * 7.1, g0 = d.r0 + 6;
        // right of the pin, then left, below, above: the first side with room; no room, no name (zooming in makes room)
        const at = [[d.x + g0, d.y, 'start'], [d.x - g0, d.y, 'end'], [d.x, d.y + g0 + 9, 'middle'], [d.x, d.y - g0 - 8, 'middle']].find(([x, y, an]) => { const l = an === 'start' ? x : an === 'end' ? x - w : x - w / 2; return free([l, y - 8, l + w, y + 8]); });
        if (!at) return; const [x, y, an] = at, l = an === 'start' ? x : an === 'end' ? x - w : x - w / 2; placed.push([l, y - 8, l + w, y + 8]);
        labels.append('text').attr('x', x).attr('y', y + 4.5).attr('text-anchor', an).attr('font-size', 13).attr('font-weight', 600).attr('fill', 'var(--ink)').attr('paint-order', 'stroke').attr('stroke', 'var(--m-land)').attr('stroke-width', 4).text(name); });
      halo.forEach(d => { const name = d.name.replace(/ \(.*\)/, ''), w = name.length * 6.8, b = [d.x - w / 2, d.y - 8, d.x + w / 2, d.y + 8]; if (!free(b)) return; placed.push(b);
        labels.append('text').attr('x', d.x).attr('y', d.y + 4).attr('text-anchor', 'middle').attr('font-size', 13).attr('font-style', 'italic').attr('fill', 'var(--soft)').text(name); });
      occ = placed;
      if (S.focus) { const l = lives.find(l => l.pid === S.focus); if (l) labels.append('text').attr('x', 16).attr('y', 32).attr('font-size', W < 500 ? 15 : 18).attr('font-weight', 700).attr('fill', colorOf(l.q)).attr('paint-order', 'stroke').attr('stroke', 'var(--m-land)').attr('stroke-width', 4).text(`${P[l.pid].name}, ${l.y0}–${l.y1}`); }
      el.querySelector('#m-yl').textContent = S.year;
    }

    /* side panel */
    const swp = (d, x = '') => `<svg width="34" height="24" viewBox="-17 -12 34 24" aria-hidden="true">${d}</svg>`;
    // on a phone the details open straight under the map
    function showSide() { const s = el.querySelector('#m-side'); s.classList.add('has'); }
    function intro() {
      el.querySelector('#m-side').classList.remove('has');
      el.querySelector('#m-side').innerHTML = `<h3>Tap a pin to see who was there</h3><p class="muted small" style="margin:0">Their records open here, oldest first.</p><ul>
        <li>${swp('<circle r="11" fill="var(--l0)"/><text dy=".35em" text-anchor="middle" font-size="12" font-weight="700" fill="#fff">12</text>')}<span>A place, with the number of moments we can put there. Its colours are the family lines.</span></li>
        <li>${swp('<circle r="8" fill="var(--l0)"/><circle r="11" fill="none" stroke="var(--ink)" stroke-width="1.6"/>')}<span>Several places close together. Tap to zoom in.</span></li>
        <li>${swp(`<path d="${glyph('burial', 9)}" fill="var(--soft)"/>`)}<span>A grave.</span></li>
        <li>${swp('<path d="M-15 0H15" stroke="var(--soft)" stroke-width="2.5"/>')}<span>Someone's move from one place to the next.</span></li>
        <li>${swp('<path d="M-15 0H15" stroke="var(--soft)" stroke-width="2.5" stroke-dasharray="5 4"/>')}<span>From a parent's place to where their child was born.</span></li>
        <li>${swp('<circle r="8" fill="var(--soft)"/><circle r="5" fill="var(--bg)"/>')}<span>Pale centre: most of these people aren't proven yet.</span></li>
        <li>${swp('<circle r="10" fill="var(--soft)" fill-opacity=".2" stroke="var(--soft)" stroke-dasharray="3 3"/>')}<span>We only know the county, state or country.</span></li></ul>`;
    }
    const recLink = id => R[id] ? `<a href="#r-${id}">${R[id].images && R[id].images[0] ? `<img loading="lazy" src="${window.tsrc ? window.tsrc(R[id].images[0].f) : 'thumb/' + esc(R[id].images[0].f)}" data-th="${esc(R[id].images[0].f)}" alt="">` : ''}<span>${c.family ? esc(R[id].title) : 'Record ' + +id.slice(1)}</span></a>` : '';
    function evRow(i, withPlace) {
      const e = i.e, p = P[i.pid];
      const others = e.people.filter(x => x !== i.pid && P[x]);
      const src = e.basis === 'record' ? `<div class="srcs">${e.sources.map(recLink).join('')}</div>`
        : c.family ? (e.sources.length ? `<div class="srcs">${e.sources.map(recLink).join('')}</div>` : '')
        : `<div class="muted small">From ${esc(first(p))}'s own details in the tree; no single record is tied to it yet${e.sources.length ? '. Records that mention it:' : '.'}</div>${e.sources.length ? `<div class="srcs">${e.sources.map(recLink).join('')}</div>` : ''}`;
      return `<div class="mev"><svg width="22" height="22" viewBox="-11 -11 22 22" aria-hidden="true"><path d="${glyph(i.k, 8)}" fill="${i.st === 'possible' ? 'none' : colorOf(i.q)}" fill-opacity="${i.st === 'probable' ? .5 : 1}" stroke="${i.st === 'family' ? 'var(--s-family)' : colorOf(i.q)}" stroke-width="1.5"/></svg><div>
        <a class="who" href="#p-${hid(i.pid)}" style="color:${colorOf(i.q)}">${esc(p.name)}</a> ${sicon(i.st, 15, true)}
        <div><b>${esc(TYPEWORD[e.type] || 'Record')}</b>${e.date ? ', ' + esc(c.fmt(e.date)) : ''}${e.approx ? ' (about)' : ''}${withPlace && e.place ? ', ' + esc(places[e.place].name) : ''}${others.length ? `<span class="muted"> · with ${others.map(x => esc(first(P[x]))).join(', ')}</span>` : ''}</div>
        ${c.family ? '' : `<div class="muted small">${esc(e.basis === 'record' ? c.cleanTitle(e.text) : e.text)}</div>`}
        ${src}${e.findagrave ? `<div class="small"><a href="https://www.findagrave.com/memorial/${esc(e.findagrave)}">Find a Grave memorial</a></div>` : ''}<div class="muted small">${esc(relShort(i.pid))}</div></div></div>`;
    }
    function side(pl, its) {
      const p = places[pl], seen = new Set();
      const list = its.slice().sort((a, b) => (a.y || 9999) - (b.y || 9999) || ord(a.k) - ord(b.k)).filter(i => { const key = i.e.id + i.pid; if (seen.has(key)) return false; seen.add(key); return true; });
      showSide();
      el.querySelector('#m-side').innerHTML = `<h3>${esc(p.name)}</h3><p class="muted small">${esc(PREC[p.precision])} · ${list.length} ${list.length === 1 ? 'entry' : 'entries'}${S.year < Y1 ? ' up to ' + S.year : ''}</p>${list.map(i => evRow(i, false)).join('')}
        ${c.family ? '' : `<p class="muted small" style="margin-top:12px">Where this pin sits: ${esc(p.how)}.</p>`}`;
    }
    function follow(pid) {
      S.focus = S.focus === pid ? null : pid;
      if (S.focus) {
        const l = lives.find(l => l.pid === pid);
        if (l && S.year < l.y1) setYear(l.y1);
        const its = items.filter(i => i.pid === pid);
        showSide();
        el.querySelector('#m-side').innerHTML = `<h3><a href="#p-${hid(pid)}">${esc(P[pid].name)}</a></h3><p class="muted small">${esc(relShort(pid))} · every placed entry, oldest first. <button type="button" class="linkbtn" id="m-unfollow">Show everyone again</button></p>${its.slice().sort((a, b) => (a.y || 9999) - (b.y || 9999) || ord(a.k) - ord(b.k)).map(i => evRow(i, true)).join('')}`;
        el.querySelector('#m-unfollow').onclick = () => follow(pid);
        fly([...new Set(its.map(i => i.pl))]);
      } else intro();
      draw(); timeline();
    }

    /* lifelines */
    function timeline() {
      const tl = el.querySelector('#m-tl'), Ls = lives.filter(l => S.lines.has(lineKey(l.q))), rowH = 9, top = 24, w = 1000, h = top + Ls.length * rowH + 10;
      const x = d3.scaleLinear().domain([+yearIn.min, Y1]).range([160, w - 14]);
      let s = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Lifelines of everyone on the map">`;
      x.ticks(10).forEach(v => s += `<line x1="${x(v)}" x2="${x(v)}" y1="${top - 4}" y2="${h}" stroke="var(--line)"/><text x="${x(v)}" y="14" font-size="12" text-anchor="middle" fill="var(--soft)">${v}</text>`);
      let last = null;
      Ls.forEach((l, i) => { const y = top + i * rowH, lk = lineKey(l.q);
        if (lk !== last) { const L = LINES.find(L => String(L.q) === lk); s += `<text x="4" y="${y + 9}" font-size="12" font-weight="700" fill="${colorOf(l.q)}">${esc(L ? L.name : 'Others')}</text>`; last = lk; }
        const op = S.focus && S.focus !== l.pid ? .25 : 1, fo = l.st === 'proven' || l.st === 'family' ? 1 : l.st === 'probable' ? .5 : .2;
        s += `<g data-p="${esc(l.pid)}" style="cursor:pointer" opacity="${op}"><rect x="${x(l.y0)}" y="${y + 1}" width="${Math.max(3, x(l.y1) - x(l.y0))}" height="${rowH - 3}" rx="3" fill="${colorOf(l.q)}" fill-opacity="${fo}" stroke="${colorOf(l.q)}"${l.st === 'possible' ? ' stroke-dasharray="2 2"' : ''}><title>${esc(P[l.pid].name)} ${l.y0}–${l.y1}</title></rect>`;
        l.its.filter(i => i.k === 'burial').forEach(i => s += `<path d="${glyph('burial', 3.5)}" transform="translate(${x(i.y)},${y + 5})" fill="var(--ink)"/>`);
        if (S.focus === l.pid) s += `<text x="${x(l.y1) + 6}" y="${y + 9}" font-size="12" font-weight="700" fill="var(--ink)">${esc(P[l.pid].name)}</text>`;
        s += '</g>'; });
      s += `<line x1="${x(S.year)}" x2="${x(S.year)}" y1="${top - 6}" y2="${h}" stroke="var(--green)" stroke-width="2.5"/></svg>`;
      tl.innerHTML = s;
      tl.onclick = e => { const gg = e.target.closest('g[data-p]'); if (gg) follow(gg.dataset.p); };
    }

    /* controls */
    function setYear(v) { S.year = +v; yearIn.value = S.year; draw(); timeline(); }
    yearIn.oninput = () => setYear(yearIn.value);
    const playBtn = el.querySelector('#m-play');
    function stop() { clearTimeout(S.timer); S.timer = null; playBtn.textContent = 'Play'; draw(); }
    function tick() { if (!document.body.contains(box)) { S.timer = null; return; } if (S.year >= Y1) { stop(); return; } setYear(S.year + 1); S.timer = setTimeout(tick, 200 / S.speed); }
    playBtn.onclick = () => { if (S.timer) { stop(); return; } if (S.year >= Y1) setYear(+yearIn.min); playBtn.textContent = 'Pause'; S.timer = setTimeout(tick, 50); };
    el.querySelectorAll('.mseg [data-s]').forEach(b => b.onclick = () => { S.speed = +b.dataset.s; el.querySelectorAll('.mseg [data-s]').forEach(o => o.setAttribute('aria-pressed', o === b)); });
    [['m-trails', 'trails'], ['m-alive', 'alive'], ['m-win', 'win'], ['m-graves', 'graves']].forEach(([id, k]) => { const i = el.querySelector('#' + id); i.checked = S[k]; i.onchange = () => { S[k] = i.checked; draw(); }; });
    const lb = el.querySelector('#m-lines');
    const lineChips = LINES.map(L => [String(L.q), L.name, colorOf(L.q)]).concat(items.some(i => i.q === undefined) ? [['o', 'Others in the tree', 'var(--line)']] : []);
    lb.innerHTML = '<span class="vkl" style="min-width:0">Family line</span><div class="vlines">' + lineChips.map(([q, n, col]) => `<button type="button" class="vline-b" data-q="${q}" aria-pressed="true" title="Show or hide this line"><i class="sw" style="background:${col}"></i>${esc(n)}</button>`).join('') + '</div><span class="muted small">Tap to hide or show a line</span>';
    lb.onclick = e => { const b = e.target.closest('button'); if (!b) return; const q = b.dataset.q; S.lines.has(q) ? S.lines.delete(q) : S.lines.add(q); b.setAttribute('aria-pressed', S.lines.has(q)); draw(); base(); timeline(); };
    // go-to chips: this tree's own clusters of places (within about 250 km), biggest first
    const cnts = d3.rollup(items, v => v.length, i => i.pl), clusters = [];
    [...cnts].filter(([k]) => !['region', 'country'].includes(places[k].precision)).sort((a, b) => b[1] - a[1]).forEach(([k, n]) => {
      const q = clusters.find(q => d3.geoDistance([places[q.top].lon, places[q.top].lat], [places[k].lon, places[k].lat]) * 6371 < 250);
      if (q) { q.keys.push(k); q.n += n; } else clusters.push({top: k, keys: [k], n}); });
    const fb = el.querySelector('#m-fly'), top6 = clusters.sort((a, b) => b.n - a.n).slice(0, 7);
    fb.innerHTML = '<option value="-1">Whole map</option>' + top6.map((q, i) => `<option value="${i}">${esc(places[q.top].name.split(',')[0].replace(/ \(.*\)/, ''))}${q.keys.length > 1 ? ' area' : ''}</option>`).join('');
    fb.onchange = () => fly(+fb.value < 0 ? null : top6[+fb.value].keys);

    intro();
    draw(); base(); timeline();
    if (S.focus) { const f = S.focus; S.focus = null; follow(f); }
  }

  window.FamilyMap = {mount};
})();
