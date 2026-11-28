// Solar yield forecast for Greg's EG4 system — Plant City, FL.
// Source: Open-Meteo (free, no key). Tuned 2026-11-28 against EG4 actuals Oct 2025–Nov 2026
// (see TECO\Front_Watch_Tuning). Used by the dashboard Weather Watch AND the Winter Front Watch task.
const LAT = 28.0174, LON = -82.1254;
const KWH_PER_MJ = 2.73;   // EG4 daily kWh per MJ/m² of forecast sun (fall 2026 fit, 4-battery era)
const GRAY_KWH = 25;       // forecast under this = gray day (Open-Meteo reads high on the darkest days)

export default async () => {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${LAT}&longitude=${LON}` +
    `&daily=shortwave_radiation_sum,temperature_2m_max,temperature_2m_min,precipitation_probability_max` +
    `&temperature_unit=fahrenheit&timezone=America%2FNew_York&forecast_days=7`;
  const headers = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=900' };
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error('open-meteo ' + r.status);
    const D = (await r.json()).daily;
    const days = D.time.map((date, i) => {
      const kwh = Math.round((D.shortwave_radiation_sum[i] || 0) * KWH_PER_MJ);
      return { date, kwh, hi: Math.round(D.temperature_2m_max[i]), lo: Math.round(D.temperature_2m_min[i]),
               pop: D.precipitation_probability_max[i], gray: kwh < GRAY_KWH };
    });
    // 2+ consecutive gray days = top off the evening before the first one
    const fronts = []; let run = [];
    days.forEach((d, i) => {
      if (d.gray) run.push(d);
      if ((!d.gray || i === days.length - 1) && run.length) { if (run.length >= 2) fronts.push(run); run = []; }
    });
    const prev = s => { const t = new Date(s + 'T12:00:00'); t.setDate(t.getDate() - 1); return t.toISOString().slice(0, 10); };
    const frontsOut = fronts.map(r => ({ start: r[0].date, days: r.length, kwh: r.map(d => d.kwh), remindDate: prev(r[0].date) }));
    const text = [
      `SOLAR FORECAST (Open-Meteo, EG4-calibrated) — Plant City — ${new Date().toISOString()}`,
      `Gray day = forecast under ${GRAY_KWH} kWh. Top-off trigger = 2+ gray days in a row.`,
      ...days.map(d => `${d.date}: ${d.kwh} kWh, high ${d.hi}F, low ${d.lo}F, rain ${d.pop}%${d.gray ? ' — GRAY' : ''}`),
      frontsOut.length ? frontsOut.map(f => `TOP-OFF TRIGGER: ${f.days} gray days starting ${f.start} (${f.kwh.join(', ')} kWh) — remind ${f.remindDate} 12:00 PM`).join('\n')
                       : 'TOP-OFF TRIGGER: none in the next 7 days'
    ].join('\n');
    return Response.json({ source: 'open-meteo', updated: new Date().toISOString(), kwhPerMJ: KWH_PER_MJ, grayBelowKWh: GRAY_KWH,
                           days, fronts: frontsOut, text }, { headers });
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 502, headers });
  }
};
