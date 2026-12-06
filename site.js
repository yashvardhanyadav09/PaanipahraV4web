/* =========================================================
   site.js : shared settings, API access and calculations
   Loaded by every page. Every live figure comes from the API.
   ========================================================= */

const API_BASE = 'https://paanipahrav4api.onrender.com';

const SITE = {
    name:          'Paani Pahra',
    placeName:     'Kharagpur, West Bengal',
    contactEmail:  'contact@example.com',   // replace with the real address
    contactMobile: '7050396586'
};

// Display settings. The alarm limits are replaced by the server values (applyLimits).
const CONFIG = {
    refreshMs:     30000,
    levelWarnPct:  50,     // cooler below this % of capacity: Attention
    levelAlarmL:   5,      // cooler below this many litres: Low water alarm (server value)
    tempNormalMin: 10,     // °C, target band
    tempNormalMax: 15,
    tempAlarmMin:  10,     // °C, outside this: Temperature alarm (server value)
    tempAlarmMax:  30,     // (server value)
    tdsNormalMax:  300,    // ppm
    tdsAlarmMax:   500,    // ppm, above this: RO TDS alarm (server value)
    tankWarnPct:   50,     // overhead tank below this %: Attention
    tankAlarmPct:  25      // overhead tank below this %: Critical
};

// Use the alarm limits the server stores (fn_alarm_limits, sent in /api/dashboard)
function applyLimits(limits) {
    if (!limits) return;
    const pick = (value, fallback) => (num(value) ?? fallback);
    CONFIG.tempAlarmMin = pick(limits.alarm_temp_low_c, CONFIG.tempAlarmMin);
    CONFIG.tempAlarmMax = pick(limits.alarm_temp_high_c, CONFIG.tempAlarmMax);
    CONFIG.levelAlarmL  = pick(limits.alarm_level_low_l, CONFIG.levelAlarmL);
    CONFIG.tdsAlarmMax  = pick(limits.alarm_tds_high_ppm, CONFIG.tdsAlarmMax);
}

/* ---------- API access ---------- */
const STATUS_TEXT = {
    404: 'The server could not find this data.',
    429: 'Too many requests. Please wait a moment.',
    503: 'The server is starting or cannot reach the database.'
};

// GET a JSON route from the API. Throws an Error with a plain-English message.
async function apiGet(path, timeoutMs = 15000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const res = await fetch(API_BASE + path, { signal: controller.signal, cache: 'no-store' });
        let body = null;
        try { body = await res.json(); } catch (e) { body = null; }
        if (!res.ok) {
            const detail = (body && body.error) || STATUS_TEXT[res.status] || '';
            throw new Error(('The server returned an error (HTTP ' + res.status + '). ' + detail).trim());
        }
        if (body === null) throw new Error('The server sent data that could not be read.');
        return body;
    } catch (err) {
        if (err.name === 'AbortError') throw new Error('The server did not respond in time.');
        if (err instanceof TypeError) throw new Error('The server cannot be reached. Check the internet connection.');
        throw err;
    } finally {
        clearTimeout(timer);
    }
}

/* ---------- Helpers ---------- */
function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

// Number, or null when the value is missing or not a number
function num(value) {
    if (value === null || value === undefined || value === '') return null;
    const x = Number(value);
    return isNaN(x) ? null : x;
}

// 1,234.5 style (Indian grouping); a dash when there is no value
function fmt(value, digits = 0) {
    const x = num(value);
    return x === null ? '–' : x.toLocaleString('en-IN', {
        minimumFractionDigits: digits, maximumFractionDigits: digits
    });
}

// Trims microseconds (Postgres) to milliseconds so every browser can read the date
function parseIso(iso) {
    if (!iso) return null;
    const d = new Date(String(iso).replace(/(\.\d{3})\d+/, '$1'));
    return isNaN(d) ? null : d;
}

const IST_FORMAT = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short',
    hour: '2-digit', minute: '2-digit', hour12: true
});

