#!/usr/bin/env python3
"""Write the home-solar soul's notes from a SCRUBBED hours.json (the public site's battery/hours.json).

Usage: python3 make_content.py HOURS.json SOLAR_SIM_DIR
  HOURS.json     scrubbed export: no coordinates, house use averaged per month (see /solar-public-scrub)
  SOLAR_SIM_DIR  folder holding solar_sim.py (solar-study-skills/scripts)

One note per month plus overview, model and battery-decision notes. Energy units only, no money.
"""
import sys, pathlib
sys.path.insert(0, sys.argv[2])
import solar_sim as S

h = S.load(sys.argv[1])
out = pathlib.Path(__file__).parent / 'content'
for f in out.glob('*.md'):
    f.unlink()
months = S.months_of(h)
PANELS_NOW, AC_NOW, BIG, AC_BIG, PACK = round(h['kwp_now'] * 1000 / h['panel_w']), h['ac_now'], 17, 10, 16
EN = 'January February March April May June July August September October November December'.split()
TH = 'มกราคม กุมภาพันธ์ มีนาคม เมษายน พฤษภาคม มิถุนายน กรกฎาคม สิงหาคม กันยายน ตุลาคม พฤศจิกายน ธันวาคม'.split()
full = [m for m in months if S.typical(h, m)['n'] >= 20]
W = lambda name, text: (out / name).write_text(text.strip() + '\n')

def row(s):
    d = s['day']
    return f"{d['pv']:.1f} kWh solar, {d['buy']:.1f} kWh bought, {d['from_bat']:.1f} kWh from battery, {d['extra']:.1f} kWh surplus, battery {'fills' if d['full'] else 'does not fill'}"

for m in months:
    T = S.typical(h, m)
    now = S.simulate(h, m, PANELS_NOW, 0, AC_NOW)
    peak = max(range(24), key=lambda i: T['pv'][i])
    en, th = EN[int(m[5:7]) - 1], TH[int(m[5:7]) - 1]
    lines = [f"# Solar month {m}: {en} {m[:4]} typical day ({th} {int(m[:4]) + 543})",
             f"Typical day of {en} {m[:4]} ({m}, {th} {int(m[:4]) + 543}) from {T['n']} days ({T['src']}).",
             f"House use {sum(T['use']):.1f} kWh/day (month average, hour shape kept). Today's panels ({PANELS_NOW} x {h['panel_w']} W = {h['kwp_now']} kWp, inverter {AC_NOW} kW) made {sum(T['pv']):.1f} kWh/day, peak around {peak:02d}:00 at {T['pv'][peak]:.2f} kW.",
             f"Today, no battery: {row(now)}.",
             f"With {BIG} panels ({BIG * h['panel_w'] / 1000:.2f} kWp), inverter {AC_BIG} kW:"]
    for packs in range(4):
        s = S.simulate(h, m, BIG, packs * PACK, AC_BIG)
        lines.append(f"- {packs} battery pack{'s' if packs != 1 else ''} ({packs * PACK} kWh): {row(s)}.")
    lines.append(f"Hourly solar kW (00-23): {' '.join(f'{v:.2f}' for v in T['pv'])}")
    lines.append(f"Hourly use kW (00-23): {' '.join(f'{v:.2f}' for v in T['use'])}")
    W(f'month-{m}.md', '\n'.join(lines))

def yr(panels, kwh, ac):
    last = full[-12:]
    return sum(S.simulate(h, m, panels, kwh, ac)['day']['buy'] for m in last) / len(last), last

lines = ['# Battery decision: how many 16 kWh packs with 17 panels (ควรซื้อแบตกี่ก้อน)',
         'ควรเพิ่มแบตเตอรี่กี่ก้อนดี แบตก้อนละ 16 kWh กับแผง 17 แผง ซื้อไฟจากการไฟฟ้าวันละเท่าไร',
         'Panels rarely change; the open decision is how many battery packs (16 kWh each, 90 % usable) to add.',
         f'Average kWh bought per day over the last 12 full months, {BIG} panels, inverter {AC_BIG} kW (simple mean of monthly typical days):']
for packs in range(4):
    b, last = yr(BIG, packs * PACK, AC_BIG)
    lines.append(f'- {packs} pack{"s" if packs != 1 else ""} ({packs * PACK} kWh): {b:.1f} kWh/day')
b0, last = yr(PANELS_NOW, 0, AC_NOW)
lines.append(f'- today ({PANELS_NOW} panels, no battery): {b0:.1f} kWh/day')
wet = [m for m in last if S.simulate(h, m, BIG, 2 * PACK, AC_BIG)['day']['buy'] > 1]
lines.append(f"Months {last[0]} to {last[-1]}. Months that still buy more than 1 kWh/day with 2 packs: {', '.join(wet) or 'none'} (cloudy months: the panels, not the battery, are the limit, so a 3rd pack does not help).")
lines.append('A typical day hides bad days: "fills on the typical day" is not "fills every day".')
W('battery-decision.md', '\n'.join(lines))

W('overview.md', f"""
# Home solar overview: the system and the data (ภาพรวมระบบโซลาร์และข้อมูล)
บ้านนี้มีแผงกี่แผง inverter เท่าไร ข้อมูลมาจากไหน กี่วัน
One house with rooftop solar. Location removed on purpose.
Panels today: {PANELS_NOW} x {h['panel_w']} W = {h['kwp_now']} kWp. Inverter AC limit {AC_NOW} kW. No battery yet.
Data: {len(h['days'])} days of hourly solar and house use, {h['days'][0]['d']} to {h['days'][-1]['d']}, months {months[0]} to {months[-1]}.
Each day is labelled measured, model (solar modelled when the inverter was throttled for zero export) or daily+shape (only a daily total existed).
House use is averaged per month for privacy, so single days are not the real day.
Energy units only (kWh, kW). No money: tariffs and metering rules are not part of this data.
""")
W('model.md', """
# Simulation model: how the battery and panel numbers are made (วิธีจำลองแบตและแผง)
คำนวณยังไง แบตชาร์จและจ่ายไฟตามลำดับไหน
Typical day of a month = hour-by-hour mean of every day of that month.
More panels scale today's solar: panels x panel watts / today's kWp, then clip at the inverter AC limit.
Order each hour: solar feeds the house first. Extra solar charges the battery up to 0.5C, one-way efficiency sqrt(0.92). What the battery can't take is surplus (exported or wasted, depending on the meter; this house is zero export, so wasted).
At night the battery feeds the house within the same limits; the rest is bought from the grid.
Usable battery = kWh x 90 %. The day runs 4 times and the 4th is reported, so the battery starts the day where a real one would.
Same model as the open-source solar_sim.py (solar-study-skills).
""")
print(len(list(out.glob('*.md'))), 'notes')
