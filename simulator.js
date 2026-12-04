// simulator.js - System Simulator page (simulator.html)
// Simulated data only. Does not use main.js or the live API.
(function () {
    const el = id => document.getElementById(id);
    const s = { tankDepth: 88, tankFlow: 0, roFlow: 0, tds: 52, coolDepth: 70, temp: 14,
                roOn: false, coolOn: false, roMode: 'auto', coolMode: 'auto', drawing: false };
    const TMIN = 10, TMAX = 15;   // cooler water temperature range (deg C)

    /* Straight pipes and wires. Coordinates are on the 1270 x 952 diagram.
       [type, points, device] - device ('ro' / 'cool') makes the line follow that device's ON/OFF colour */
    const LINES = [
        ['water', '980,272 665,272 665,210 290,210 290,236'],     // source tank -> RO
        ['water', '236,300 75,300 75,665 246,665'],                // RO -> cooler
        ['d', '1055,132 830,132 830,385 850,385'],                 // tank depth -> tank controller
        ['d', '938,296 938,336 830,336'],                          // tank flow -> tank controller
        ['d', '937,416 937,456 1003,456 1003,472'],                // tank controller -> backend
        ['d', '190,195 710,195 710,540 890,540'],                  // camera -> backend
        ['d', '128,352 128,433 662,433 662,594'],                  // post-RO flow -> water point controller
        ['d', '180,352 180,433'],                                  // TDS -> bus
        ['d', '452,470 452,433'],                                  // cooler level -> bus
        ['d', '510,668 662,668 662,650'],                          // cooler temp -> water point controller
        ['d', '750,620 1012,620 1012,598'],                        // water point controller -> backend
        ['pwr', '430,303 236,303', 'ro'],                          // socket -> RO power
        ['pwr', '475,326 475,410 285,410 285,468', 'cool'],        // socket -> cooler power
        ['ctrl', '575,614 545,614 545,296 526,296', 'ro'],         // controller -> RO relay
        ['ctrl', '575,632 560,632 560,316 526,316', 'cool']        // controller -> cooler relay
    ];
    const svg = el('smSvg'), devEls = { ro: [], cool: [] };
    function mk(c, p) {
        const e = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
        e.setAttribute('class', 'sm-fl ' + c);
        e.setAttribute('points', p);
        svg.appendChild(e);
        return e;
    }
    LINES.forEach(([c, p, dev]) => {
        if (c === 'water') { mk('sm-pipe sm-w', p); mk('sm-water sm-w', p); }
        else { const e = mk('sm-' + c, p); if (dev) devEls[dev].push(e); }
    });

    /* Reservoir gauges, drawn in empty areas beside the pictures so the diagram stays visible.
       Tank: horizontal bar, fill colour = water level (green > 50%, amber 25-50%, red < 25%).
       Cooler: vertical bar, fill height = water level, fill colour = water temperature (blue cold to red hot). */
    const TEMP_STOPS = [[5, [29, 78, 216]], [10, [56, 163, 240]], [15, [94, 201, 214]], [22, [242, 181, 68]], [30, [220, 38, 38]]];
    function tempColor(t) {
        const a = TEMP_STOPS;
        if (t <= a[0][0]) return 'rgb(' + a[0][1].join(',') + ')';
        for (let i = 1; i < a.length; i++) {
            if (t <= a[i][0]) {
                const k = (t - a[i - 1][0]) / (a[i][0] - a[i - 1][0]);
                return 'rgb(' + a[i][1].map((v, j) => Math.round(a[i - 1][1][j] + (v - a[i - 1][1][j]) * k)).join(',') + ')';
            }
        }
        return 'rgb(' + a[a.length - 1][1].join(',') + ')';
    }
    function levelColor(p) { return p < 25 ? '#dc2626' : p < 50 ? '#d97706' : '#16a34a'; }
    function sv(tag, attrs) {
        const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
        for (const k in attrs) e.setAttribute(k, attrs[k]);
        svg.appendChild(e);
        return e;
    }
    const TG = { x: 1048, y: 375, w: 184, h: 26 };    // tank gauge (inner area)
    const CG = { x: 538, y: 708, w: 50, h: 144 };     // cooler gauge (inner area)
    const defs = sv('defs', {});
    const grad = document.createElementNS('http://www.w3.org/2000/svg', 'linearGradient');
    grad.setAttribute('id', 'smTempGrad'); grad.setAttribute('x1', '0'); grad.setAttribute('y1', '0');
    grad.setAttribute('x2', '0'); grad.setAttribute('y2', '1');
    TEMP_STOPS.slice().reverse().forEach(([tv, c]) => {
        const st = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
        st.setAttribute('offset', ((30 - tv) / 25).toFixed(3));
        st.setAttribute('stop-color', 'rgb(' + c.join(',') + ')');
        grad.appendChild(st);
    });
    defs.appendChild(grad);

    const tankFrame = sv('rect', { class: 'sm-gframe', x: TG.x - 3, y: TG.y - 3, width: TG.w + 6, height: TG.h + 6, rx: 6 });
    const tankFill = sv('rect', { class: 'sm-gfill', x: TG.x, y: TG.y, width: 0, height: TG.h, rx: 3 });
    [25, 50, 75].forEach(p => sv('line', { class: 'sm-gtick', x1: TG.x + TG.w * p / 100, y1: TG.y, x2: TG.x + TG.w * p / 100, y2: TG.y + 8 }));
    const tankTxt = sv('text', { class: 'sm-gtext', x: TG.x + TG.w / 2, y: TG.y + TG.h + 32, 'text-anchor': 'middle' });

    const coolFrame = sv('rect', { class: 'sm-gframe', x: CG.x - 3, y: CG.y - 3, width: CG.w + 6, height: CG.h + 6, rx: 6 });
    const coolFill = sv('rect', { class: 'sm-gfill', x: CG.x, y: CG.y + CG.h, width: CG.w, height: 0, rx: 3 });
    [25, 50, 75].forEach(p => sv('line', { class: 'sm-gtick', x1: CG.x, y1: CG.y + CG.h * (1 - p / 100), x2: CG.x + 10, y2: CG.y + CG.h * (1 - p / 100) }));
    sv('rect', { class: 'sm-gscale', x: 598, y: CG.y, width: 10, height: CG.h, rx: 3, fill: 'url(#smTempGrad)' });
    const marker = sv('polygon', { class: 'sm-gmark', points: '0,0' });
    sv('text', { class: 'sm-gtext sm-gsmall', x: 624, y: CG.y + 12 }).textContent = 'Hot';
    sv('text', { class: 'sm-gtext sm-gsmall', x: 624, y: CG.y + CG.h }).textContent = 'Cold';
    const coolTxt1 = sv('text', { class: 'sm-gtext', x: CG.x + CG.w / 2 + 12, y: CG.y + CG.h + 30, 'text-anchor': 'middle' });
    const coolTxt2 = sv('text', { class: 'sm-gtext', x: CG.x + CG.w / 2 + 12, y: CG.y + CG.h + 52, 'text-anchor': 'middle' });

    function updateGauges() {
        const tp = s.tankDepth, cp = s.coolDepth, tc = levelColor(tp);
        tankFill.setAttribute('width', (TG.w * tp / 100).toFixed(1));
        tankFill.setAttribute('fill', tc);
        tankFrame.setAttribute('stroke', tc);
        tankTxt.textContent = 'Source tank ' + tp.toFixed(0) + '%';
        const fh = CG.h * cp / 100;
        coolFill.setAttribute('y', (CG.y + CG.h - fh).toFixed(1));
        coolFill.setAttribute('height', fh.toFixed(1));
        coolFill.setAttribute('fill', tempColor(s.temp));
        coolFrame.setAttribute('stroke', levelColor(cp));
        coolTxt1.textContent = 'Cooler ' + cp.toFixed(0) + '%';
        coolTxt2.textContent = s.temp.toFixed(1) + ' \u00B0C';
        const my = CG.y + CG.h * (30 - Math.max(5, Math.min(30, s.temp))) / 25;
        marker.setAttribute('points', '610,' + my.toFixed(1) + ' 620,' + (my - 6).toFixed(1) + ' 620,' + (my + 6).toFixed(1));
    }

    /* log */
    const logEl = el('smLog');
    function addLog(msg, cls) {
        const li = document.createElement('li');
        if (cls) li.className = cls;
        const t = document.createElement('span');
        t.className = 'sm-t';
        t.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        li.appendChild(t);
        li.appendChild(document.createTextNode(msg));
        logEl.appendChild(li);
        while (logEl.children.length > 16) logEl.removeChild(logEl.firstChild);
    }

    /* safety interlocks (apply in auto and manual mode) */
    function blocked(k) {
        if (k === 'ro') {
            if (s.tds > 90) return 'post-RO TDS out of range';
            if (s.tankDepth <= 5) return 'source tank empty';
        } else if (s.coolDepth <= 8) return 'reservoir too low (dry-run protection)';
        return '';
    }

    function render() {
        const f = (v, d, u) => v.toFixed(d) + '<span class="sm-unit">' + u + '</span>';
        el('bTankDepth').textContent = s.tankDepth.toFixed(0) + '%';
        el('bTankFlow').textContent = s.tankFlow.toFixed(1) + ' L/m';
        el('bROFlow').textContent = s.roFlow.toFixed(1) + ' L/m';
        el('bTDS').textContent = s.tds.toFixed(0);
        el('bCoolDepth').textContent = s.coolDepth.toFixed(0) + '%';
        el('bTemp').textContent = s.temp.toFixed(1) + '\u00B0';
        el('valTankDepth').innerHTML = f(s.tankDepth, 0, '%');
        el('valTankFlow').innerHTML = f(s.tankFlow, 1, 'L/min');
        el('valROFlow').innerHTML = f(s.roFlow, 1, 'L/min');
        el('valTDS').innerHTML = f(s.tds, 0, 'ppm');
        el('valCoolDepth').innerHTML = f(s.coolDepth, 0, '%');
        el('valTemp').innerHTML = f(s.temp, 1, '\u00B0C');
        el('tempCard').className = 'sm-sensor' + ((s.temp > TMAX || s.temp < TMIN) ? ' sm-warn' : '');
        [['ro', 'RO'], ['cool', 'COOLER']].forEach(([k, lbl]) => {
            const on = s[k + 'On'], st = on ? 'sm-on' : 'sm-off';
            el(k + 'Dev').className = 'sm-dev ' + st;
            el(k + 'Txt').textContent = on ? 'ON' : 'OFF';
            el(k + 'Btn').textContent = on ? 'Switch OFF' : 'Switch ON';
            el(k + 'Mode').textContent = s[k + 'Mode'] === 'auto' ? 'AUTO' : 'MANUAL';
            el(k + 'Mode').className = 'sm-chip' + (s[k + 'Mode'] === 'auto' ? '' : ' sm-man');
            el(k + 'Pill').className = 'sm-badge sm-pill ' + st;
            el(k + 'Pill').textContent = lbl + ' ' + (on ? 'ON' : 'OFF');
            devEls[k].forEach(e => {
                e.setAttribute('class', 'sm-fl ' + (e.classList.contains('sm-pwr') ? 'sm-pwr ' : 'sm-ctrl ') + st);
            });
        });
        svg.setAttribute('class', 'sm-ov' + (s.roOn ? '' : ' sm-ro-off'));
        updateGauges();
        el('tankAlert').style.display = s.tankDepth < 15 ? 'block' : 'none';
        el('roAlert').style.display = s.tds > 90 ? 'block' : 'none';
    }

    /* backend decision logic */
    function decide() {
        const pr = s.roOn, pc = s.coolOn, rb = blocked('ro'), cb = blocked('cool');
        if (rb) s.roOn = false;
        else if (s.roMode === 'auto') { if (s.coolDepth < 30) s.roOn = true; else if (s.coolDepth > 92) s.roOn = false; }
        if (cb) s.coolOn = false;
        else if (s.coolMode === 'auto') { if (s.temp > TMAX) s.coolOn = true; else if (s.temp <= TMIN) s.coolOn = false; }
        if (pr !== s.roOn) addLog(rb ? 'Interlock: RO forced OFF - ' + rb
            : 'Backend to Water point Controller: RO ' + (s.roOn ? 'ON' : 'OFF'), rb ? 'sm-w' : 'sm-c');
        if (pc !== s.coolOn) addLog(cb ? 'Interlock: Cooler forced OFF - ' + cb
            : 'Backend to Water point Controller: Cooler ' + (s.coolOn
                ? 'ON (' + s.temp.toFixed(1) + '\u00B0C > ' + TMAX + ')'
                : 'OFF (' + s.temp.toFixed(1) + '\u00B0C <= ' + TMIN + ')'), cb ? 'sm-w' : 'sm-c');
    }

    function tick() {
        if (s.roOn && s.tankDepth > 0) {
            s.tankFlow = 4 + Math.random() * 1.2; s.roFlow = s.tankFlow * 0.82;
            s.tankDepth = Math.max(0, s.tankDepth - 0.5);
            s.coolDepth = Math.min(100, s.coolDepth + 3.2);
            s.tds = Math.max(18, Math.min(260, s.tds + (Math.random() - 0.48) * 3));
        } else {
            s.tankFlow = Math.max(0, s.tankFlow - 1.6); s.roFlow = Math.max(0, s.roFlow - 1.3);
            s.tds = Math.max(18, s.tds + (Math.random() - 0.5) * 1.2);
        }
        s.temp = s.coolOn ? Math.max(TMIN, s.temp - 0.9) : Math.min(30, s.temp + 0.35);
        decide(); render();
    }
    setInterval(tick, 1400);

    /* manual switches */
    ['ro', 'cool'].forEach(k => {
        const name = k === 'ro' ? 'RO' : 'Cooler';
        el(k + 'Btn').addEventListener('click', () => {
            const on = !s[k + 'On'];
            if (on) { const b = blocked(k); if (b) { addLog('Switch ' + name + ' ON refused - ' + b, 'sm-w'); return; } }
            s[k + 'On'] = on; s[k + 'Mode'] = 'manual';
            addLog('Manual switch: ' + name + ' ' + (on ? 'ON' : 'OFF'), 'sm-c'); render();
        });
        el(k + 'Mode').addEventListener('click', () => {
            s[k + 'Mode'] = s[k + 'Mode'] === 'auto' ? 'manual' : 'auto';
            addLog(name + ' mode: ' + s[k + 'Mode'].toUpperCase(), 'sm-c'); decide(); render();
        });
    });

    el('btnDraw').addEventListener('click', () => {
        if (s.drawing) return;
        s.drawing = true; el('btnDraw').disabled = true;
        addLog('Tap opened - drawing from cooler reservoir');
        let n = 0;
        const r = setInterval(() => {
            n++; s.coolDepth = Math.max(0, s.coolDepth - 4); s.temp = Math.min(30, s.temp + 0.6); decide(); render();
            if (n >= 4) { clearInterval(r); s.drawing = false; el('btnDraw').disabled = false; }
        }, 260);
    });
    el('btnRefill').addEventListener('click', () => {
        s.tankDepth = 95; s.tds = 48;
        addLog('Tank Point Controller to Backend: source tank refilled to 95%'); decide(); render();
    });

    render(); decide(); render();
    addLog('System online - monitoring Location-01');
})();