// "05 Dec, 11:30 pm" in India time, or null
function fmtStamp(iso) {
    const d = parseIso(iso);
    return d ? IST_FORMAT.format(d) : null;
}

function fmtUpdated(iso) {
    const s = fmtStamp(iso);
    return s ? 'Updated ' + s : 'No reading yet';
}

function messageHtml(kind, heading, detail) {
    return `<div class="msg-box ${kind}"><strong>${esc(heading)}</strong><div>${esc(detail)}</div></div>`;
}

const WORST = ['safe', 'warn', 'danger'];
const CHIP_TEXT   = { safe: 'Normal', warn: 'Attention', danger: 'Critical' };
const SAFETY_TEXT = { safe: 'Green', warn: 'Amber', danger: 'Red' };

// Header status: Online/Offline pill on top, alarm status chip below.
// Used by the cooler cards (dashboard.js) and the Live page band (live.js).
// systemOk = the cooler's controller sent data in the last 2 minutes.
function statusStackHtml(c, worst) {
    const online = !!c.systemOk;
    const tip = online ? 'Controller sent data in the last 2 minutes'
                       : 'No data from the controller for over 2 minutes';
    return `
        <div class="cc-status">
            <span class="cc-chip cc-sys ${online ? 'safe' : 'danger'}" title="${tip}"><i></i>${online ? 'Online' : 'Offline'}</span>
            <span class="cc-chip ${worst}">${CHIP_TEXT[worst]}</span>
        </div>`;
}

function worstOf(states) {
    return states.reduce((a, b) => WORST.indexOf(b) > WORST.indexOf(a) ? b : a, 'safe');
}

function tankState(pct) {
    return pct < CONFIG.tankAlarmPct ? 'danger' : pct < CONFIG.tankWarnPct ? 'warn' : 'safe';
}

/* ---------- Cooler calculations (one place for all cooler rules) ---------- */
const ALARM_DEFS = [
    ['levelLow',     'Low water level'],
    ['temperature',  'Cooler temperature'],
    ['tds',          'RO TDS high'],
    ['spillage',     'Water spillage'],
    ['misuse',       'Water misuse'],
    ['overcrowding', 'Overcrowding'],
    ['chaos',        'Chaos / tussle']
];

// c is one cooler object from the API (/api/dashboard coolers, or /api/coolers/<code>)
function evaluateCooler(c) {
    const level = num(c.levelL) ?? 0;
    const cap   = num(c.capacityL) ?? 0;
    const pct   = cap > 0 ? Math.min(100, level / cap * 100) : 0;
    const temp  = num(c.tempC);
    const tds   = num(c.tdsPpm);
    const flags = c.flags || {};

    const levelState = level < CONFIG.levelAlarmL ? 'danger'
                     : pct < CONFIG.levelWarnPct ? 'warn' : 'safe';

    const tempState = temp === null ? 'safe'
                    : (temp < CONFIG.tempAlarmMin || temp > CONFIG.tempAlarmMax) ? 'danger'
                    : (temp < CONFIG.tempNormalMin || temp > CONFIG.tempNormalMax) ? 'warn' : 'safe';

    const tdsState = tds === null ? 'safe'
                   : tds > CONFIG.tdsAlarmMax ? 'danger'
                   : tds > CONFIG.tdsNormalMax ? 'warn' : 'safe';

    const alarms = {
        levelLow:     levelState === 'danger',
        temperature:  tempState === 'danger',
        tds:          tdsState === 'danger',
        spillage:     !!flags.spillage,
        misuse:       !!flags.misuse,
        overcrowding: !!flags.overcrowding,
        chaos:        !!(flags.Chaos ?? flags.chaos)
    };
    const activeAlarms = ALARM_DEFS.filter(([k]) => alarms[k]).map(([, label]) => label);

    const worst = worstOf([
        levelState, tempState, tdsState,
        c.systemOk ? 'safe' : 'danger',
        activeAlarms.length ? 'danger' : 'safe'
    ]);

    return { pct, levelState, tempState, tdsState, alarms, activeAlarms, worst };
}
