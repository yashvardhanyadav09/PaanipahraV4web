/* =========================================================
   live.js : one cooler (live.html?cooler=C-1A)
   Data: GET /api/coolers/<code>  (limits from GET /api/dashboard)
   The camera frame is drawn once, so the video does not restart
   on each refresh; only the values are updated.
   ========================================================= */

const LIVE_REFRESH_MS = 10000;

let limitsLoaded = false;
let drawnCode    = null;    // cooler whose layout is on the page
let frameCode    = null;    // cooler whose camera frame is on the page

// Only https addresses are used in the frame (blocks javascript: and other schemes)
function safeVideoUrl(u) {
    try {
        const url = new URL(u);
        return url.protocol === 'https:' ? url.href : null;
    } catch (err) {
        return null;
    }
}

function detailRow(label, valueHtml) {
    return `<div><div class="lv-detail-label">${esc(label)}</div><div class="lv-detail-value">${valueHtml}</div></div>`;
}

function alarmTile(label, active) {
    return `
        <div class="alarm ${active ? 'is-alert' : ''}">
            <div class="alarm-name">${esc(label)}</div>
            <span class="badge ${active ? 'alert' : 'ok'}">${active ? 'Active' : 'Clear'}</span>
        </div>`;
}

function drawLayout() {
    document.getElementById('live').innerHTML = `
        <div id="lv-notice"></div>
        <div id="lv-band"></div>

        <div class="lv-grid">
            <div class="lv-panel">
                <div class="lv-panel-head"><div class="section-title">Live feed</div></div>
                <div id="lv-frame"></div>
            </div>
            <div class="lv-panel" id="lv-values"></div>
        </div>

        <div class="section" style="margin-top:0.8rem">
            <div class="section-head">
                <div class="section-title">Alarm status</div>
                <span id="lv-alarm-badge"></span>
            </div>
            <div class="lv-alarms" id="lv-alarms"></div>

            <div class="section-title" style="margin:1rem 0 0.5rem">Alarm thresholds</div>
            <div class="lv-thresholds">
                <div class="kv-row"><span>Low water level</span><strong>below ${fmt(CONFIG.levelAlarmL, 0)} L</strong></div>
                <div class="kv-row"><span>Water level caution</span><strong>below ${CONFIG.levelWarnPct}% of capacity</strong></div>
                <div class="kv-row"><span>Temperature normal</span><strong>${CONFIG.tempNormalMin} to ${CONFIG.tempNormalMax} °C</strong></div>
                <div class="kv-row"><span>Temperature alarm</span><strong>below ${CONFIG.tempAlarmMin} or above ${CONFIG.tempAlarmMax} °C</strong></div>
                <div class="kv-row"><span>RO TDS normal</span><strong>up to ${CONFIG.tdsNormalMax} ppm</strong></div>
                <div class="kv-row"><span>RO TDS alarm</span><strong>above ${CONFIG.tdsAlarmMax} ppm</strong></div>
            </div>
        </div>`;
}

function drawFrame(c) {
    if (frameCode === c.id) return;
    frameCode = c.id;
    const url = safeVideoUrl(c.videoUrl);
    document.getElementById('lv-frame').innerHTML = url
        ? `<div class="video-wrap">
               <iframe src="${esc(url)}" title="${esc(c.id)} live feed"
                       allow="encrypted-media; picture-in-picture" allowfullscreen></iframe>
           </div>
           <div class="lv-caption">Camera feed for ${esc(c.id)}</div>`
        : messageHtml('', 'No camera feed linked', 'The camera for this location has no stream address yet.');
}

