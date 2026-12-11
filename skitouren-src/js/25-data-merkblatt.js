/* ══════════════════════════ 25 · Merkblatt «Achtung Lawinen!» (Inhalte) ══════════════════════════
   Einzige Textquelle für «Vor Ort» und «Wissen»: SLF/KAT-Merkblatt «Achtung Lawinen!», 8. Ausgabe 2022.
   Texte sinngemäss und gekürzt übernommen, nichts dazuerfunden. Reine Daten, kein DOM. */
const Merkblatt = (() => {
  const source = 'Merkblatt «Achtung Lawinen!» (SLF/KAT 2022)';

  /* Lawinengefahrenskala (Kurzfassung) */
  const levels = {
    1: { title: 'Allgemein günstige Lawinensituation', desc: 'Es sind keine Alarmzeichen feststellbar. Lawinen können nur vereinzelt, vor allem an extrem steilen Hängen ausgelöst werden.', rec: 'Extrem steile Hänge einzeln befahren und Absturzgefahr beachten.', freq: 'Für etwa 20 % des Winters prognostiziert. Rund 5 % aller Todesopfer.' },
    2: { title: 'Mehrheitlich günstige Lawinensituation', desc: 'Alarmzeichen können vereinzelt auftreten. Lawinen können vor allem an sehr steilen Hängen der im Lawinenbulletin angegebenen Expositionen und Höhenlagen ausgelöst werden. Grössere spontane Lawinen sind nicht zu erwarten.', rec: 'Vorsichtige Routenwahl, vor allem an Hängen der im Lawinenbulletin angegebenen Expositionen und Höhenlagen. Sehr steile Hänge einzeln befahren. Besondere Vorsicht bei ungünstigem Schneedeckenaufbau (Altschneeproblem).', freq: 'Für etwa 50 % des Winters prognostiziert. Rund 30 % aller Todesopfer.' },
    3: { title: 'Kritische Lawinensituation', desc: 'Wummgeräusche und Risse sind typisch. Lawinen können vor allem an Steilhängen der im Lawinenbulletin angegebenen Expositionen und Höhenlagen leicht ausgelöst werden. Spontane Lawinen und Fernauslösungen sind möglich.', rec: 'Für Wintersportler kritischste Situation! Optimale Routenwahl und Anwendung von risikomindernden Massnahmen sind nötig. Sehr steile Hänge der im Lawinenbulletin angegebenen Expositionen und Höhenlagen meiden. Unerfahrenen wird empfohlen, auf den geöffneten Abfahrten und Routen zu bleiben.', freq: 'Für etwa 30 % des Winters prognostiziert. Rund 50 % aller Todesopfer.' },
    4: { title: 'Sehr kritische Lawinensituation', desc: 'Spontane und oft auch sehr grosse Lawinen sind wahrscheinlich. An vielen Steilhängen können Lawinen leicht ausgelöst werden. Fernauslösungen sind typisch. Wummgeräusche und Risse sind häufig.', rec: 'Sich auf mässig steiles Gelände beschränken. Auslaufbereiche sehr grosser Lawinen beachten. Unerfahrene bleiben auf den geöffneten Abfahrten und Routen.', freq: 'Für wenige Tage des Winters prognostiziert. Rund 10 % aller Todesopfer.' },
    5: { title: 'Ausserordentliche Lawinensituation', desc: 'Viele sehr grosse und extrem grosse spontane Lawinen sind zu erwarten. Diese können Strassen und Siedlungen in Tallagen erreichen.', rec: 'Verzicht auf Schneesport abseits geöffneter Abfahrten und Routen empfohlen.', freq: 'Wird sehr selten prognostiziert. Etwa 1 % aller Todesopfer.' },
  };

  /* GRM: Zonen (Index 0 grün, 1 orange, 2 rot wie CFG.risk) */
  const zones = [
    { name: 'Tiefe Gefahr', lead: 'Relativ sicher, wenn keine speziellen Gefahrenzeichen.', points: [] },
    { name: 'Erhöhte Gefahr', lead: 'Vorsicht! Erfahrung!', points: ['Detaillierte Beurteilung notwendig', 'Defensives Verhalten', 'Risikomindernde Massnahmen', 'Unerfahrene sollten diesen Bereich meiden', 'Ausbildung und Erfahrung notwendig'] },
    { name: 'Hohe Gefahr', lead: 'Verzicht empfohlen!', points: [] },
  ];
  // Massgebender Hangbereich je Gefahrenstufe (Reihenfolge wie CFG.grm.radiusM)
  const areas = [
    { levels: 'gering, mässig', text: 'Bereich der Spur' },
    { levels: 'erheblich', text: 'Ganzer Hang' },
    { levels: 'gross', text: 'Ganzer Hang inkl. Auslaufbereich' },
  ];
  const grm = {
    intro: 'Einfacher Check durch Verknüpfen von Lawinengefahrenstufe, Hangneigung und Hanglage (günstig / ungünstig). Die GRM ist eine grobe Beurteilung der Lawinenauslösewahrscheinlichkeit (Gefahr). Für die Bewertung des Risikos müssen auch die Konsequenzen betrachtet werden (RiskCheck).',
    rules: [
      'Beurteilt wird die steilste Stelle (ca. 20 m × 20 m) im massgebenden Hangbereich.',
      'Günstige Hanglagen: Bei Hängen ausserhalb der im Lawinenbulletin erwähnten Expositionen oder Höhenlagen kann in der Regel von der nächst tieferen Gefahrenstufe ausgegangen werden.',
      'Ungünstige Hanglagen sind oft Hänge der im Lawinenbulletin angegebenen Expositionen und Höhenlagen.',
      'Gelände ab 30° ist potentielles Lawinengelände.',
      'Steilhänge oberhalb und auch unterhalb der Route beachten, vor allem ab erheblich.',
    ],
    gradient: 'Die Gefahrenstufen gehen kontinuierlich ineinander über; Unterstufen (−, =, +) zeigen, ob die Gefahr eher im unteren, mittleren oder oberen Bereich der Stufe liegt (nur bei trockenen Lawinen).',
    note: 'Alternativ können automatisierte Beurteilungen beigezogen werden (z. B. Skitourenguru.ch).',
  };

  /* Gelände */
  const terrain = {
    classes: ['Mässig steil: flacher als 30°', 'Steil: steiler oder gleich 30°', 'Sehr steil: steiler als 35°', 'Extrem steil: steiler als 40°'],
    slope: ['Damit Schneebrettlawinen entstehen können, muss der Hang mindestens 30° steil sein.', 'Je steiler desto gefährlicher.', 'Die meisten Schneebrettlawinen lösen sich zwischen 35° und 45° Hangneigung. Sie können auch aus dem Flachen ausgelöst werden (Fernauslösung). Lawinenauslaufbereiche beachten!', 'Zur Bestimmung der Hangneigung eignen sich Hangneigungskarten mit eingefärbten Hangneigungsklassen.'],
    aspect: ['Schattenhänge (kalt) weisen oft einen schwächeren Schneedeckenaufbau auf als Sonnenhänge.', 'Sonnenhänge können vor allem kurzfristig bei starker Erwärmung kritisch werden.', 'Coupiertes Gelände ermöglicht eher eine günstigere Routenwahl. Rücken sind meist günstiger als Mulden.', 'Lichter Wald schützt nicht vor Lawinen.', 'Kammnahe Hänge sind oft nach Neuschnee und Wind problematisch.', 'Bei einem Wechsel der Geländeform oder der Exposition ändert sich oft auch der Schneedeckenaufbau, und zwar innerhalb weniger Meter.'],
    estimate: ['Spitzkehren nötig: > ca. 30°', 'Schutthalden unterhalb von Felswänden: um 35°', 'Steilgelände felsdurchsetzt, Moränen: > ca. 40°', 'Messen: mit gleich langen Stöcken oder Hangneigungsmesser.'],
    typical: 'Typisches Lawinengelände: zwischen 35° und 45° steil, relativ gleichförmig, leicht muldenförmig.',
    size: ['Wie gross ist der Hang, läuft er nach unten aus?', 'Besteht Absturzgefahr oder eine erhöhte Verletzungsgefahr, z. B. an Bäumen oder Felsblöcken?', 'Droht eine grosse Verschüttungstiefe, z. B. in Löchern oder Bachgräben?'],
  };

  /* Entstehung von Schneebrettlawinen */
  const slab = {
    lead: 'Die gefährlichste Lawinenart für Wintersportler. Sie entstehen durch einen Bruch in einer Schwachschicht (Initialbruch). Wird die Schwachschicht durch geeigneten brettartigen Schnee überlagert, kann sich der Bruch ausbreiten und eine ganze Schneetafel lösen. Ist der Hang genügend steil, gleitet sie als Schneebrettlawine ab.',
    needs: ['Ungünstige Schichtung: Schneebrett (gebundener Schnee) über Schwachschicht (weich, grobkörnig, geringe Kohäsion)', 'Zusatzlast als Auslöser (Bruchinitiierung)', 'Genügend flächige Verbreitung der ungünstigen Schichtung (Bruchausbreitung)', 'Genügend steiler Hang (> 30°)'],
    other: ['Lockerschneelawinen beginnen punktförmig und lösen sich häufig in Gelände steiler als 40°. Sie sind langsam und bilden sich vor allem aus ungebundenem Neuschnee oder Nassschnee. Nasse Lockerschneelawinen sind gefährlicher, da sie oft grösser sind und der Schnee schwer ist.', 'Gleitschneelawinen entstehen aufgrund eines Reibungsverlustes der Schneedecke auf glattem Untergrund; der Schnee muss am Übergang zum Boden feucht sein. Sie können nicht durch Wintersportler ausgelöst werden.'],
  };

  /* Typische Lawinenprobleme (Tabelle des Merkblatts) */
  const problems = {
    new_snow: {
      action: 'abwarten', duration: '1–3 Tage', grm: { text: 'Nützlich', tone: 'ok' },
      what: 'Der Neuschnee kann als Schneebrettlawine abgleiten.',
      signs: ['Kritische Neuschneemenge erreicht', 'Alarmzeichen (v. a. frische Schneebrettlawinen)'],
      spread: ['Verbreitung der Gefahrenstellen meist flächig', 'In der Höhe oft kritischer'],
      hint: ['Wenig Umgehungsmöglichkeiten', 'Auch im Sommer beachten'],
      extra: ['Kritische Neuschneemenge (mindestens erhebliche Lawinengefahr): 10–20 cm bei ungünstigen, 20–30 cm bei mittleren, 30–50 cm bei günstigen Bedingungen.', 'Ungünstig: starker Wind (> 40 km/h, Wind hörbar, Wald rauscht), tiefe Temperatur (kälter als −5 bis −10 °C) vor allem bei Schneefallbeginn, gleichmässige und relativ lockere Altschneeoberfläche, allgemein schwacher Schneedeckenaufbau.', 'Günstig: schwacher Wind, Temperatur wenig unter 0 °C, kleinräumig stark unregelmässige Altschneeoberfläche (z. B. häufig befahren, winderodiert), allgemein guter Schneedeckenaufbau.'],
      merke: 'Der erste schöne Tag nach einem Schneefall gilt als besonders unfallträchtig. Vorsicht bei markanter Erwärmung nach Neuschnee!',
    },
    wind_slab: {
      action: 'umgehen', duration: '1–3 Tage', grm: { text: 'Teils nützlich (v. a. in der Planung)', tone: 'warn' },
      what: 'Frischer Triebschnee ist oft sehr auslösefreudig und kann als Schneebrettlawine abgleiten.',
      signs: ['Windzeichen', 'Kann hart oder weich sein', 'Unregelmässige Einsinktiefen', 'Gebundener Schnee', 'Alarmzeichen (v. a. frische Schneebrettlawinen, Rissbildung)'],
      spread: ['Im Windschatten (Geländebrüche, Mulden)', 'Häufig in höheren Lagen und Kammlagen', 'Auf kleinem Raum stark unterschiedlich'],
      hint: ['Evtl. Umgehung möglich', 'Frischer Triebschnee oft ab 30° kritisch'],
      extra: ['Der Wind ist der Baumeister der Schneebrettlawinen. Kriterien: genügend starker Wind sowie Neuschnee oder verfrachtbarer Schnee an der Oberfläche.'],
      merke: 'Frische Triebschneeansammlungen sind oft leicht auszulösen. Bei sehr starkem Wind entsteht trügerisch harter Triebschnee.',
    },
    persistent_weak_layers: {
      action: 'defensiv', duration: 'Tage bis Wochen', grm: { text: 'Nützlich, defensiv anwenden', tone: 'ok' },
      what: 'Langlebige Schwachschichten in der Schneedecke mit brettartigem Schnee darüber: mindestens eine langlebige Schwachschicht ist von zumindest teilweise brettartigem Schnee überlagert.',
      signs: ['Schwacher Schneedeckenaufbau', 'Alarmzeichen (v. a. Wumm)'],
      spread: ['Schneearme Regionen/Stellen', 'Geländeübergänge (z. B. von flach zu steil oder Randbereich von Mulden)', 'Felsdurchsetztes Gelände', 'Häufig Nordhänge'],
      hint: ['Schwierig «von aussen» erkennbar', 'Infos zur Schneedecke im Bulletin hilfreich', 'Einfache Schneedeckentests können nützlich sein', 'Lawinen können auch bei mässiger Lawinengefahr gefährlich gross werden!'],
      extra: ['Schwachschichten bestehen vor allem aus grosskörnigen, kantig aufgebauten weichen Schichten oder dünnen Schichten mit eingeschneitem Oberflächenreif. Das Problem kann Wochen oder Monate dauern.'],
    },
    wet_snow: {
      action: 'früh zurück', duration: 'Stunden', grm: { text: 'Wenig nützlich', tone: 'warn' },
      what: 'Wasser schwächt die Schneedecke. Kritisch ist vor allem die erste markante Durchfeuchtung; bei einer bereits durchnässten Schneedecke ist erneute Wasserzufuhr weniger kritisch. Vorsicht bei Regen.',
      signs: ['Regen/nasse Schneeoberfläche', 'Fehlende Abstrahlung', 'Hohe Temperatur/starke Sonneneinstrahlung', 'Grosse Einsinktiefen ohne Ski', 'Spontane Lawinen'],
      spread: ['Unterschiedliche Expositionen und Höhenlagen (abhängig von Jahres- und Tageszeit)', 'Oft in der Nähe von wärmenden Felsen'],
      hint: ['Tour frühzeitig beenden', 'Abkühlung abwarten', 'Vorsicht vor sehr grossen Spontanlawinen'],
      extra: ['Frühling: mit der tageszeitlichen Erwärmung steigt die Lawinengefahr. Regen: Wasserzufuhr und Zusatzlast führen vor allem bei relativ warmer Schneedecke mit älteren Schwachschichten zu schnellem Anstieg der Lawinengefahr, oft in allen Expositionen.'],
      merke: 'Je mehr Wasser in die Schneedecke fliesst und je schwächer der Schneedeckenaufbau ist, umso kritischer ist die Nassschneesituation.',
    },
    gliding_snow: {
      action: null, duration: null, grm: { text: 'Nicht anwendbar', tone: 'err' },
      what: 'Die Gefährdung durch Gleitschneelawinen ist auf Touren meist von untergeordneter Bedeutung.',
      signs: ['Gleitschneerisse'],
      spread: ['Auf glattem Untergrund', 'Vor allem an stark besonnten Hängen, typischerweise auch unterhalb der Waldgrenze'],
      hint: ['Sich in Bereichen mit Gleitschneerissen nicht unnötig lange aufhalten'],
    },
  };
  const favourable = {
    ask: 'Falls keine Hinweise auf eines der typischen Lawinenprobleme vorliegen, stellt sich die Frage: Ist die Lawinensituation heute günstig?',
    cases: ['Gesetzter Grossschneefall: gesetzte und verfestigte grosse Neuschneemengen führen zu einem günstigen Schneedeckenaufbau, oft in schneereichen Regionen.', 'Mächtiger alter Triebschnee (verbreitet mehr als 1 m) ist oft günstig. Vorsicht in Randbereichen, wo der Triebschnee weniger mächtig ist.', 'Günstige Kombination Schneebrett/Schwachschicht: ähnliche gut verfestigte Schichten, gesamte Schneedecke kantig aufgebaut oder schwache Schicht auf stabiler Schneedecke.', 'Abkühlung nach Wärme stabilisiert die Schneedecke, z. B. tragfähige Kruste in den Morgenstunden im Frühling.'],
    merke: 'Nur wenn eindeutige Anzeichen für eine günstige Lawinensituation vorhanden sind, ist es ratsam, grosse und verbreitet über 35° steile Hänge zu begehen.',
  };
  const snowpack = ['Einsinktiefen (mit und ohne Ski): Verfestigung der oberen Schichten abschätzen, schwache Basisschichten bei wenig Schnee erkennen. Dünne Schichten können nicht erkannt werden.', 'Stocktest: verschiedene Schichthärten und deren Verbreitung erkennen.', 'Böschungstest: Schneebrettlawinen in kleinen, harmlosen Hängen auszulösen versuchen (v. a. bei Neu- und Triebschneesituationen).', 'Schneedeckentests, z. B. ECT (extended column test): Schwachschichten erkennen und abschätzen, ob sich ein Bruch initiieren lässt und ob er sich ausbreitet.', 'Orientiere dich an den ungünstigen Resultaten. Widersprüche sind ein Zeichen für Unklarheit. Saubere, durchgehende Brüche nach geringer Belastung sind eher kritisch.'];
  const rules = ['Mehr Schnee ist besser als wenig Schnee.', 'Mächtige und ähnliche Schichten sind günstiger als unterschiedliche Schichten.', 'Die Schneeoberfläche von heute ist die mögliche Schwachschicht von morgen.'];

  /* Alarmzeichen und Hinweise auf steigende Gefahr (Merkblatt «Wichtige Beobachtungen») */
  const alarm = [
    { id: 'slab', text: 'Frische Schneebrettlawinen' },
    { id: 'whumpf', text: 'Wumm-Geräusche' },
    { id: 'cracks', text: 'Risse beim Betreten der Schneedecke' },
  ];
  const rises = [
    { id: 'newwind', text: 'Neuschnee und Wind (kritische Neuschneemenge)' },
    { id: 'drift', text: 'Frischer Triebschnee' },
    { id: 'rain', text: 'Regen in trockene Schneedecke' },
    { id: 'warm', text: 'Markante Erwärmung des Schnees in den Bereich von 0° (v. a. nach Neuschnee)' },
  ];
  const observe = ['Im Frühling Tagesgang beachten!', 'Schlechte Sicht (Nebel) erschwert die Beurteilung stark!'];

  /* Beurteilungs- und Entscheidungsrahmen 3×3 */
  const filter = {
    cols: ['Verhältnisse', 'Gelände', 'Mensch'],
    rows: [
      {
        name: 'Planung', goal: 'Tourenziel mit Alternativen und Zeitplan', decision: 'Welche Tour?',
        cells: [
          ['Lawinenbulletin', 'Wetterbericht', 'Tourenberichte im Internet (mit Vorsicht)', 'Tageszeit / Jahreszeit', 'Weitere Infos'],
          ['Routenverlauf auf Karte planen, inkl. Alternativen', 'Kartenlayer mit Hangneigung und Lawinengelände', 'Tourenportale und Führerliteratur', 'Schlüsselstellen suchen und beurteilen'],
          ['Wer kommt mit? Gruppengrösse?', 'Verantwortung und Erwartungen der Teilnehmenden klären', 'Verfassung Gruppe / Leitende', 'Ausrüstung', 'Zeitplan mit Reserve'],
        ],
      },
      {
        name: 'Beurteilung vor Ort', goal: 'Vorstellung = Realität? Laufend beobachten, allenfalls Planung revidieren', decision: 'Welche Route?',
        ask: ['Was ist das Hauptproblem heute?', 'Wie gravierend ist es?', 'Wo ist es vorhanden?'],
        cells: [
          ['Alarmzeichen suchen', 'Lawinenprobleme / günstige Lawinensituation vorhanden?', 'Trifft Lawinenbulletin zu?', 'Aktuelles Wetter, Tendenz', 'Sicht'],
          ['Einblick in Schlüsselstellen', 'Mögliche Gefahrenstellen', 'Routenverlauf und mögliche Alternativen', 'Vorhandene Spuren im Gebiet'],
          ['LVS-Kontrolle', 'Ausrüstung überprüfen', 'Wohlbefinden (Gruppe, persönlich)', 'Zeitplan realistisch?', 'Wahrnehmungsfallen', 'Andere Gruppen', 'Feedbackkultur pflegen', 'Gruppendynamische Prozesse'],
        ],
      },
      {
        name: 'Einzelhang', goal: 'Risiko abschliessend beurteilen, Vorsichtsmassnahmen oder Verzicht', decision: 'Einzelhang möglich? Wie? (Go / No go)',
        ask: ['Stimmen die bisherigen Annahmen mit der Realität im Hang überein?'],
        cells: [
          ['Lawinenprobleme im Hang und wie akut sind sie? Oder ist die Lawinensituation günstig?', 'Sicht', 'Häufig befahren', 'Andere Gefahren (Gletscher, Wechte etc.)'],
          ['Steilheit', 'Exposition und Höhenlage (günstig / ungünstig)', 'Geländeform', 'Hanggrösse', 'Mögliche Konsequenzen / Geländefalle', 'Spuranlage'],
          ['Befindlichkeit (Gruppe, persönlich)', 'Fakten ↔ Gefühle', 'Taktik (Abstände, einzeln fahren, anhalten auf «sicheren Inseln»)', 'Kommunikation', 'Führung / Disziplin'],
        ],
      },
    ],
    reflection: 'Reflexion: Erfahrung erweitern durch Rückblick auf die Tour. Gab es Überraschungen? Was würde ich nächstes Mal anders machen?',
    merke: 'Möglichst viele Infos sammeln, die für die Schlüsselstelle (Einzelhang) relevant sein könnten.',
  };

  /* Tourenplanung */
  const planning = {
    goal: 'Potenzielle Probleme frühzeitig erkennen und vermeiden (Verhältnisse, Gelände und Mensch).',
    points: ['Sinnvolle Tour auswählen (machbar/realistisch).', 'Information über Verhältnisse, Gelände und Mensch einholen.', 'Tour in detaillierte Topokarte einzeichnen (am besten selber!).', 'Schlüsselstellen erkennen und bezüglich Risiko beurteilen.', 'Entscheidungspunkte festlegen und Alternativen planen.', 'Zeitaufwand berechnen, Fixzeiten bestimmen.', 'Route nochmals im Kopf durchgehen.'],
    merke: 'Auch mit modernen Hilfsmitteln und verfügbaren GPS-Tracks im Internet sollten die wichtigen Punkte der Tourenplanung (1–7) nicht abgekürzt werden!',
  };

  /* RiskCheck Schlüsselstelle: Gefahr × Konsequenzen */
  const riskCheck = {
    flow: 'Gefahr erkennen und beurteilen → Konsequenzen abschätzen → Risiko unter Berücksichtigung von Massnahmen bewerten.',
    hazard: ['Planung / GRM: grobe Beurteilung. Vor Ort: detaillierte Beurteilung der lokalen Lawinengefahr.', 'Typisch für hohe Auslösewahrscheinlichkeit: viel Neuschnee, frischer Triebschnee, sehr schwache Altschneedecke, Wasser dringt erstmals in die Schneedecke ein.', 'Die Auslösewahrscheinlichkeit ist tiefer bei: Spur ≤ 30° oder ganzer Hang < 35°.', 'Schwachschicht? Schneebrett darüber? Schneedecke im Hang überall ähnlich? Weitere Faktoren (Fernauslösung, andere Personen, spontane Lawinen)?'],
    consequences: ['Wie gross ist der Hang über mir? (< 20 m oder > 100 m)', 'Was ist unter mir? (auslaufend oder Geländefalle, Bäume, Felsen)', 'Werden mehrere Personen erfasst? (nein / ja)', 'Das ungünstigste Kriterium ergibt die Beurteilung. Klein: nicht ganz verschüttet, unverletzt. Gross: tiefe Verschüttung, tödliche Verletzung.'],
    risk: [
      { name: 'Tiefes Risiko', text: 'Die Schlüsselstelle kann, sofern die Massnahmen eingehalten werden, begangen werden.' },
      { name: 'Erhöhtes Risiko', text: 'Detaillierte Beurteilung notwendig, ansonsten Verzicht empfohlen. Wirkungsvolle zusätzliche Massnahmen sind angebracht. Vorsicht! Fehleinschätzungen führen schnell zu hohem Risiko. Bei Unsicherheit: Verzicht.' },
      { name: 'Hohes Risiko', text: 'Verzicht empfohlen. Alternative wählen.' },
    ],
    uncertainty: ['Wie gross sind die Unsicherheiten? Ist die Einschätzung entsprechend defensiv?', 'Welchen Einfluss hat der Faktor Mensch?', 'Passt das Risiko zu mir und zur Gruppe? Lassen sich mit Massnahmen Gefahr und/oder Konsequenzen verringern?'],
  };

  /* Verhalten und Massnahmen */
  const measures = {
    general: ['Sich ausbilden.', 'Sich über die Wetter- und Lawinensituation informieren, Tourenplanung.', 'LVS auf SENDEN und kontrolliert, Lawinensonde und Schaufel mitnehmen.', 'Laufende Neubeurteilung: Wetter, Schnee, Gelände, Mensch, Zeitplan.', 'Schlüsselstellen und sehr steile Hänge einzeln befahren.'],
    effective: ['Flachste Hangbereiche begehen', 'Rückenartiges Gelände bevorzugen', 'Hang im bereits verspurten Bereich begehen oder befahren', 'Grosse Belastungen meiden (Sturz, Besammlung, Sprünge)', 'Frischen Triebschnee meiden', 'Stellen mit höherer Absturz- bzw. Verschüttungsgefahr meiden', 'Sammelpunkte in nicht exponierten Bereichen wählen («sichere Inseln»)', 'Möglichst nur eine Person im gefährdeten Bereich (einzeln fahren, Abstände)'],
    effectiveNote: 'Massnahmen kombinieren, um das Risiko zu senken!',
    gear: ['LVS (Lawinenverschüttetensuchgerät)', 'Lawinensonde', 'Lawinenschaufel'],
    gearNote: 'Zusätzlich empfehlenswert: Lawinen-Airbag.',
    gearMore: ['Helm', 'Aufstiegshilfen (Felle, Schneeschuhe, Harscheisen)', 'Notfall-Apotheke', 'Handy oder satellitengestütztes Notfallgerät', 'Orientierungsmittel (Karte im Massstab 1:25 000, GPS, Höhenmesser, Kompass)', 'Sonnen- und Kälteschutz'],
    danger: 'Bereits kleine Lawinen können zu schweren Verletzungen oder zum Tod führen. Rund 90 % der Verschütteten haben ihre Lawine selbst ausgelöst.',
  };
  const accident = {
    lead: 'Die Kameradenrettung hat höchste Priorität! In den ersten 15 Minuten besteht die grösste Chance, Verschüttete lebend zu bergen.',
    groups: [
      { name: 'Verhalten der Nichterfassten', items: ['Lawinenniedergang und Erfasste (Verschwindepunkt) genau beobachten', 'Übersicht gewinnen, nachdenken, handeln; eigene Sicherheit beurteilen, Folgeunfälle vermeiden', 'Alarmierung: falls keine Verbindung, sofort mit der Kameradenrettung beginnen und später alarmieren'] },
      { name: 'Suche', items: ['Primärsuchbereich festlegen (in Fliessrichtung unterhalb des Verschwindepunktes)', 'Sofort Suche mit Auge und Ohr und gleichzeitig Suche mit LVS (nicht benötigte LVS ausschalten oder Rettungsmodus, kontrollieren!)', 'Punktsuche mit Sonde (Sonde stecken lassen)', 'Sobald die LVS-Suche abgeschlossen ist, alle LVS wieder auf SENDEN'] },
      { name: 'Ausgraben und Erste Hilfe', items: ['Grosszügiges Schaufeln (Schneeförderband)', 'So rasch als möglich Kopf freilegen, Atemwege kontrollieren und vom Schnee befreien', 'Anschliessend Brust und ganzen Körper freilegen', 'Erste Hilfe gemäss BLS; sind keine Vitalzeichen vorhanden, sofort reanimieren', 'Schutz vor weiterer Auskühlung, intensive Überwachung und Betreuung'] },
      { name: 'Verhalten der Erfassten', items: ['Versuchen, seitlich auszufahren', 'Falls vorhanden Lawinenairbag auslösen', 'Skistöcke wegen Ankerwirkung wegwerfen', 'Versuchen, an der Oberfläche zu bleiben', 'Mund schliessen, Gesicht und Atemwege mit Armen schützen'] },
    ],
    alarm: [['Schweiz (Rega)', '1414 / Rega-App'], ['Kanton Wallis', '144'], ['Internationaler Notruf', '112']],
    alarmNote: 'Telefon (Anruf oder SMS) oder App.',
    report: ['Wo ist der Unfallort?', 'Wer meldet (Name, Telefonnummer, Standort)?', 'Was ist geschehen?', 'Wann ist der Unfall geschehen?', 'Wie viele Personen sind ganz verschüttet, Helfer?', 'Wetter am Unfallort?'],
  };

  /* Faktor Mensch (Auswahl) */
  const human = {
    traps: ['Festlegung / Wunschdenken / Zielorientierung', 'Viele Leute / grosse Gruppe', 'Vertrautheit / Gewohnheit', 'Non-Event Feedback', 'Exklusivität', 'Soziale Anerkennung', 'Blindes Vertrauen'],
    illusions: ['Steilheiten werden an Sonnenhängen unterschätzt.', 'Harter Schnee wirkt sicherer als weicher Schnee.', 'Bei schlechter Sicht können wir das Gelände schlecht einschätzen.', 'Bei stürmischem Wind überhören wir Wumm-Geräusche.', 'Vorhandene Spuren lassen einen Hang stabil erscheinen.'],
    strategies: ['Time-Out: 2 Minuten innehalten, um Raum und Zeit für die Entscheidungsfindung zu schaffen.', 'Sicht von aussen: Wie erkläre ich meine Entscheidung einer aussenstehenden Person?', 'Gruppenentscheide: Mehrheitsentscheide (ohne vorgängige Diskussion) mit zeitgleicher Stimmabgabe; Vetorecht jedes Einzelnen gegen die risikoreichere Variante.'],
    groups: 'Eine Gruppe ist nur so gut und so schnell wie das schwächste Mitglied.',
  };

  return Object.freeze({ source, levels, zones, areas, grm, terrain, slab, problems, favourable, snowpack, rules, alarm, rises, observe, filter, planning, riskCheck, measures, accident, human });
})();
