/* ══════════════════════════ 27 · Datenquelle: Neuschnee-Prognose (Powder) ══════════════════════════
   Datenspiegel der Windsack-Aktion (powder.json): Neuschnee in cm je Powdertag an 79 Referenzorten der Schweiz
   (Modell MeteoSchweiz ICON, weiter voraus das Standardmodell von Open-Meteo). Ein Powdertag zählt die 24 Stunden
   bis 8 Uhr Schweizer Zeit des genannten Tages. Die Orte stehen in derselben Reihenfolge wie im Spiegel. */
const Powder = (() => {
  const REGIONS = ['Unterwallis', 'Oberwallis', 'Waadt und Freiburg', 'Berner Oberland', 'Zentralschweiz', 'Glarus und St. Gallen', 'Nordbünden', 'Mittelbünden', 'Engadin und Südtäler', 'Tessin', 'Jura'];
  // [Name, Gebiet (Index in REGIONS), Breite, Länge, Höhe des Skigeländes in m]
  const PLACES = [
    ['Champéry', 0, 46.18, 6.87, 1800], ['Verbier', 0, 46.10, 7.23, 2200], ['Grosser St. Bernhard', 0, 45.95, 7.21, 2200], ['Ovronnaz', 0, 46.20, 7.17, 2000],
    ['Arolla', 0, 46.03, 7.48, 2400], ['Zinal', 0, 46.13, 7.63, 2300], ['Crans-Montana', 0, 46.31, 7.48, 2100],
    ['Zermatt', 1, 46.02, 7.75, 2500], ['Saas-Fee', 1, 46.11, 7.93, 2400], ['Simplon', 1, 46.25, 8.03, 2100], ['Lötschental', 1, 46.41, 7.80, 2100],
    ['Leukerbad', 1, 46.38, 7.63, 2100], ['Bettmeralp', 1, 46.39, 8.06, 2200], ['Binntal', 1, 46.36, 8.18, 2100], ['Goms', 1, 46.49, 8.26, 2000],
    ['Les Diablerets', 2, 46.35, 7.16, 1900], ['Les Mosses', 2, 46.40, 7.10, 1700], ['Moléson', 2, 46.55, 7.02, 1600], ['Jaun', 2, 46.61, 7.28, 1600],
    ['Gstaad', 3, 46.47, 7.29, 1800], ['Lenk', 3, 46.46, 7.44, 1900], ['Adelboden', 3, 46.49, 7.56, 1900], ['Kandersteg', 3, 46.49, 7.67, 2000],
    ['Diemtigtal', 3, 46.58, 7.50, 1700], ['Gantrisch', 3, 46.71, 7.44, 1600], ['Mürren', 3, 46.56, 7.89, 2100], ['Grindelwald', 3, 46.62, 8.03, 2100],
    ['Hasliberg', 3, 46.74, 8.17, 1900], ['Grimsel', 3, 46.57, 8.33, 2200],
    ['Sörenberg', 4, 46.82, 8.03, 1600], ['Melchsee-Frutt', 4, 46.77, 8.27, 2000], ['Engelberg', 4, 46.82, 8.40, 2000], ['Andermatt', 4, 46.63, 8.59, 2200],
    ['Realp', 4, 46.60, 8.50, 2200], ['Urnerboden', 4, 46.89, 8.90, 1800], ['Stoos', 4, 46.98, 8.66, 1600], ['Hoch-Ybrig', 4, 47.02, 8.79, 1600], ['Rigi', 4, 47.05, 8.48, 1500],
    ['Braunwald', 5, 46.94, 9.00, 1700], ['Elm', 5, 46.92, 9.17, 1800], ['Flumserberg', 5, 47.09, 9.28, 1700], ['Pizol', 5, 46.98, 9.43, 2000],
    ['Wildhaus', 5, 47.20, 9.35, 1600], ['Alpstein', 5, 47.25, 9.32, 1700],
    ['St. Antönien', 6, 46.97, 9.81, 2000], ['Klosters', 6, 46.87, 9.88, 2100], ['Davos', 6, 46.80, 9.84, 2300], ['Arosa', 6, 46.78, 9.68, 2200],
    ['Lenzerheide', 6, 46.73, 9.56, 2100], ['Flims-Laax', 6, 46.84, 9.28, 2200], ['Obersaxen', 6, 46.75, 9.10, 1900], ['Disentis', 6, 46.70, 8.85, 2200], ['Sedrun', 6, 46.68, 8.77, 2100],
    ['Vals', 7, 46.62, 9.18, 2200], ['Safiental', 7, 46.68, 9.32, 2000], ['Savognin', 7, 46.60, 9.60, 2100], ['Bivio', 7, 46.47, 9.65, 2300],
    ['Splügen', 7, 46.55, 9.32, 2100], ['Avers', 7, 46.45, 9.58, 2400], ['San Bernardino', 7, 46.46, 9.19, 2000],
    ['St. Moritz', 8, 46.50, 9.84, 2500], ['Maloja', 8, 46.40, 9.69, 2200], ['Bernina', 8, 46.42, 10.02, 2500], ['Zuoz', 8, 46.60, 9.96, 2300],
    ['Scuol', 8, 46.80, 10.30, 2200], ['Samnaun', 8, 46.94, 10.36, 2300], ['Val Müstair', 8, 46.62, 10.36, 2200], ['Poschiavo', 8, 46.33, 10.06, 2100],
    ['Airolo', 9, 46.53, 8.61, 2000], ['Bedretto', 9, 46.49, 8.47, 2100], ['Bosco Gurin', 9, 46.32, 8.49, 1900], ['Robiei', 9, 46.44, 8.51, 2100],
    ['Campo Blenio', 9, 46.56, 8.94, 1900], ['Carì', 9, 46.50, 8.82, 1900],
    ['Chasseral', 10, 47.13, 7.06, 1400], ['Weissenstein', 10, 47.25, 7.51, 1200], ['Chasseron', 10, 46.85, 6.54, 1300], ['Mont Tendre', 10, 46.60, 6.31, 1400], ['La Dôle', 10, 46.43, 6.10, 1400],
  ];

  /* → {at (ms), model, days:['YYYY-MM-DD'], far:[bool je Tag: Fernsicht, unsicher], places:[{name, region, lat, lon, ele, cm:[cm je Tag|null]}]} */
  const load = U.cached(async () => {
    const j = await U.retry(() => U.fetchJSON(CFG.url.mirror('powder.json'), { timeout: 20000 }));
    if (!j || !Array.isArray(j.days) || !Array.isArray(j.pts) || j.pts.length !== PLACES.length) throw new Error('Neuschnee-Prognose nicht lesbar');
    const places = PLACES.map(([name, reg, lat, lon, ele], i) => ({ name, region: REGIONS[reg], lat, lon, ele, cm: j.days.map((_, d) => { const v = (j.pts[i] || [])[d]; return Number.isFinite(v) ? v : null; }) }));
    return { at: Date.parse(j.at) || null, model: j.model || '', days: j.days, far: j.days.map((_, d) => !!(j.far && j.far[d])), places };
  }, 30 * 60e3);

  return { load };
})();