function renderValues(c) {
    const e = evaluateCooler(c);
    const n = e.activeAlarms.length;
    const target = num(c.targetTempC);

    const band = document.getElementById('lv-band');
    band.className = `lv-band state-${e.worst}`;
    band.innerHTML = `
        <div>
            <h2 class="lv-band-title">${esc(c.id)}</h2>
            <div class="lv-band-sub">${esc([c.wing, c.floor].filter(Boolean).join(' · '))} · ${esc(fmtUpdated(c.updatedAt))}</div>
        </div>
        <div class="lv-band-right">
            <span class="lv-live-badge">LIVE</span>
            <span class="cc-chip ${e.worst}">${CHIP_TEXT[e.worst]}</span>
        </div>`;

    document.getElementById('lv-values').innerHTML = `
        <div class="lv-panel-head">
            <div class="section-title">Cooler status</div>
            <span class="badge ${n ? 'alert' : 'ok'}">${n ? n + ' active alarm' + (n > 1 ? 's' : '') : 'No alarms'}</span>
        </div>

        <div>
            <div class="lv-detail-label">Water level</div>
            <div class="lv-level-value">${fmt(c.levelL, 1)}<small>L</small></div>
            <div class="bar" style="margin-top:0.5rem"><span class="${e.levelState}" style="width:${e.pct.toFixed(1)}%"></span></div>
            <div class="lv-level-meta">${Math.round(e.pct)}% of ${fmt(c.capacityL)} L capacity</div>
        </div>

        <div class="cc-metrics" style="margin-top:0.85rem">
            <div class="cc-metric">
                <div class="cc-label">Consumption today</div>
                <div class="cc-value">${fmt(c.consumptionL, 1)}<small>L</small></div>
            </div>
            <div class="cc-metric">
                <div class="cc-label">RO TDS</div>
                <div class="cc-value ${e.tdsState}">${fmt(c.tdsPpm)}<small>ppm</small></div>
            </div>
            <div class="cc-metric">
                <div class="cc-label">Temperature</div>
                <div class="cc-value ${e.tempState}">${fmt(c.tempC, 1)}<small>°C</small></div>
            </div>
            <div class="cc-metric">
                <div class="cc-label">Safety</div>
                <div class="cc-value ${e.worst}">${SAFETY_TEXT[e.worst]}</div>
            </div>
            <div class="cc-metric wide">
                <div class="cc-label">System working</div>
                <div class="cc-value ${c.systemOk ? 'safe' : 'danger'}">${c.systemOk ? 'OK' : 'Fault'}</div>
            </div>
        </div>

        <div class="section-title" style="margin:1rem 0 0.5rem">Control</div>
        <div class="lv-detail-grid">
            ${detailRow('Cooler', `${c.coolerOn ? 'ON' : 'OFF'} · ${esc(c.coolerMode || 'AUTO')}`)}
            ${detailRow('RO', `${c.roOn ? 'ON' : 'OFF'} · ${esc(c.roMode || 'AUTO')}`)}
            ${detailRow('Target temperature', target === null ? '–' : fmt(target, 1) + ' °C')}
            ${detailRow('Capacity', fmt(c.capacityL) + ' L')}
            ${detailRow('Wing', esc(c.wing || '–'))}
            ${detailRow('Floor', esc(c.floor || '–'))}
        </div>`;

    document.getElementById('lv-alarm-badge').innerHTML =
        `<span class="badge ${n ? 'alert' : 'ok'}">${n ? n + ' active' : 'All clear'}</span>`;
    document.getElementById('lv-alarms').innerHTML =
        ALARM_DEFS.map(([key, label]) => alarmTile(label, e.alarms[key])).join('');
}

async function ensureLimits() {
    if (limitsLoaded) return;
    try {
        const d = await apiGet('/api/dashboard');
        applyLimits(d.limits);
        limitsLoaded = true;
    } catch (err) {
        console.warn('Alarm limits not loaded yet, using defaults:', err.message);
    }
}

async function loadLive() {
    const code = new URLSearchParams(location.search).get('cooler');
    const container = document.getElementById('live');

    if (!code) {
        document.title = 'Paani Pahra : Live View';
        container.innerHTML = messageHtml('error', 'No cooler selected', 'Open a cooler from the dashboard.');
        return;
    }

    await ensureLimits();
    try {
        const c = await apiGet('/api/coolers/' + encodeURIComponent(code));
        if (drawnCode !== code) {
            drawnCode = code;
            frameCode = null;
            drawLayout();
        }
        document.title = `Paani Pahra : ${c.id} Live View`;
        document.getElementById('lv-notice').innerHTML = '';
        drawFrame(c);
        renderValues(c);
    } catch (err) {
        console.error('Could not load cooler:', err);
        if (drawnCode === code) {
            document.getElementById('lv-notice').innerHTML = messageHtml('error', 'Live update failed',
                err.message + ' Showing the last values. Retrying automatically.');
        } else {
            container.innerHTML = messageHtml('error', 'Could not load this cooler', err.message);
        }
    }
}

loadLive();
setInterval(loadLive, LIVE_REFRESH_MS);
