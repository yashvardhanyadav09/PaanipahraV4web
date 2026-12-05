/* =========================================================
   weather.js : weather report (weatherreport.html)
   Data from the API (database), not from a third-party key:
     GET /api/weather/current   latest observation
     GET /api/weather           daily forecast
   ========================================================= */

const WEATHER_REFRESH_MS = 600000;   // 10 minutes
const DAY_NAMES   = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

let lastGoodHtml = '';

// 'YYYY-MM-DD' to a local date (noon avoids any day shift)
function dateOnly(iso) {
    const [y, m, d] = String(iso).split('-').map(Number);
    return new Date(y, m - 1, d, 12);
}

function statHtml(label, valueHtml) {
    return `<div class="wx-stat"><span class="wx-stat-label">${esc(label)}</span><span class="wx-stat-value">${valueHtml}</span></div>`;
}

function buildWeather(now, days) {
    const cards = days.slice(0, 3).map(day => {
        const dt = dateOnly(day.forecast_date);
        const rain = num(day.rainfall_mm_expected);
        return `
            <div class="wx-day">
                <div class="wx-day-head">
                    <div>
                        <div class="wx-day-name">${DAY_NAMES[dt.getDay()]}</div>
                        <div class="wx-day-date">${dt.getDate()} ${MONTH_NAMES[dt.getMonth()]}</div>
                    </div>
                </div>
                <div class="wx-day-desc">${esc(day.weather_description || '')}</div>
                <div class="wx-range">
                    <span class="wx-max">${fmt(day.max_temp_c)}°<small>max</small></span>
                    <span class="wx-min">${fmt(day.min_temp_c)}°<small>min</small></span>
                </div>
                <div class="wx-rain">Chance of rain: ${fmt(day.rain_probability_pct)}%${rain ? ' · ' + fmt(rain, 1) + ' mm expected' : ''}</div>
            </div>`;
    }).join('');

    return `
        <div class="wx-hero">
            <div class="wx-main">
                <div class="wx-place">${esc(SITE.placeName)}</div>
                <div class="wx-row">
                    <div class="wx-temp">${fmt(now.temperature_c, 1)}<small>°C</small></div>
                </div>
                <div class="wx-desc">${esc(now.weather_condition || '')}</div>
            </div>

            <div class="section" style="margin-bottom:0">
                <div class="section-title">Current conditions</div>
                <div class="wx-grid">
                    ${statHtml('Humidity', `${fmt(now.humidity_pct)}<small>%</small>`)}
                    ${statHtml('Wind', `${fmt(now.wind_speed_kmh, 1)}<small>km/h</small>`)}
                    ${statHtml('Cloud cover', `${fmt(now.cloud_cover_pct)}<small>%</small>`)}
                    ${statHtml('Rainfall', `${fmt(now.rainfall_mm, 1)}<small>mm</small>`)}
                </div>
            </div>
        </div>

        <div class="section">
            <div class="section-title">3-day outlook</div>
            ${cards
                ? `<div class="wx-days" style="margin-top:0.75rem">${cards}</div>`
                : `<div class="msg-box" style="margin-top:0.75rem">Forecast not available right now.</div>`}
        </div>`;
}

async function loadWeather() {
    const box   = document.getElementById('weather');
    const stamp = document.getElementById('wxUpdated');
    try {
        const [now, days] = await Promise.all([
            apiGet('/api/weather/current'),
            apiGet('/api/weather')
        ]);
        box.innerHTML = buildWeather(now, days);
        lastGoodHtml = box.innerHTML;
        stamp.innerHTML = `<span class="pulse-dot"></span><span>Observed ${esc(fmtStamp(now.observed_at) || '–')}</span>`;
    } catch (err) {
        console.error('Weather load failed:', err);
        const heading = lastGoodHtml ? 'Weather update failed' : 'Weather could not be loaded';
        const notice  = messageHtml('error', heading, err.message + ' Retrying automatically.');
        box.innerHTML = lastGoodHtml ? notice + lastGoodHtml : notice;
        stamp.innerHTML = '<span>Weather unavailable</span>';
    }
}

loadWeather();
setInterval(loadWeather, WEATHER_REFRESH_MS);
