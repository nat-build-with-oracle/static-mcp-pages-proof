# Simulation model: how the battery and panel numbers are made (วิธีจำลองแบตและแผง)
คำนวณยังไง แบตชาร์จและจ่ายไฟตามลำดับไหน
Typical day of a month = hour-by-hour mean of every day of that month.
More panels scale today's solar: panels x panel watts / today's kWp, then clip at the inverter AC limit.
Order each hour: solar feeds the house first. Extra solar charges the battery up to 0.5C, one-way efficiency sqrt(0.92). What the battery can't take is surplus (exported or wasted, depending on the meter; this house is zero export, so wasted).
At night the battery feeds the house within the same limits; the rest is bought from the grid.
Usable battery = kWh x 90 %. The day runs 4 times and the 4th is reported, so the battery starts the day where a real one would.
Same model as the open-source solar_sim.py (solar-study-skills).
