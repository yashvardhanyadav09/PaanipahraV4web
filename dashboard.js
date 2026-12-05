/* =========================================================
   dashboard.js : main dashboard (maindashboard.html)
   Data: GET /api/dashboard (one call, built by fn_dashboard_json)
   ========================================================= */

const SAFETY_NOTE = {
    safe:   'All systems operating normally.',
    warn:   'Attention needed. Check the coolers flagged below.',
    danger: 'Critical condition. Immediate action required.'
};

let lastGoodHtml = '';   // last successful render, kept if a refresh fails

function tankCardHtml(t) {
    const cap   = num(t.capacity) ?? 0;
    const water = num(t.water) ?? 0;
    const pct   = cap > 0 ? Math.min(100, Math.round(water / cap * 100)) : 0;
    const cls   = tankState(pct);
    return `
        <div class="tank">
            <div class="tank-head">
                <span class="tank-name">${esc(t.name)}</span>
                <span class="tank-pct ${cls}">${pct}%</span>
            </div>
            <div class="bar"><span class="${cls}" style="width:${pct}%"></span></div>
            <div class="tank-meta"><span>${fmt(water)} L</span><span>of ${fmt(cap)} L</span></div>
        </div>`;
}

// One compact status pill for the cooler or the RO: state + mode
function ctlPill(label, on, mode) {
    return `<span class="ctl ${on ? 'on' : 'off'}"><i></i>${esc(label)} ${on ? 'ON' : 'OFF'}<em>${esc(mode || 'AUTO')}</em></span>`;
}

function renderCoolerCard(c, e) {
    const alarmBlock = e.activeAlarms.length
        ? `<div class="cc-alarms">
               <div class="cc-alarms-title">${e.activeAlarms.length} active alarm${e.activeAlarms.length > 1 ? 's' : ''}</div>
               <div class="cc-alarm-list">${e.activeAlarms.map(a => `<span class="cc-alarm-tag">${esc(a)}</span>`).join('')}</div>
           </div>`
        : `<div class="cc-ok">No active alarms</div>`;

    const target = num(c.targetTempC);
    const control = ctlPill('Cooler', c.coolerOn, c.coolerMode)
                  + ctlPill('RO', c.roOn, c.roMode)
                  + (target !== null ? `<span class="ctl-target">Target ${fmt(target, 1)} °C</span>` : '');

    return `
        <article class="cc-card state-${e.worst}">
            <header class="cc-head">
                <div>
                    <h3 class="cc-title">${esc(c.id)}</h3>
                    ${c.location ? `<div class="cc-loc">${esc(c.location)}</div>` : ''}
                    <div class="cc-time">${esc(fmtUpdated(c.updatedAt))}</div>
                </div>
                <span class="cc-chip ${e.worst}">${CHIP_TEXT[e.worst]}</span>
            </header>

            ${alarmBlock}

            <div class="cc-level">
                <div class="cc-level-row">
                    <span class="cc-level-label">Water level</span>
                    <span class="cc-level-value">${fmt(c.levelL, 1)}<small>L</small></span>
                </div>
                <div class="cc-bar"><span class="${e.levelState}" style="width:${e.pct.toFixed(1)}%"></span></div>
                <div class="cc-level-meta">${Math.round(e.pct)}% of ${fmt(c.capacityL)} L capacity</div>
            </div>

            <div class="cc-metrics">
                <div class="cc-metric">
                    <div class="cc-label">Consumption today</div>
                    <div class="cc-value">${fmt(c.consumptionL, 1)}<small>L</small></div>
                </div>
                <div class="cc-metric">
                    <div class="cc-label">RO TDS</div>
                    <div class="cc-value ${e.tdsState}">${fmt(c.tdsPpm)}<small>ppm</small></div>
                </div>
                <div class="cc-metric">
                    <div class="cc-label">Safety</div>
                    <div class="cc-value ${e.worst}">${SAFETY_TEXT[e.worst]}</div>
                </div>
                <div class="cc-metric">
                    <div class="cc-label">Temperature</div>
                    <div class="cc-value ${e.tempState}">${fmt(c.tempC, 1)}<small>°C</small></div>
                </div>
                <div class="cc-metric wide">
                    <div class="cc-label">System working</div>
                    <div class="cc-value ${c.systemOk ? 'safe' : 'danger'}">${c.systemOk ? 'OK' : 'Fault'}</div>
                </div>
            </div>

            <div class="cc-control">${control}</div>

            <footer class="cc-foot">
                <a class="cc-btn" href="live.html?cooler=${encodeURIComponent(c.id)}">View live &rarr;</a>
            </footer>
        </article>`;
}

