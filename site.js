/* =========================================================
   Paani Pahra : shared site data and calculations
   Used by: live.html, weatherreport.html, aboutus.html
   Dummy values. Replace with API calls when the database is ready.
   ========================================================= */

const SITE = {
    name:         'Paani Pahra',
    tagline:      'AI Based RO Water Mgt System',
    contactEmail: 'contact@example.com',     // dummy, read from API later
    contactMobile: '7050396586'
};

const CONFIG = {
    defaultCapacityL: 20,     // cooler capacity when the API gives none
    levelWarnPct:     50,     // below this: Attention
    lowLevelPct:      25,     // below this: Low water level alarm
    tempNormalMin:    15,     // °C
    tempNormalMax:    25,     // °C
    tempAlarmMin:     10,     // °C, below this: temperature alarm
    tempAlarmMax:     30,     // °C, above this: temperature alarm
    tdsNormalMax:     300,    // ppm
    tdsAlarmMax:      500     // ppm, above this: RO TDS alarm
};

const COOLERS = [
    { id: 'Location01A', wing: 'Left Wing',  floor: 'G-Floor',      levelL: 7.3,  consumptionL: 0,  tdsPpm: 145, tempC: 12.3, systemOk: true,
      flags: { spillage: false, misuse: false, overcrowding: false, choke: false } },
    { id: 'Location02A', wing: 'Right Wing', floor: 'G-Floor',      levelL: 25,   consumptionL: 4,  tdsPpm: 138, tempC: 19,   systemOk: true,
      flags: { spillage: false, misuse: false, overcrowding: false, choke: false } },
    { id: 'Location01B', wing: 'Left Wing',  floor: 'First Floor',  levelL: 20,   consumptionL: 3,  tdsPpm: 152, tempC: 21,   systemOk: true,
      flags: { spillage: false, misuse: false, overcrowding: false, choke: false } },
    { id: 'Location02B', wing: 'Right Wing', floor: 'First Floor',  levelL: 23,   consumptionL: 2,  tdsPpm: 141, tempC: 20,   systemOk: true,
      flags: { spillage: false, misuse: false, overcrowding: false, choke: false } },
    { id: 'Location01C', wing: 'Left Wing',  floor: 'Second Floor', levelL: 20,   consumptionL: 5,  tdsPpm: 149, tempC: 22,   systemOk: true,
      flags: { spillage: false, misuse: false, overcrowding: false, choke: false } },
    { id: 'Location02C', wing: 'Right Wing', floor: 'Second Floor', levelL: 3.1,  consumptionL: 12, tdsPpm: 320, tempC: 31.5, systemOk: true,
      flags: { spillage: false, misuse: true,  overcrowding: false, choke: false } },
    { id: 'Location01D', wing: 'Left Wing',  floor: 'Third Floor',  levelL: 19,   consumptionL: 1,  tdsPpm: 147, tempC: 21,   systemOk: true,
      flags: { spillage: false, misuse: false, overcrowding: false, choke: false } },
    { id: 'Location02D', wing: 'Right Wing', floor: 'Third Floor',  levelL: 17.5, consumptionL: 2,  tdsPpm: 143, tempC: 27,   systemOk: true,
      flags: { spillage: false, misuse: false, overcrowding: false, choke: false } }
].map(c => ({
    ...c,
    capacityL: CONFIG.defaultCapacityL,
    updatedAt: new Date(2026, 10, 16, 21, 35),
    video: c.id.startsWith('Location01') ? 'https://www.youtube.com/embed/tgbNymZ7vqY'
                                         : 'https://www.youtube.com/embed/5qap5aO4i9A'
}));

const ALARM_DEFS = [
    ['waterLevel',   'Low water level'],
    ['temperature',  'Cooler temperature'],
    ['tds',          'RO TDS high'],
    ['spillage',     'Water spillage'],
    ['misuse',       'Water misuse'],
    ['overcrowding', 'Overcrowding'],
    ['choke',        'Choke']
];

const WORST_ORDER = ['safe', 'warn', 'danger'];
const CHIP_TEXT   = { safe: 'Normal', warn: 'Attention', danger: 'Critical' };
const SAFETY_TEXT = { safe: 'Green', warn: 'Amber', danger: 'Red' };
const MONTHS      = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

function esc(value) {
    return String(value).replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
}

function fmt(n) { return Number(n).toLocaleString('en-IN'); }

// "16 Nov, 09:35 pm"
function stampLong(d) {
    let h = d.getHours();
    const ampm = h >= 12 ? 'pm' : 'am';
    h = h % 12 || 12;
    const mi = String(d.getMinutes()).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${dd} ${MONTHS[d.getMonth()]}, ${String(h).padStart(2, '0')}:${mi} ${ampm}`;
}

function worstOf(states) {
    return [...states].sort((a, b) => WORST_ORDER.indexOf(b) - WORST_ORDER.indexOf(a))[0];
}

// Calculates every figure, alarm and status for one cooler
function evaluateCooler(c) {
    const pct = Math.min(100, (c.levelL / c.capacityL) * 100);

    const levelState = pct < CONFIG.lowLevelPct ? 'danger'
                     : pct < CONFIG.levelWarnPct ? 'warn' : 'safe';

    const tempState = (c.tempC < CONFIG.tempAlarmMin || c.tempC > CONFIG.tempAlarmMax) ? 'danger'
                    : (c.tempC < CONFIG.tempNormalMin || c.tempC > CONFIG.tempNormalMax) ? 'warn' : 'safe';

    const tdsState = c.tdsPpm > CONFIG.tdsAlarmMax ? 'danger'
                   : c.tdsPpm > CONFIG.tdsNormalMax ? 'warn' : 'safe';

    const alarms = {
        waterLevel:   levelState === 'danger',
        temperature:  tempState === 'danger',
        tds:          tdsState === 'danger',
        spillage:     !!c.flags.spillage,
        misuse:       !!c.flags.misuse,
        overcrowding: !!c.flags.overcrowding,
        choke:        !!c.flags.choke
    };
    const activeAlarms = ALARM_DEFS.filter(([k]) => alarms[k]).map(([, label]) => label);

    const worst = worstOf([levelState, tempState, tdsState,
                           c.systemOk ? 'safe' : 'danger',
                           activeAlarms.length ? 'danger' : 'safe']);

    return { pct, levelState, tempState, tdsState, alarms, activeAlarms, worst, safety: worst };
}