function buildDashboard(d) {
    const list = (d.coolers || []).map(c => ({ c, e: evaluateCooler(c) }));
    if (!list.length) {
        return messageHtml('error', 'No cooler data', 'The server responded, but it has no coolers. The database may be empty.');
    }

    const tanks      = d.tanks || [];
    const tankTotal  = tanks.reduce((s, t) => s + (num(t.water) ?? 0), 0);
    const total      = num(d.totalWaterLitres) ?? tankTotal;
    const capacityTotal = tanks.reduce((s, t) => s + (num(t.capacity) ?? 0), 0);
    const used       = num(d.consumptionLitres) ?? 0;
    const need       = num(d.predictedRequirement);     // null = not yet predicted
    const hasPred    = need !== null;
    const remaining  = Math.max(0, total - used);
    const usedPct    = total ? Math.min(100, used / total * 100) : 0;
    const needPct    = hasPred && total ? Math.min(100, need / total * 100) : null;
    const stillNeeded = hasPred ? Math.max(0, need - used) : null;

    let balState, balLabel, balMsg;
    if (!hasPred) {
        balState = 'pending';
        balLabel = 'Forecast pending';
        balMsg   = `${fmt(remaining)} L remains in the tanks. A requirement forecast for today has not been produced yet.`;
    } else if (remaining >= stillNeeded) {
        balState = 'ok';
        balLabel = 'Sufficient';
        balMsg   = `Remaining water covers today's rest of demand (${fmt(stillNeeded)} L) with ${fmt(remaining - stillNeeded)} L to spare.`;
    } else {
        balState = 'short';
        balLabel = 'Shortfall expected';
        balMsg   = `Expected shortfall of ${fmt(stillNeeded - remaining)} L before end of day. Plan a refill or reduce usage.`;
    }

    const spare     = hasPred ? total - need : null;
    const availText = !hasPred ? 'Pending'
                    : spare >= 0 ? `${fmt(spare)} L spare`
                    : `${fmt(-spare)} L short`;
    const availColor = !hasPred ? 'var(--muted)' : spare >= 0 ? 'var(--safe)' : 'var(--danger)';

    const marker  = needPct !== null ? `<div class="stack-marker" style="left:${needPct}%"></div>` : '';
    const overall = worstOf([...list.map(x => x.e.worst), d.tankAlarm ? 'danger' : 'safe']);

    const count = key => list.filter(x => x.e.alarms[key]).length;
    const withAlarm = list.filter(x => x.e.activeAlarms.length).length + (d.tankAlarm ? 1 : 0);
    const tiles = [
        ['Main tank water level',   d.tankAlarm ? 1 : 0],
        ['Cooler low water level',  count('levelLow')],
        ['Cooler temperature',      count('temperature')],
        ['RO TDS high',             count('tds')],
        ['Water spillage',          count('spillage')],
        ['Water misuse',            count('misuse')],
        ['Overcrowding',            count('overcrowding')],
        ['Chaos / tussle',          count('chaos')]
    ].map(([name, n]) => `
        <div class="alarm ${n ? 'is-alert' : ''}">
            <div class="alarm-name">${esc(name)}</div>
            <div class="alarm-count">${n}</div>
            <span class="badge ${n ? 'alert' : 'ok'}">${n ? 'Active' : 'Clear'}</span>
        </div>`).join('');

    const wings = [...new Set(list.map(x => x.c.wing || 'Other'))];
    const groups = wings.map(w => `
        <div class="cl-group">
            <div class="cl-group-title">${esc(w)}</div>
            <div class="cl-grid">
                ${list.filter(x => (x.c.wing || 'Other') === w).map(x => renderCoolerCard(x.c, x.e)).join('')}
            </div>
        </div>`).join('');

    const online    = list.filter(x => x.c.systemOk).length;
    const waterInC  = list.reduce((s, x) => s + (num(x.c.levelL) ?? 0), 0);
    const temps     = list.map(x => num(x.c.tempC)).filter(t => t !== null);
    const avgTemp   = temps.length ? temps.reduce((a, b) => a + b, 0) / temps.length : null;
    const attention = list.filter(x => x.e.worst !== 'safe').length;

    return `
        <div class="hero">
            <div class="safety-card ${overall}">
                <div>
                    <div class="safety-label">Overall Safety Indicator</div>
                    <div class="safety-value">${SAFETY_TEXT[overall]}</div>
                </div>
                <div class="safety-note">${SAFETY_NOTE[overall]}</div>
            </div>

            <div class="section" style="margin-bottom:0">
                <div class="section-head">
                    <div class="section-title">Alarm Status</div>
                    <span class="badge ${withAlarm ? 'alert' : 'ok'}">${withAlarm} active</span>
                </div>
                <div class="alarm-grid">${tiles}</div>
            </div>
        </div>

        <div class="section">
            <div class="section-head">
                <div class="section-title">Today's Water Balance</div>
                <span class="status-pill ${balState}">${balLabel}</span>
            </div>

            <div class="balance-figures">
                <div class="fig">
                    <span class="fig-label">Available in tanks</span>
                    <strong>${fmt(total)}<small>L</small></strong>
                </div>
                <div class="fig">
                    <span class="fig-label">Used since ${esc(d.consumptionSince || '07:00 AM')}</span>
                    <strong>${fmt(used)}<small>L</small></strong>
                </div>
                <div class="fig">
                    <span class="fig-label">Predicted requirement today</span>
                    ${hasPred ? `<strong>${fmt(need)}<small>L</small></strong>` : `<strong class="muted">Not yet predicted</strong>`}
                </div>
            </div>

            <div class="stack">
                <div class="stack-used" style="width:${usedPct}%"></div>
                <div class="stack-left" style="width:${100 - usedPct}%"></div>
                ${marker}
            </div>

            <div class="stack-legend">
                <span><i class="dot used"></i>Used ${fmt(used)} L</span>
                <span><i class="dot left"></i>Remaining ${fmt(remaining)} L</span>
                ${hasPred ? `<span><i class="dot need"></i>Predicted need ${fmt(need)} L</span>` : ''}
            </div>

            <p class="balance-msg ${balState}">${balMsg}</p>
        </div>

        <div class="section">
            <div class="section-title">Overhead Tank Levels</div>
            <div class="tank-summary">
                <div><span>Total water available</span><strong>${fmt(total)} L <small style="font-size:0.72rem;font-weight:500;color:var(--text-2)">of ${fmt(capacityTotal)} L</small></strong></div>
                <div><span>Sum of individual tanks</span><strong>${fmt(tankTotal)} L</strong></div>
                <div><span>Predicted requirement today</span><strong>${hasPred ? fmt(need) + ' L' : 'Not yet predicted'}</strong></div>
                <div><span>Availability</span><strong style="color:${availColor}">${availText}</strong></div>
            </div>
            <div class="tanks">${tanks.map(tankCardHtml).join('')}</div>
        </div>

        <div class="section">
            <div class="section-head">
                <div class="section-title">Water Coolers</div>
            </div>
            <div class="cl-summary">
                <div class="cl-sum">
                    <div class="cl-sum-label">Coolers online</div>
                    <div class="cl-sum-value">${online}<small>of ${list.length}</small></div>
                </div>
                <div class="cl-sum">
                    <div class="cl-sum-label">Water in coolers</div>
                    <div class="cl-sum-value">${waterInC.toFixed(1)}<small>L</small></div>
                </div>
                <div class="cl-sum">
                    <div class="cl-sum-label">Average temperature</div>
                    <div class="cl-sum-value">${avgTemp === null ? '–' : avgTemp.toFixed(1)}<small>°C</small></div>
                </div>
                <div class="cl-sum">
                    <div class="cl-sum-label">Need attention</div>
                    <div class="cl-sum-value" style="color:${attention ? 'var(--warn)' : 'var(--safe)'}">${attention}<small>coolers</small></div>
                </div>
            </div>
            ${groups}
        </div>`;
}

async function loadDashboard() {
    const box   = document.getElementById('dashboard');
    const stamp = document.getElementById('lastUpdated');
    try {
        const d = await apiGet('/api/dashboard');
        applyLimits(d.limits);
        box.innerHTML = buildDashboard(d);
        lastGoodHtml = box.innerHTML;
        const s = fmtStamp(d.updatedAt);
        stamp.innerHTML = `<span class="pulse-dot"></span><span>Last updated ${esc(s || '–')}</span>`;
    } catch (err) {
        console.error('Dashboard load failed:', err);
        const heading = lastGoodHtml ? 'Live update failed' : 'Could not load the dashboard';
        const notice  = messageHtml('error', heading, err.message + ' Retrying automatically.');
        box.innerHTML = lastGoodHtml ? notice + lastGoodHtml : notice;
        stamp.innerHTML = '<span>Offline, retrying</span>';
    }
}

loadDashboard();
setInterval(loadDashboard, CONFIG.refreshMs);
