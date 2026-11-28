/**
 * app.js — Controlador Principal
 * Libro de Oración Común (2019), ACNA — Santa Eucaristía (Texto Estándar Anglicano)
 * Ensambla la liturgia completa para una fecha dada.
 */

const MAX_READING_LENGTH = 25000;
const TRUNCATE_AT = 22000;

// Estado de la última liturgia generada con éxito — el Librito se
// construye a partir de esto, nunca recalculando desde los controles, para
// garantizar que siempre corresponda a lo que está en pantalla.
let currentMassState = null;

async function fetchScripture(ref) {
  if (!ref) return { text: '<em class="rubric">[Lectura no especificada]</em>', reference: '' };
  if (window.BibliaJerusalen) {
    // El leccionario cita con numeración inglesa; unos pocos pasajes (Is 9, Is 64,
    // Os 2, Jon 2, Mi 5, Mal 4, Gn 32, Ex 22) la Biblia de Jerusalén los numera
    // distinto: ver VERSE_SHIFTS en utils.js.
    const pieces = toBibliaPieces(ref);
    const result = pieces ? biblePassageFromPieces(ref, pieces) : window.BibliaJerusalen.getPassage(ref);
    // Versículos que el leccionario pide y esa Biblia no trae en el texto (Mt 21:44): ver VERSE_SUPPLEMENTS en utils.js.
    if (result.text) result.text = tidyScriptureText(result.text);   // espacio de más antes de la puntuación: ver utils.js
    if (result.text) result.text = applyVerseSupplements(ref, result.text);
    if (result.text && result.text.length > MAX_READING_LENGTH) {
      return { text: result.text.substring(0, TRUNCATE_AT) + '... <em class="rubric">[Lectura truncada]</em>', reference: ref };
    }
    return result;
  }
  return { text: `<em class="rubric">[Biblia de Jerusalén no disponible — ${ref}]</em>`, reference: ref };
}

// La línea del Evangelio que va dentro del Aleluya: qué versículo de cada cita lo dice alleluia.js; el texto se pide a la
// misma Biblia que las lecturas. Devuelve {ref, text} o null (la cita no es de un Evangelio, o es la Pasión).
async function alleluiaVerse(citation) {
  const pick = BCPAlleluia.pick(citation);
  if (!pick) return null;
  try {
    const data = await fetchScripture(pick.ref);
    const text = BCPAlleluia.excerpt(data.text, pick);
    return text ? { ref: pick.ref, text } : null;
  } catch (e) { return null; }
}

// Las lecciones y salmos de un día del Leccionario del Oficio Diario (daily-office.js): Oración Matutina y Vespertina, cada
// una con sus dos lecciones y su salmo o salmos. Devuelve {mp, ep} con el texto ya pedido a la Biblia de Jerusalén;
// la Liturgia, el Librito y la prueba parten de aquí, así que no se vuelve a pedir nada.
async function loadOfficeReadings(entry) {
  const lesson = async l => {
    let data;
    try { data = await fetchScripture(BCPDailyOffice.fetchRef(l.ref)); }
    catch (e) { data = { text: '<em class="rubric">[Error cargando lectura]</em>', reference: l.ref }; }
    // La línea del Aleluya viaja con la lectura: la usan la liturgia y el Librito sin volver a pedirla.
    data = { ...data, alleluia: await alleluiaVerse(BCPDailyOffice.fetchRef(l.ref)) };
    return { ref: l.ref, label: l.label || '', abrev: l.abrev || '', data };
  };
  const psalm = ref => ({ ref, verses: window.BibliaJerusalen ? cleanPsalmVerses(ref, window.BibliaJerusalen.getVerses(ref)) : [] });
  const office = async o => ({ first: await lesson(o.first), second: await lesson(o.second), psalms: o.psalms.map(psalm), psalmsOr: !!o.psalmsOr });
  return { name: entry.name || '', mp: await office(entry.mp), ep: await office(entry.ep) };
}

// Ferias sin lecturas propias: se toman prestadas las del Domingo/fiesta
// precedente — mismo criterio que el Misal Anglicano (js/app.js).
function getPreviousSunday(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0);
  d.setDate(d.getDate() - d.getDay());
  return d;
}

function resolveLectionaryKey(dayInfo, date) {
  if (BCPLectionary.SUNDAY[dayInfo.key]) return { key: dayInfo.key, borrowedFromSunday: false };
  // Ferias con propios que el libro señala (calendar.js, `inherits`): van antes
  // del Domingo precedente, que en esos casos es de otro tiempo o el libro lo
  // excluye. Sin entrada en el leccionario (Propios 1 y 2) se cae al respaldo.
  if (dayInfo.inherits && BCPLectionary.SUNDAY[dayInfo.inherits]) return { key: dayInfo.inherits, borrowedFromSunday: true, cycle: dayInfo.cycle };
  if (dayInfo.key && dayInfo.key.startsWith('holyWeekFeria')) return { key: null, borrowedFromSunday: false };
  const prevInfo = BCPCalendar.getDay(getPreviousSunday(date));
  if (BCPLectionary.SUNDAY[prevInfo.key]) return { key: prevInfo.key, borrowedFromSunday: true, cycle: prevInfo.cycle };
  return { key: null, borrowedFromSunday: false };
}

// Las colectas, salvo las de Ceniza, Semana Santa y la Anunciación, son traducción del inglés hecha en este proyecto (ver
// propers.js, COLLECT_OFFICIAL). La nota bajo la colecta decía que faltaba la revisión litúrgica; el 2026-11-02 el usuario
// delegó en el revisor la autoridad litúrgica sobre cada colecta y la revisión se dio por hecha, así que se apagó (ver
// COLECTAS-REVISION.md). Ponerla en true la muestra de nuevo (la prueba de test-bcp2019.js no depende de esto).
const SHOW_COLLECT_TRANSLATION_NOTE = false;
const COLLECT_TRANSLATION_NOTE = 'Colecta traducida del inglés (BCP 2019).';

// La Colecta del Día toma prestada la del Domingo/fiesta precedente cuando la
// feria no tiene una propia — a diferencia de resolveLectionaryKey(), esto NO
// excluye la Semana Santa: repetir la Colecta de Ramos el Lunes/Martes/
// Miércoles Santo es correcto (a diferencia de repetir la Pasión completa).
// Sin esto, BCPPropers.getCollect() caía siempre a "Proper 11" en cualquier
// feria de cualquier época del año — Adviento, Cuaresma, Navidad, Pascua...
function resolveCollectKey(dayInfo, date) {
  if (BCPPropers.COLLECTS[dayInfo.key]) return dayInfo.key;
  if (dayInfo.inherits && BCPPropers.COLLECTS[dayInfo.inherits]) return dayInfo.inherits;
  const prevInfo = BCPCalendar.getDay(getPreviousSunday(date));
  if (BCPPropers.COLLECTS[prevInfo.key]) return prevInfo.key;
  return dayInfo.key;
}

// ══════════════════════════════════════════════════════════════════════════
//  GENERACIÓN DE LA LITURGIA
// ══════════════════════════════════════════════════════════════════════════
// El Evangelio de la Entrada Triunfal del año que toca (Liturgia de las Palmas): su cita y el evangelista con que se anuncia.
function palmGospel(dayInfo) {
  const ref = BCPHolyWeek.PALM_GOSPELS[dayInfo.cycle];
  return { ref, evangelista: getGospelAuthor(translateBibleReference(ref)) };
}

// `opts.form`: 'standard' (Texto Estándar, la primera forma del libro) o 'renewed' (Texto Antiguo Renovado, la segunda).
async function generateLiturgy(date, opts = {}) {
  const form = opts.form === 'renewed' ? 'renewed' : 'standard';
  // Rito bautismal de la Gran Vigilia (solo el Sábado Santo): 'renewal' (Renovación de los Votos, sin candidatos), 'baptism'
  // (Santo Bautismo) o 'baptismConf' (Santo Bautismo con Confirmación, Recepción y Reafirmación): los tres que el libro permite.
  const baptism = ['baptism', 'baptismConf'].includes(opts.baptism) ? opts.baptism : 'renewal';
  // `opts.opening`: 'standard' (los Ritos Iniciales habituales), 'penitential' (Orden Penitencial) u 'order1662' (todo el Texto Estándar
  // reorganizado al orden de 1662); son excluyentes. `opts.kyrie`: 'trisagion' pone el Trisagio en vez del Kyrie («el Kyrie (o el Trisagio)»).
  const penitential = opts.opening === 'penitential';
  const order1662 = opts.opening === 'order1662';
  const trisagion = opts.kyrie === 'trisagion';
  const dayInfo = BCPCalendar.getDay(date);
  const { key: lKey, borrowedFromSunday: sinPropias, cycle: borrowedCycle } = resolveLectionaryKey(dayInfo, date);
  // La feria sin lecturas propias ofrece las del Leccionario del Oficio Diario del libro (daily-office.js): las cuatro
  // lecciones del día, y el celebrante elige (decisión del usuario, 2026-11-07). Ya no repite las del Domingo.
  const officeDay = sinPropias ? BCPDailyOffice.get(date) : null;
  const borrowedFromSunday = sinPropias && !officeDay;
  const readings = lKey && !officeDay ? BCPLectionary.getSundayReadings(lKey, borrowedCycle || dayInfo.cycle) : null;

  const collectKey = resolveCollectKey(dayInfo, date);
  const collect = BCPPropers.getCollect(collectKey);
  const preface = BCPPropers.getPreface(dayInfo.key, dayInfo.season);

  let firstReading = null, psalmVerses = [], secondReading = null, gospel = null, psalmAnt = '';
  if (readings) {
    try {
      [firstReading, secondReading, gospel] = await Promise.all([
        fetchScripture(readings.first),
        readings.second ? fetchScripture(readings.second) : Promise.resolve(null),
        fetchScripture(readings.gospel),
      ]);
      if (gospel) gospel = { ...gospel, alleluia: await alleluiaVerse(readings.gospel) };
      psalmVerses = (window.BibliaJerusalen && readings.psalm) ? cleanPsalmVerses(readings.psalm, window.BibliaJerusalen.getVerses(readings.psalm)) : [];
    } catch (e) {
      firstReading = { text: '<em class="rubric">[Error cargando lectura]</em>', reference: '' };
      gospel = { text: '<em class="rubric">[Error cargando evangelio]</em>', reference: '' };
    }
    psalmAnt = readings.psalmAnt || '';
  }
  const office = officeDay ? await loadOfficeReadings(officeDay) : null;

  // Sábado Santo: junto al rito del día se ofrece la Gran Vigilia Pascual, cuyas lecciones, Epístola y Evangelio salen
  // de la Biblia de Jerusalén. Se piden todas aquí (la liturgia se arma luego de forma síncrona) y van al estado para
  // que el Librito no vuelva a pedirlas.
  // El Domingo de Ramos se pide, del mismo modo, el Evangelio de la Entrada Triunfal del año que toca.
  const vigilTexts = {};
  const refsDelRito = dayInfo.key === 'holySaturday' ? BCPHolyWeek.VIGIL_REFS : dayInfo.key === 'palmSunday' ? [palmGospel(dayInfo).ref] : [];
  if (refsDelRito.length) {
    await Promise.all(refsDelRito.map(async ref => {
      try { vigilTexts[ref] = await fetchScripture(ref); } catch (e) { vigilTexts[ref] = { text: '<em class="rubric">[Error cargando lectura]</em>', reference: ref }; }
    }));
  }

  currentMassState = {
    date, dayInfo, readings, firstReading, secondReading, gospel, psalmVerses, psalmAnt, office,
    collect, collectKey, preface, borrowedFromSunday, vigilTexts, form, baptism, penitential, order1662, trisagion,
    // La feria sin Colecta propia toma la del Domingo o fiesta precedente (resolveCollectKey): la liturgia lo dice.
    collectBorrowed: collectKey !== dayInfo.key,
  };

  return buildLiturgyHTML(currentMassState);
}

// Dónde empieza la doxología en el Padrenuestro en verso del Renovado: con el embolismo se corta ahí (ver eucharist.js).
const DOXOLOGIA_RENOVADO = '\nPorque tuyo es el reino,';
// La rúbrica del libro con que terminan las Oraciones de los Fieles del Texto Antiguo Renovado.
const RUBRICA_EXHORTACION = 'El Celebrante puede entonces decir la Exhortación.';

// ══════════════════════════════════════════════════════════════════════════
//  CONSTRUCTOR DE HTML
// ══════════════════════════════════════════════════════════════════════════
function buildLiturgyHTML(d) {
  const dateStr = formatLiturgyDate(d.date);
  const colorClass = `color-${d.dayInfo.color}`;
  const colorName = getColorName(d.dayInfo.color);
  const rankName = getRankName(d.dayInfo.rank);
  // Tres reglas distintas, no una sola variable: la Aclamación la decide acclamationKind (utils.js; la Semana
  // Santa tiene saludo propio y el Día de Pentecostés usa la ordinaria); la Fracción sin Aleluya rige en
  // Cuaresma Y Semana Santa (isLent); la Despedida con «aleluya, aleluya» llega hasta el Día de Pentecostés
  // inclusive (isEaster).
  const acclamation = acclamationKind(d.dayInfo);
  const isLent = d.dayInfo.season === 'lent' || d.dayInfo.season === 'holyWeek';
  const isEaster = d.dayInfo.season === 'easter' || d.dayInfo.key === 'pentecost';
  // Semana Santa (BCP 2019, Texto Estándar): el Domingo de Ramos y el Viernes Santo el Evangelio es la Pasión, que se
  // anuncia «La Pasión de Nuestro Señor Jesucristo según …» y «se omiten las respuestas habituales antes y después del
  // Evangelio». El Domingo de Ramos la Liturgia de las Palmas precede a la Eucaristía; el Jueves Santo lleva su
  // propia apertura, lavatorio y cierre sin bendición ni despedida (holyweek.js, texto del libro en español).
  const key = d.dayInfo.key;
  const isPalm = key === 'palmSunday', isMaundy = key === 'maundyThursday', isPassion = isPalm || key === 'goodFriday';
  // Miércoles de Ceniza: su rito propio (invitación a la Cuaresma, imposición de la ceniza con el Salmo 51, confesión y
  // letanía, absolución, palabras confortantes y paz) sustituye a los Ritos Iniciales, la colecta aparte, el Credo, las
  // Oraciones del Pueblo y la confesión habitual (holyweek.js, texto del libro en español).
  const isAsh = key === 'ashWednesday';
  // Orden Penitencial (LOC l. 3623-3635): alternativa de los Ritos Iniciales para los días de Eucaristía ordinarios: Aclamación,
  // Colecta por la pureza, de rodillas el Decálogo o el Resumen de la Ley, [la Exhortación], la Confesión y la Absolución [y las
  // Palabras Reconfortantes], el Kyrie y la Colecta del Día (sin Gloria). La confesión ya se hizo: no se repite tras las Oraciones
  // del Pueblo; la paz sí. Ramos, Ceniza, Jueves Santo, Viernes y Sábado Santo traen su propio rito.
  const penitential = !!d.penitential && !isPalm && !isAsh && !isMaundy && !noEucharistNotice(d.dayInfo);
  // Orden de 1662 (LOC l. 3706-3736): solo el Texto Estándar, y en días de Eucaristía ordinarios (los ritos propios de la Semana Santa y de
  // Ceniza no se reorganizan). El Kyrie lo hacen las respuestas del Decálogo.
  const order1662 = !!d.order1662 && !isPalm && !isAsh && !isMaundy && !noEucharistNotice(d.dayInfo) && d.form !== 'renewed';
  // Segunda forma del libro, el Texto Antiguo Renovado: comparte con el Estándar el comienzo (Aclamación, Colecta por
  // pureza, Resumen de la Ley, Kyrie, Gloria, Colecta del Día) y la Liturgia de la Palabra; desde el Credo es texto propio
  // (holyweek.js, secciones `renewed*`, cortadas del libro en español). Los ritos propios de la Semana Santa y de Ceniza
  // siguen siendo los mismos, y entre ellos se inserta esta forma.
  const renewed = d.form === 'renewed';
  const formName = renewed ? 'Texto Antiguo Renovado' : 'Texto Estándar Anglicano';
  // Una sección del Texto Antiguo Renovado, sin su título (el app pone el suyo); `prefacio` es lo que va donde el libro
  // dice «Inserta el Prefacio indicado».
  const rat = (nombre, prefacio = null) => BCPHolyWeek.render(nombre, '', null, prefacio, { sinTitulo: true });

  const fmtReading = (ref, data, type) => {
    if (!data) return '';
    let header = '';
    if (type === 'first') header = `<h3 class="section-title">✠ PRIMERA LECTURA</h3><p class="rubric">Lectura de <em>${ref}</em></p>`;
    if (type === 'second') header = `<h3 class="section-title">✠ SEGUNDA LECTURA</h3><p class="rubric">Lectura de <em>${ref}</em></p>`;
    // Lecciones de la Gran Vigilia: el rito del libro ya trae el título, el Evangelio y sus respuestas; aquí solo va el texto.
    if (type === 'vigil') return `<div class="reading vigil-reading"><p class="rubric">Lectura de <em>${ref}</em></p><div class="scripture-text">${data.text}</div></div>`;
    // El Evangelio de la Entrada Triunfal (Liturgia de las Palmas): igual, el rito trae el anuncio y las respuestas.
    if (type === 'palmas') return `<div class="reading vigil-reading"><p class="rubric"><em>${ref}</em></p><div class="scripture-text">${data.text}</div></div>`;
    // El Evangelio lleva SIEMPRE su cita (capítulo y versículos), como las demás lecturas. Todo lo que se dice va como
    // diálogo, con las mismas etiquetas que el resto: antes del Evangelio, el saludo «El Señor esté con ustedes» (DECISIÓN
    // DEL USUARIO, 2026-11-27: el libro no lo trae aquí, solo ante la Colecta y el Sursum Corda) y el anuncio y las
    // respuestas del libro (LOC l. 2776-2781). La Pasión se anuncia como manda el libro (l. 14810-14812), sin saludo ni
    // las respuestas habituales.
    const autor = type === 'gospel' ? getGospelAuthor(ref) : null;
    const cel = frase => `<span class="lit-line sacerdote"><span class="lit-label">Diác.</span><span class="lit-text">${frase}</span></span>`;
    const pueblo = frase => `<span class="lit-line pueblo"><span class="lit-label">Pueblo</span><span class="lit-text">${frase}</span></span>`;
    const bloque = lineas => `<div class="liturgical-text-block">${lineas}</div>`;
    const anuncio = frase => cel(`${frase}${autor ? ' según ' + autor : ''}.`);
    if (type === 'gospel') {
      header = `<h3 class="section-title gospel-title">✠ ${isPassion ? 'LA PASIÓN' : 'SANTO EVANGELIO'}</h3><p class="rubric"><em>${ref}</em></p>`
        + bloque(isPassion
          ? anuncio('La Pasión de Nuestro Señor Jesucristo')
          : cel('El Señor esté con ustedes.') + pueblo('Y con tu espíritu.') + anuncio('El Santo Evangelio de nuestro Señor Jesucristo') + pueblo('¡Gloria a ti, Cristo Señor!'));
    }
    // Aleluya antes del Evangelio (a petición del usuario: 2026-11-22 la aclamación; 2026-11-27, con una línea del
    // Evangelio dentro). El libro (LOC l. 2775-2776) solo dice «Un salmo, himno o canto de alabanza apropiado puede seguir
    // a cada lectura. Todos de pie, el diácono o sacerdote lee el evangelio»: no trae texto ni versículo, así que la línea
    // es un versículo del Evangelio que se va a leer (alleluia.js) y la rúbrica la redacta este proyecto. En Cuaresma y
    // Semana Santa se omite (misma frase y misma regla `isLent` que la Fracción). La Pasión no lleva ninguna de las
    // respuestas habituales y la Vigilia usa su propia Aclamación Pascual (tipo 'vigil').
    const triple = `<span class="lit-line todos"><span class="lit-label">Todos</span><span class="lit-text"><strong>¡Aleluya! ¡Aleluya! ¡Aleluya!</strong></span></span>`;
    const linea = data.alleluia
      ? `<span class="lit-line lector"><span class="lit-label">Lector</span><span class="lit-text">${data.alleluia.text} <em class="rubric">(${translateBibleReference(data.alleluia.ref)})</em></span></span>${triple}`
      : '';
    const aleluya = (type === 'gospel' && !isPassion)
      ? (isLent
        ? '<p class="rubric">En Cuaresma se omite el Aleluya.</p>'
        : `<p class="rubric">Todos de pie. Puede cantarse el Aleluya u otro canto de alabanza apropiado antes del Evangelio.</p>
        <div class="liturgical-text-block alleluia-block">${triple}${linea}</div>`)
      : '';
    return `
      ${aleluya}
      <div class="reading ${type}-reading">
        ${header}
        <div class="scripture-text">${data.text}</div>
        ${type === 'gospel'
          ? (isPassion ? '' : bloque(cel('El Evangelio del Señor.') + pueblo('Te alabamos, Cristo Señor.')))
          : '<p class="response">Palabra del Señor. <strong>Pueblo: Demos gracias a Dios.</strong></p>'}
      </div>`;
  };

  const fmtPsalm = (ref, verses, ant) => {
    if (!verses || verses.length === 0) return '';
    // El salmo se reza ALTERNANDO por versículos (decisión del usuario, 2026-11-02): el Lector lee el primero que
    // se muestra, el Pueblo el siguiente, y así hasta el final, sin importar su número. El libro solo dice que
    // «un salmo, himno o antífona puede seguir a cada lectura»; la forma de rezarlo no está prescrita. Si el día
    // trae antífona, el Pueblo la dice al comienzo y al final, no tras cada estrofa, para no romper la alternancia.
    const antLine = ant ? `<span class="lit-line pueblo"><span class="lit-label">Pueblo</span><span class="lit-text"><strong>${ant}</strong></span></span>` : '';
    let html = `<div class="reading psalm-reading">
      <h3 class="section-title">✠ SALMO RESPONSORIAL</h3>
      <p class="rubric">${ref}</p>
      <p class="rubric">Se reza alternando los versículos: el Lector lee el primero y el Pueblo el siguiente.</p>
      <div class="liturgical-text-block">${antLine}`;
    verses.forEach((v, i) => {
      const role = i % 2 === 0 ? 'lector' : 'pueblo';
      html += `<span class="lit-line ${role}"><span class="lit-label">${role === 'lector' ? 'Lector' : 'Pueblo'}</span><span class="lit-text"><sup class="verse-num">${v.v}</sup> ${v.content}</span></span>`;
    });
    html += `${antLine}</div></div>`;
    return html;
  };

  const headHtml = `
    <div class="cover-page">
      <div class="cover-cross">✠</div>
      <h2 class="cover-title">LIBRO DE ORACIÓN<br>COMÚN · 2019</h2>
      <p class="cover-subtitle">Santa Eucaristía — ${formName}</p>
      <div class="cover-divider"></div>
      <h2 class="cover-feast">${d.dayInfo.nameEs || d.dayInfo.name}</h2>
      <p class="cover-date">${dateStr}</p>
    </div>

    <div class="feast-header ${colorClass}">
      <div class="color-band"></div>
      <div class="feast-info">
        <p class="feast-date">${dateStr}</p>
        <h2 class="feast-name-en">${d.dayInfo.nameEs || d.dayInfo.name}</h2>
        <p class="feast-meta">
          <span>Color litúrgico: <strong>${colorName}</strong></span>
          <span>Rango: <strong>${rankName}</strong></span>
          <span>Ciclo dominical: <strong>${d.dayInfo.cycle}</strong></span>
        </p>
      </div>
    </div>`;

  const footHtml = `
    <div class="liturgy-footer">
      <p>✠ Soli Deo Gloria ✠</p>
      <p class="footer-note">Libro de Oración Común (2019) · ${formName} · Ciclo ${d.dayInfo.cycle}</p>
    </div>`;

  // Final de la Eucaristía, de la Confesión a la Despedida: lo comparten la Eucaristía de cada día y la de la Gran Vigilia,
  // que cambia el prefacio (el de Pascua), la Fracción y la Despedida (con Aleluya) y añade su bendición opcional.
  // El Miércoles de Ceniza (ash) trae su propia confesión, absolución, palabras confortantes y paz (holyweek.js): aquí se
  // salta lo habitual y, antes de la bendición, va la oración de cierre del libro.
  // `sinConfesion`: el rito del Santo Bautismo de la Vigilia trae su propia paz y sigue «con la Santa Cena, empezando con el
  // Ofertorio»: no se repiten la confesión ni la paz.
  const eucharistEndHtml = ({ preface = d.preface, vigil = false, ash = false, sinConfesion = false } = {}) => {
    const sinConfesionNiPaz = ash || sinConfesion;   // Ceniza trae las suyas; el Bautismo, la paz
    const pf = preface;
    const fraccionSinAleluya = vigil ? false : isLent, despedidaConAleluya = vigil ? true : isEaster;
    const bendicionVigilia = vigil ? BCPHolyWeek.render('easterVigilBlessing') : '';
    const cierreCeniza = ash ? BCPHolyWeek.render('ashWednesdayClosing') : '';
    // La Exhortación opcional va tras las Oraciones del Pueblo y antes de la Confesión, en el Texto Estándar y en el Renovado
    // («El Celebrante puede decir entonces la Exhortación», BCP 2019 en inglés, en ambos textos). El libro añade que se lee
    // tradicionalmente el primer domingo de Adviento, el primero de Cuaresma y el domingo de la Trinidad. No va donde la
    // confesión es otra (Ceniza, Vigilia, Orden Penitencial, que ya la trae en su lugar) ni el Domingo de Ramos, que omite las
    // Oraciones del Pueblo. La rúbrica es de este proyecto (traducción del aviso del libro); el texto es el del libro en español.
    // En el Renovado, las Oraciones de los Fieles ya terminan con la rúbrica del libro «El Celebrante puede entonces decir la
    // Exhortación»: no se repite.
    const exhortacion = (sinConfesionNiPaz || penitential || vigil || isPalm) ? '' : `<div class="mass-section">
      <h3 class="section-title">✠ LA EXHORTACIÓN (opcional)</h3>
      <p class="rubric">${renewed ? '' : 'El Celebrante puede decir entonces la Exhortación. '}Tradicionalmente se lee el primer domingo de Adviento, el primer domingo de Cuaresma y el domingo de la Trinidad.</p>
      ${BCPHolyWeek.render('exhortation', '', null, null, { sinTitulo: true })}
    </div>`;
    if (renewed) {
      // Texto Antiguo Renovado: de la Confesión a la Despedida con el texto propio del libro. La Fracción es la misma
      // que en el Estándar (el libro la repite); el Miércoles de Ceniza salta la confesión y la paz, como arriba.
      const prefacioHtml = () => `<div class="prayer-text">${pf ? pf.text : ''}</div>`;
      return `
    ${exhortacion}
    ${(sinConfesionNiPaz || penitential) ? '' : `<div class="mass-section">
      <h3 class="section-title">✠ CONFESIÓN Y ABSOLUCIÓN DE LOS PECADOS</h3>
      ${rat('renewedConfession')}
    </div>`}

    ${sinConfesionNiPaz ? '' : `<div class="mass-section">
      <h3 class="section-title">✠ LA PAZ</h3>
      ${rat('renewedPeace')}
    </div>`}

    <!-- ═══════════════ LITURGIA EUCARÍSTICA ═══════════════ -->
    <div class="mass-section">
      <h3 class="section-title main-section">✠ LITURGIA EUCARÍSTICA — EL OFERTORIO</h3>
      ${rat('renewedOffertory')}
    </div>

    <div class="mass-section">
      <h3 class="section-title">✠ PREFACIO: ${pf ? pf.title.toUpperCase() : 'PREFACIO COMÚN'}</h3>
      ${rat('renewedSursum', prefacioHtml)}
    </div>

    <div class="mass-section canon-section">
      <h3 class="section-title main-section">✠ LA ORACIÓN DE CONSAGRACIÓN</h3>
      ${rat('renewedConsecration')}
    </div>

    <div class="mass-section">
      <h3 class="section-title">✠ LA ORACIÓN DEL SEÑOR</h3>
      ${BCPHolyWeek.render('renewedLordsPrayer', '', null, null, { sinTitulo: true, cortarEn: DOXOLOGIA_RENOVADO })}
      <h4 class="section-title">EL EMBOLISMO</h4>
      <div class="liturgical-text-block">${BCPEucharist.EMBOLISM}</div>
    </div>

    <div class="mass-section">
      <h3 class="section-title">✠ LA FRACCIÓN</h3>
      <div class="liturgical-text-block">${fraccionSinAleluya ? BCPEucharist.FRACTION_LENT : BCPEucharist.FRACTION}</div>
      <h4 class="section-title">ORACIÓN DE HUMILDE ACCESO</h4>
      ${rat('renewedHumbleAccess')}
      <h4 class="section-title">EL AGNUS DEI</h4>
      ${rat('renewedAgnusDei')}
    </div>

    <div class="mass-section">
      <h3 class="section-title">✠ LA ADMINISTRACIÓN DE LA COMUNIÓN</h3>
      ${rat('renewedAdministration')}
    </div>

    <div class="mass-section">
      <h3 class="section-title">✠ ORACIÓN DESPUÉS DE LA COMUNIÓN</h3>
      ${rat('renewedPostCommunion')}
    </div>

    ${isMaundy ? `<div class="mass-section">
      <h3 class="section-title main-section">✠ AL TERMINAR LA LITURGIA</h3>
      ${BCPHolyWeek.render('maundyThursdayClosing')}
    </div>` : `<div class="mass-section">
      <h3 class="section-title main-section">✠ LA BENDICIÓN Y LA DESPEDIDA</h3>
      ${cierreCeniza}
      ${rat('renewedBlessing')}
      ${bendicionVigilia}
      ${rat('renewedDismissal')}
      ${despedidaConAleluya ? BCPHolyWeek.render('renewedDismissalAlleluia') : ''}
    </div>`}
`;
    }
    return `
    ${exhortacion}
    ${(sinConfesionNiPaz || penitential) ? '' : `<div class="mass-section">
      <h3 class="section-title">✠ CONFESIÓN Y ABSOLUCIÓN DE LOS PECADOS</h3>
      <div class="liturgical-text-block">${BCPEucharist.CONFESSION}</div>
      <h4 class="section-title">PALABRAS RECONFORTANTES</h4>
      <div class="liturgical-text-block">${BCPEucharist.COMFORTABLE_WORDS}</div>
    </div>`}

    ${sinConfesionNiPaz ? '' : `<div class="mass-section">
      <h3 class="section-title">✠ LA PAZ</h3>
      <div class="liturgical-text-block">${BCPEucharist.PEACE}</div>
    </div>`}

    <!-- ═══════════════ LITURGIA EUCARÍSTICA ═══════════════ -->
    <div class="mass-section">
      <h3 class="section-title main-section">✠ LITURGIA EUCARÍSTICA — EL OFERTORIO</h3>
      <div class="liturgical-text-block">${BCPEucharist.OFFERTORY_SENTENCE}</div>
    </div>

    <div class="mass-section">
      <h3 class="section-title">✠ PREFACIO: ${pf ? pf.title.toUpperCase() : 'PREFACIO COMÚN'}</h3>
      <div class="liturgical-text-block">${BCPEucharist.SURSUM_CORDA}</div>
      <div class="prayer-text">${pf ? pf.text : ''}</div>
      <div class="liturgical-text-block">${BCPEucharist.SURSUM_CORDA_CLOSE}</div>
      <h4 class="section-title">EL SANCTUS</h4>
      <div class="liturgical-text-block">${BCPEucharist.SANCTUS}</div>
    </div>

    <div class="mass-section canon-section">
      <h3 class="section-title main-section">✠ LA ORACIÓN DE CONSAGRACIÓN</h3>
      <div class="liturgical-text-block">${BCPEucharist.PRAYER_OF_CONSECRATION}</div>
    </div>

    <div class="mass-section">
      <h3 class="section-title">✠ LA ORACIÓN DEL SEÑOR</h3>
      <div class="liturgical-text-block">${BCPEucharist.LORDS_PRAYER_BEFORE_EMBOLISM}</div>
      <h4 class="section-title">EL EMBOLISMO</h4>
      <div class="liturgical-text-block">${BCPEucharist.EMBOLISM}</div>
    </div>

    <div class="mass-section">
      <h3 class="section-title">✠ LA FRACCIÓN</h3>
      <div class="liturgical-text-block">${fraccionSinAleluya ? BCPEucharist.FRACTION_LENT : BCPEucharist.FRACTION}</div>
      <h4 class="section-title">ORACIÓN DE HUMILDE ACCESO</h4>
      <div class="liturgical-text-block">${BCPEucharist.HUMBLE_ACCESS}</div>
      <h4 class="section-title">EL AGNUS DEI</h4>
      <div class="liturgical-text-block">${BCPEucharist.AGNUS_DEI}</div>
    </div>

    <div class="mass-section">
      <h3 class="section-title">✠ LA ADMINISTRACIÓN DE LA COMUNIÓN</h3>
      <div class="liturgical-text-block">${BCPEucharist.ADMINISTRATION}</div>
    </div>

    <div class="mass-section">
      <h3 class="section-title">✠ ORACIÓN DESPUÉS DE LA COMUNIÓN</h3>
      <div class="liturgical-text-block">${BCPEucharist.POST_COMMUNION}</div>
    </div>

    ${isMaundy ? `<div class="mass-section">
      <h3 class="section-title main-section">✠ AL TERMINAR LA LITURGIA</h3>
      ${BCPHolyWeek.render('maundyThursdayClosing')}
    </div>` : `<div class="mass-section">
      <h3 class="section-title main-section">✠ LA BENDICIÓN Y LA DESPEDIDA</h3>
      ${cierreCeniza}
      <div class="liturgical-text-block">${BCPEucharist.BLESSING}</div>
      ${bendicionVigilia}
      <div class="liturgical-text-block">${despedidaConAleluya ? BCPEucharist.DISMISSAL_ALLELUIA : BCPEucharist.DISMISSAL}</div>
    </div>`}
`;
  };

  // El Credo y las Oraciones del Pueblo: en el Texto Antiguo Renovado el libro trae su propia redacción de ambos.
  // En el Renovado el libro cierra estas oraciones con «El Celebrante puede entonces decir la Exhortación»: solo se imprime
  // cuando la Exhortación viene a continuación (no con el Orden Penitencial, que ya la dijo, ni en la Vigilia).
  const prayersHtml = conExhortacion => `<div class="mass-section intercessions">
      <h3 class="section-title main-section">✠ ORACIÓN DE LOS FIELES</h3>
      ${renewed ? BCPHolyWeek.render('renewedPrayers', '', null, null, { sinTitulo: true, sin: conExhortacion ? [] : [RUBRICA_EXHORTACION] }) : `<div class="liturgical-text-block">${BCPEucharist.PRAYERS_OF_THE_PEOPLE}</div>`}
    </div>`;
  const creedAndPrayersHtml = `<div class="mass-section">
      <h3 class="section-title">✠ EL CREDO NICENO</h3>
      ${renewed ? rat('renewedCreed') : `<div class="liturgical-text-block">${BCPEucharist.CREED}</div>`}
    </div>

    ${prayersHtml(!penitential)}`;

  // Las cuatro lecturas del día (primera, salmo, segunda, Evangelio). Las usa la Liturgia de la Palabra y, el Viernes y el
  // Sábado Santo, el rito propio, donde sustituyen al marcador LECTURAS de holyweek-data.js.
  // Feria sin lecturas propias: las cuatro lecciones del Leccionario del Oficio Diario, con el salmo de cada Oración; el
  // celebrante elige cuáles lee. Una lección que es de un Evangelio se anuncia como Evangelio. El † del libro (capítulo que
  // puede abreviarse) se avisa con una rúbrica: el capítulo sale entero.
  const officeReading = (l, tipo) => {
    if (!l || !l.data) return '';
    const shown = l.label || translateBibleReference(BCPDailyOffice.shownRef(l.ref));
    const abrev = l.abrev ? `<p class="rubric">Puede abreviarse: vv. ${l.abrev.replace(/,/g, ', ')}.</p>` : '';
    return abrev + fmtReading(shown, l.data, !l.label && getGospelAuthor(shown) ? 'gospel' : tipo);
  };
  const officeBlock = (titulo, o) => `
      <div class="office-readings">
        <h3 class="section-title">✠ ${titulo}</h3>
        ${o.psalms.map(p => fmtPsalm(translateBibleReference(p.ref), p.verses)).join('')}
        ${officeReading(o.first, 'first')}
        ${officeReading(o.second, 'second')}
      </div>`;
  const officeHtml = !d.office ? '' : `
      <p class="rubric">✠ Esta feria no tiene lecturas propias asignadas: se ofrecen las del Leccionario del Oficio Diario (libro, p. 734) para el ${d.date.toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}. El celebrante elige cuáles lee.</p>
      ${officeBlock('LECCIONES DE LA ORACIÓN MATUTINA', d.office.mp)}
      ${officeBlock('LECCIONES DE LA ORACIÓN VESPERTINA', d.office.ep)}`;
  const readingsHtml = d.office ? officeHtml : `
      ${d.firstReading && d.readings ? fmtReading(translateBibleReference(d.readings.first), d.firstReading, 'first') : '<p class="rubric">[Primera lectura no especificada para este día]</p>'}
      ${d.psalmVerses && d.psalmVerses.length && d.readings ? fmtPsalm(translateBibleReference(d.readings.psalm), d.psalmVerses, d.psalmAnt) : ''}
      ${d.secondReading && d.readings && d.readings.second ? fmtReading(translateBibleReference(d.readings.second), d.secondReading, 'second') : ''}
      ${d.gospel && d.readings ? fmtReading(translateBibleReference(d.readings.gospel), d.gospel, 'gospel') : '<p class="rubric">[Evangelio no especificado para este día]</p>'}`;

  // Liturgia de las Palmas: de las tres citas del libro sale solo el Evangelio del año que toca, con su texto.
  const leerPalmas = ref => (isPalm && ref === palmGospel(d.dayInfo).ref && d.vigilTexts && d.vigilTexts[ref]) ? fmtReading(translateBibleReference(ref), d.vigilTexts[ref], 'palmas') : '';

  // Viernes y Sábado Santo: el libro no celebra la Eucaristía esos días; tienen su rito propio (holyweek.js, texto del
  // libro en español). El Sábado Santo añade la Gran Vigilia Pascual, que SÍ lleva Eucaristía (la primera de Pascua).
  const noEucharist = noEucharistNotice(d.dayInfo);
  if (noEucharist) {
    const leerVigilia = (ref, cita, tipo) => d.vigilTexts && d.vigilTexts[ref] ? fmtReading(translateBibleReference(ref), d.vigilTexts[ref], 'vigil') : '';
    const vigiliaHtml = key !== 'holySaturday' ? '' : `
    <div class="mass-section vigil-section">
      <h3 class="section-title main-section">✠ LA GRAN VIGILIA DE RESURRECCIÓN</h3>
      ${BCPHolyWeek.render('easterVigilIntro')}
    </div>
    <div class="mass-section vigil-section">
      <h3 class="section-title main-section">✠ EL SERVICIO DE LA LUZ</h3>
      ${BCPHolyWeek.render('easterVigilLight')}
      <h4 class="section-title">EL MARCADO DEL CIRIO PASCUAL (OPCIONAL)</h4>
      ${BCPHolyWeek.render('easterVigilCandle')}
      ${BCPHolyWeek.render('easterVigilLightLit')}
    </div>
    <div class="mass-section vigil-section">
      <h3 class="section-title main-section">✠ EL SERVICIO DE LAS LECTURAS</h3>
      ${BCPHolyWeek.render('easterVigilReadings', '', leerVigilia, null, { sinTitulo: true })}
    </div>
    <div class="mass-section vigil-section">
      <h3 class="section-title main-section">✠ LA ACLAMACIÓN PASCUAL Y LA PALABRA</h3>
      ${BCPHolyWeek.render('easterVigilWord', '', leerVigilia, null, { sinTitulo: true })}
    </div>
    <!-- Tras el Sermón, uno de los tres ritos que el libro permite (l. 15643-15654): sin candidatos, la Renovación de los Votos
         Bautismales; si solo hay Bautismos, el Santo Bautismo «comenzando con la Exhortación»; si hay Bautismos y
         Confirmaciones, el Santo Bautismo con Confirmación, Recepción y Reafirmación. En ninguno se dice el Credo Niceno. -->
    <div class="mass-section vigil-section">
      ${d.baptism === 'baptism' ? `<h3 class="section-title main-section">✠ EL SANTO BAUTISMO</h3>
      ${BCPHolyWeek.render('easterVigilBaptism')}`
      : d.baptism === 'baptismConf' ? `<h3 class="section-title main-section">✠ EL SANTO BAUTISMO CON CONFIRMACIÓN, RECEPCIÓN Y REAFIRMACIÓN</h3>
      ${BCPHolyWeek.render('easterVigilBaptismConf')}
      ${BCPHolyWeek.render('easterVigilContinues')}`
      : `${BCPHolyWeek.render('easterVigilRenewal')}
      ${BCPHolyWeek.render('easterVigilContinues')}`}
    </div>
    ${d.baptism === 'baptism' ? '' : prayersHtml(false)}
    ${eucharistEndHtml({ preface: BCPPropers.PREFACES.easter, vigil: true, sinConfesion: d.baptism === 'baptism' })}`;
    return `
  <div class="liturgy-document">
    ${headHtml}

    <div class="mass-section">
      <h3 class="section-title main-section">✠ ${d.dayInfo.nameEs || d.dayInfo.name}</h3>
      ${BCPHolyWeek.render(key, readingsHtml)}
    </div>
    ${vigiliaHtml}

    ${footHtml}
  </div>`;
  }

  // El Texto Estándar reorganizado al orden de 1662 (LOC l. 3706-3736): el Padrenuestro, la Colecta por la pureza, el Decálogo, la Colecta del
  // Día, las lecturas, el Credo Niceno, el Sermón, el Ofertorio, las Oraciones del Pueblo, la Exhortación, la Confesión y la Absolución, las
  // Palabras Reconfortantes, el Sursum Corda, el Sanctus, el Humilde Acceso, la Oración de Consagración y la Comunión (partida según su nota
  // al pie), el Padrenuestro, la Oración Posterior a la Comunión, el Gloria y la Bendición. No lleva Aclamación, Kyrie propio (lo hacen las
  // respuestas del Decálogo), paz, Fracción ni Agnus Dei, porque el libro no los nombra en ese orden.
  if (order1662) {
    const pf = d.preface;
    const gloria1662 = shouldOmitGloria(d.dayInfo) ? `<p class="rubric">${gloriaOmittedRubric(d.dayInfo)}</p>` : `<div class="liturgical-text-block">${BCPEucharist.GLORIA}</div>`;
    return `
  <div class="liturgy-document">

    ${headHtml}

    <div class="mass-section">
      <h3 class="section-title main-section">✠ ORDEN DE LA SANTA COMUNIÓN SEGÚN EL LIBRO DE ORACIÓN COMÚN DE 1662</h3>
      <p class="rubric">El Texto Estándar Anglicano reorganizado al orden de 1662.</p>
      <h4 class="section-title">EL PADRENUESTRO</h4>
      <div class="liturgical-text-block">${BCPEucharist.LORDS_PRAYER_TEXT}</div>
      <h4 class="section-title">LA COLECTA POR PUREZA</h4>
      <div class="liturgical-text-block">${BCPEucharist.COLLECT_FOR_PURITY}</div>
      <h4 class="section-title">EL DECÁLOGO</h4>
      ${BCPHolyWeek.render('decalogue', '', null, null, { sinTitulo: true })}
    </div>

    <div class="mass-section">
      <h3 class="section-title">✠ LA COLECTA DEL DÍA</h3>
      <div class="liturgical-text-block">${BCPEucharist.SALUTATION}</div>
      <div class="prayer-text collect-text">${d.collect}</div>
      ${d.collectBorrowed ? '<p class="rubric">✠ Esta feria no tiene Colecta propia: se repite la del Domingo o fiesta correspondiente.</p>' : ''}
      ${SHOW_COLLECT_TRANSLATION_NOTE && BCPPropers.isCollectTranslated(d.collectKey) ? `<p class="rubric">${COLLECT_TRANSLATION_NOTE}</p>` : ''}
    </div>

    <div class="mass-section">
      <h3 class="section-title main-section">✠ LITURGIA DE LA PALABRA</h3>
      ${d.borrowedFromSunday ? '<p class="rubric">✠ Esta feria no tiene lecturas propias asignadas: se repiten las del Domingo o fiesta correspondiente.</p>' : ''}
      ${readingsHtml}
    </div>

    <div class="mass-section">
      <h3 class="section-title">✠ EL CREDO NICENO</h3>
      <div class="liturgical-text-block">${BCPEucharist.CREED}</div>
    </div>

    <div class="mass-section">
      <p class="rubric">✠ EL SERMÓN — El Celebrante predica. Sigue un momento de silencio.</p>
    </div>

    <div class="mass-section">
      <h3 class="section-title main-section">✠ EL OFERTORIO</h3>
      <div class="liturgical-text-block">${BCPEucharist.OFFERTORY_SENTENCE}</div>
    </div>

    ${prayersHtml(true)}

    <div class="mass-section">
      <h3 class="section-title">✠ LA EXHORTACIÓN</h3>
      ${BCPHolyWeek.render('exhortation', '', null, null, { sinTitulo: true })}
    </div>

    <div class="mass-section">
      <h3 class="section-title">✠ CONFESIÓN Y ABSOLUCIÓN DE LOS PECADOS</h3>
      <div class="liturgical-text-block">${BCPEucharist.CONFESSION}</div>
      <h4 class="section-title">PALABRAS RECONFORTANTES</h4>
      <div class="liturgical-text-block">${BCPEucharist.COMFORTABLE_WORDS}</div>
    </div>

    <div class="mass-section">
      <h3 class="section-title">✠ PREFACIO: ${pf ? pf.title.toUpperCase() : 'PREFACIO COMÚN'}</h3>
      <div class="liturgical-text-block">${BCPEucharist.SURSUM_CORDA}</div>
      <div class="prayer-text">${pf ? pf.text : ''}</div>
      <div class="liturgical-text-block">${BCPEucharist.SURSUM_CORDA_CLOSE}</div>
      <h4 class="section-title">EL SANCTUS</h4>
      <div class="liturgical-text-block">${BCPEucharist.SANCTUS}</div>
    </div>

    <div class="mass-section">
      <h3 class="section-title">✠ ORACIÓN DE HUMILDE ACCESO</h3>
      <div class="liturgical-text-block">${BCPEucharist.HUMBLE_ACCESS}</div>
    </div>

    <div class="mass-section canon-section">
      <h3 class="section-title main-section">✠ LA ORACIÓN DE CONSAGRACIÓN</h3>
      <div class="liturgical-text-block">${BCPEucharist.CONSECRATION_1662_A}</div>
    </div>

    <div class="mass-section">
      <h3 class="section-title">✠ LA ADMINISTRACIÓN DE LA COMUNIÓN</h3>
      <div class="liturgical-text-block">${BCPEucharist.ADMINISTRATION}</div>
    </div>

    <div class="mass-section">
      <h3 class="section-title">✠ LA ORACIÓN DEL SEÑOR</h3>
      <div class="liturgical-text-block">${BCPEucharist.LORDS_PRAYER}</div>
    </div>

    <div class="mass-section">
      <h3 class="section-title">✠ ORACIÓN DESPUÉS DE LA COMUNIÓN</h3>
      <div class="liturgical-text-block">${BCPEucharist.POST_COMMUNION}</div>
      <h4 class="section-title">O BIEN, EL RESTO DE LA ORACIÓN DE CONSAGRACIÓN</h4>
      <div class="liturgical-text-block">${BCPEucharist.CONSECRATION_1662_B}</div>
    </div>

    <div class="mass-section">
      <h3 class="section-title">✠ EL GLORIA EN LAS ALTURAS</h3>
      ${gloria1662}
    </div>

    <div class="mass-section">
      <h3 class="section-title main-section">✠ LA BENDICIÓN</h3>
      <div class="liturgical-text-block">${BCPEucharist.BLESSING}</div>
    </div>

    ${footHtml}

  </div>`;
  }

  return `
  <div class="liturgy-document">

    ${headHtml}

    ${isPalm ? `<!-- ═══════════════ LITURGIA DE LAS PALMAS ═══════════════ -->
    <div class="mass-section">
      <h3 class="section-title main-section">✠ DOMINGO DE RAMOS</h3>
      ${BCPHolyWeek.render('palmSundayPalms', '', leerPalmas, null, { evangelista: palmGospel(d.dayInfo).evangelista })}
    </div>` : ''}

    <!-- ═══════════════ RITOS INICIALES ═══════════════ -->
    ${isPalm ? `<div class="mass-section">
      <h3 class="section-title main-section">✠ EN LA EUCARISTÍA</h3>
      <p class="rubric">Cuando la Liturgia de las Palmas precede inmediatamente a la Eucaristía, la celebración comienza con el Saludo y la Colecta del Día.</p>
    </div>` : isAsh ? `<div class="mass-section">
      <h3 class="section-title main-section">✠ MIÉRCOLES DE CENIZA</h3>
      ${BCPHolyWeek.render('ashWednesdayOpening')}
    </div>

    <div class="mass-section">
      <h3 class="section-title main-section">✠ INVITACIÓN A LA SANTA CUARESMA</h3>
      ${BCPHolyWeek.render('ashWednesdayInvitation')}
    </div>` : `<div class="mass-section">
      <h3 class="section-title main-section">✠ RITOS INICIALES</h3>
      <h4 class="section-title">LA ACLAMACIÓN</h4>
      <div class="liturgical-text-block">${isMaundy ? '' : ({ lent: BCPEucharist.ACCLAMATION_LENT, holyWeek: BCPEucharist.ACCLAMATION_HOLYWEEK, easter: BCPEucharist.ACCLAMATION_EASTER, pentecost: BCPEucharist.ACCLAMATION_PENTECOST, advent: BCPEucharist.ACCLAMATION_ADVENT, christmas: BCPEucharist.ACCLAMATION_CHRISTMAS, epiphany: BCPEucharist.ACCLAMATION_EPIPHANY, allSaints: BCPEucharist.ACCLAMATION_ALLSAINTS })[acclamation] || BCPEucharist.ACCLAMATION}</div>
      ${isMaundy ? BCPHolyWeek.render('maundyThursdayOpening') : ''}

      <h4 class="section-title">LA COLECTA POR PUREZA</h4>
      <div class="liturgical-text-block">${BCPEucharist.COLLECT_FOR_PURITY}</div>

      ${penitential ? `<p class="rubric">Luego, de rodillas en cuanto sea posible:</p>
      <h4 class="section-title">EL DECÁLOGO</h4>
      ${BCPHolyWeek.render('decalogue', '', null, null, { sinTitulo: true })}` : `<h4 class="section-title">RESUMEN DE LA LEY</h4>
      <div class="liturgical-text-block">${BCPEucharist.SUMMARY_OF_LAW}</div>`}

      ${penitential ? `

      <h4 class="section-title">LA EXHORTACIÓN (opcional)</h4>
      ${BCPHolyWeek.render('exhortation', '', null, null, { sinTitulo: true })}

      <h4 class="section-title">CONFESIÓN Y ABSOLUCIÓN DE LOS PECADOS</h4>
      ${renewed ? rat('renewedConfession') : `<div class="liturgical-text-block">${BCPEucharist.CONFESSION}</div>
      <h4 class="section-title">PALABRAS RECONFORTANTES</h4>
      <div class="liturgical-text-block">${BCPEucharist.COMFORTABLE_WORDS}</div>`}
      ` : ''}
      <h4 class="section-title">${d.trisagion ? 'EL TRISAGIO' : 'KYRIE'}</h4>
      <div class="liturgical-text-block">${d.trisagion ? BCPEucharist.TRISAGION : BCPEucharist.KYRIE}</div>

      ${penitential ? '' : `<h4 class="section-title">EL GLORIA EN LAS ALTURAS</h4>
      ${shouldOmitGloria(d.dayInfo)
        ? `<p class="rubric">${gloriaOmittedRubric(d.dayInfo)}</p>`
        : `<div class="liturgical-text-block">${BCPEucharist.GLORIA}</div>`}`}
    </div>`}

    <!-- COLECTA DEL DÍA (el Miércoles de Ceniza va dentro de la Invitación a la santa Cuaresma, tras el silencio) -->
    ${isAsh ? '' : `<div class="mass-section">
      <h3 class="section-title">✠ LA COLECTA DEL DÍA</h3>
      <div class="liturgical-text-block">${BCPEucharist.SALUTATION}</div>
      <div class="prayer-text collect-text">${d.collect}</div>
      ${d.collectBorrowed ? '<p class="rubric">✠ Esta feria no tiene Colecta propia: se repite la del Domingo o fiesta correspondiente.</p>' : ''}
      ${SHOW_COLLECT_TRANSLATION_NOTE && BCPPropers.isCollectTranslated(d.collectKey) ? `<p class="rubric">${COLLECT_TRANSLATION_NOTE}</p>` : ''}
    </div>`}

    <!-- ═══════════════ LITURGIA DE LA PALABRA ═══════════════ -->
    <div class="mass-section">
      <h3 class="section-title main-section">✠ LITURGIA DE LA PALABRA</h3>

      ${d.borrowedFromSunday ? '<p class="rubric">✠ Esta feria no tiene lecturas propias asignadas: se repiten las del Domingo o fiesta correspondiente.</p>' : ''}

      ${readingsHtml}
    </div>

    <div class="mass-section">
      <p class="rubric">✠ EL SERMÓN — El Celebrante predica. Sigue un momento de silencio.</p>
    </div>

    ${isMaundy ? `<div class="mass-section">
      ${BCPHolyWeek.render('maundyThursdayFootWashing')}
    </div>` : ''}

    ${isPalm ? `<div class="mass-section">
      <p class="rubric">Siguiendo el Sermón, cuando ha precedido la Liturgia de las Palmas, el Credo de Nicea y las Oraciones del Pueblo pueden omitirse en la Eucaristía.</p>
    </div>` : isAsh ? `<div class="mass-section">
      <h3 class="section-title main-section">✠ SALMO PENITENCIAL E IMPOSICIÓN DE LA CENIZA</h3>
      ${BCPHolyWeek.render('ashWednesdayAshes', '', null, null, { sinTitulo: true })}
    </div>

    <div class="mass-section">
      <h3 class="section-title main-section">✠ CONFESIÓN Y LETANÍA DE PENITENCIA</h3>
      ${BCPHolyWeek.render('ashWednesdayConfession', '', null, null, { sinTitulo: true })}
    </div>

    <div class="mass-section">
      ${BCPHolyWeek.render('ashWednesdayAbsolution')}
    </div>` : creedAndPrayersHtml}

    ${eucharistEndHtml({ ash: isAsh })}

    ${footHtml}

  </div>`;
}

// ══════════════════════════════════════════════════════════════════════════
//  CONTROLADOR UI
// ══════════════════════════════════════════════════════════════════════════
// Los días con rito propio en el libro: el orden de la liturgia (Penitencial, 1662) no se les aplica.
const DIAS_CON_RITO_PROPIO = { palmSunday: 'El Domingo de Ramos', ashWednesday: 'El Miércoles de Ceniza', maundyThursday: 'El Jueves Santo', goodFriday: 'El Viernes Santo', holySaturday: 'El Sábado Santo' };

// Qué desplegables tienen efecto un día, con la forma y el orden pedidos (decisión del usuario, 2026-11-27: la pantalla no
// debe dejar elegida una opción que la liturgia no lleva). Son las mismas condiciones que aplica buildLiturgyHTML;
// test-bcp2019.js 17 comprueba que lo que aquí no se puede elegir no cambia nada y lo que sí, cambia.
function opcionesDelDia(dayInfo, form, opening) {
  const propio = DIAS_CON_RITO_PROPIO[dayInfo.key];
  const forma = dayInfo.key !== 'goodFriday';          // el Viernes Santo no hay Eucaristía
  const orden = !propio;
  const orden1662 = orden && form !== 'renewed';
  const apertura = !orden || (opening === 'order1662' && !orden1662) ? 'standard' : opening;
  const kyrie = (!propio || dayInfo.key === 'maundyThursday') && apertura !== 'order1662';   // el Jueves Santo conserva el Kyrie
  const avisos = [];
  if (propio) avisos.push(`${propio} tiene su rito propio en el libro: el orden de la liturgia no se cambia${kyrie ? '' : ' y no hay opción de Kyrie o Trisagio'}.${forma ? '' : ' No hay Eucaristía, así que tampoco se elige la forma.'}`);
  else if (form === 'renewed') avisos.push('El orden de 1662 es solo del Texto Estándar Anglicano.');
  else if (apertura === 'order1662') avisos.push('En el orden de 1662 no hay Kyrie ni Trisagio: el pueblo responde a cada mandamiento del Decálogo.');
  return { forma, orden, orden1662, apertura, kyrie, vigilia: dayInfo.key === 'holySaturday', avisos };
}

// Pone los desplegables de acuerdo con el día y la forma. Lo que la persona eligió se recuerda (dataset.elegido) y vuelve
// cuando otra fecha lo permite.
function actualizarOpciones() {
  const val = document.getElementById('date-picker').value;
  const date = new Date(val + 'T12:00:00');
  const formEl = document.getElementById('form-select'), ordenEl = document.getElementById('opening-select');
  const kyrieEl = document.getElementById('kyrie-select'), vigiliaEl = document.getElementById('vigil-select');
  if (!val || isNaN(date.getTime()) || !formEl || !ordenEl || !kyrieEl || !vigiliaEl) return;
  for (const el of [ordenEl, kyrieEl]) if (!el.dataset.elegido) el.dataset.elegido = el.value;
  const o = opcionesDelDia(BCPCalendar.getDay(date), formEl.value, ordenEl.dataset.elegido);
  formEl.disabled = !o.forma;
  ordenEl.disabled = !o.orden;
  const opcion1662 = ordenEl.querySelector('option[value="order1662"]');
  if (opcion1662) opcion1662.disabled = !o.orden1662;
  ordenEl.value = o.apertura;
  kyrieEl.disabled = !o.kyrie;
  kyrieEl.value = o.kyrie ? kyrieEl.dataset.elegido : 'kyrie';
  const grupoVigilia = vigiliaEl.closest('.control-group');
  if (grupoVigilia) grupoVigilia.classList.toggle('hidden', !o.vigilia);
  const aviso = document.getElementById('options-note');
  if (aviso) { aviso.textContent = o.avisos.join(' '); aviso.classList.toggle('hidden', !o.avisos.length); }
}

document.addEventListener('DOMContentLoaded', () => {
  // Fecha local (toISOString() usa UTC y por la tarde/noche en América da el
  // día siguiente).
  const today = new Date();
  const pad = n => String(n).padStart(2, '0');
  document.getElementById('date-picker').value = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  document.getElementById('date-picker').addEventListener('change', updateDayInfo);
  updateDayInfo();
  document.getElementById('generate-btn').addEventListener('click', handleGenerate);

  // Cambiar la fecha o una opción con la liturgia ya en pantalla la vuelve a generar con ella. Sin esto la pantalla (y el
  // Librito y el Word, que parten del mismo estado) seguían con la opción anterior mientras el selector decía otra.
  for (const id of ['date-picker', 'form-select', 'opening-select', 'kyrie-select', 'vigil-select']) {
    const el = document.getElementById(id);
    if (el) el.addEventListener('change', () => {
      if (id === 'opening-select' || id === 'kyrie-select') el.dataset.elegido = el.value;
      actualizarOpciones();   // primero los desplegables quedan coherentes; con eso se vuelve a generar
      regenerarSiHayLiturgia();
    });
  }
  actualizarOpciones();
});

// `currentMassState` vale null MIENTRAS genera, así que no sirve para saber si hay liturgia en pantalla: de eso se encarga
// `liturgiaGenerada`. Un cambio durante una generación se anota y, al terminar, se repite una vez con lo último elegido.
let regenerarPendiente = false, liturgiaGenerada = false;
async function regenerarSiHayLiturgia() {
  const btn = document.getElementById('generate-btn');
  if (btn && btn.disabled) { regenerarPendiente = true; return; }
  if (!liturgiaGenerada) return;   // aún no hay liturgia en pantalla: se genera con el botón
  const val = document.getElementById('date-picker').value;
  if (!val || isNaN(new Date(val + 'T12:00:00').getTime())) return;
  await handleGenerate({ scroll: false });
}

function updateDayInfo() {
  const val = document.getElementById('date-picker').value;
  if (!val) return;
  const date = new Date(val + 'T12:00:00');
  if (isNaN(date.getTime())) return;
  const dayInfo = BCPCalendar.getDay(date);
  const infoEl = document.getElementById('liturgy-info');
  infoEl.classList.remove('hidden');
  document.getElementById('feast-name').textContent = dayInfo.nameEs || dayInfo.name;
  document.getElementById('season-info').textContent = `Color: ${getColorName(dayInfo.color)} · Rango: ${getRankName(dayInfo.rank)}`;
  document.getElementById('cycle-info').textContent = `Ciclo dominical: ${dayInfo.cycle}`;
}

// `opts.scroll === false` (al regenerar por un cambio de opción) no mueve la pantalla al resultado.
async function handleGenerate(opts) {
  const val = document.getElementById('date-picker').value;
  if (!val) { alert('Por favor selecciona una fecha.'); return; }
  const date = new Date(val + 'T12:00:00');
  if (isNaN(date.getTime())) { alert('La fecha no es válida. Por favor selecciona una fecha.'); return; }

  const loading = document.getElementById('loading');
  const output = document.getElementById('liturgy-output');
  loading.classList.remove('hidden');
  output.classList.add('hidden');
  output.innerHTML = '';

  currentMassState = null; // se reasigna dentro de generateLiturgy() solo si tiene éxito

  const generateBtn = document.getElementById('generate-btn');
  if (generateBtn) generateBtn.disabled = true;

  try {
    const formSelect = document.getElementById('form-select');
    const vigilSelect = document.getElementById('vigil-select');
    const openingSelect = document.getElementById('opening-select'), kyrieSelect = document.getElementById('kyrie-select');
    const html = await generateLiturgy(date, { form: formSelect ? formSelect.value : 'standard', baptism: vigilSelect ? vigilSelect.value : 'renewal', opening: openingSelect ? openingSelect.value : 'standard', kyrie: kyrieSelect ? kyrieSelect.value : 'kyrie' });
    output.innerHTML = html;
    output.classList.remove('hidden');
    liturgiaGenerada = true;
    if (!opts || opts.scroll !== false) output.scrollIntoView({ behavior: 'smooth' });
  } catch (e) {
    console.error('Error generando liturgia:', e);
    output.innerHTML = `<div class="liturgy-document" style="padding:2rem"><p class="error">Error al generar la liturgia: ${escapeHtml(e.message)}</p><pre style="font-size:0.8rem;color:#666">${escapeHtml(e.stack || '')}</pre></div>`;
    output.classList.remove('hidden');
  } finally {
    loading.classList.add('hidden');
    if (generateBtn) generateBtn.disabled = false;
  }
  // Se cambió una opción mientras generaba: se repite una vez, ya con lo último elegido.
  if (regenerarPendiente) { regenerarPendiente = false; await handleGenerate({ scroll: false }); }
}

function openLibrito() {
  if (!currentMassState) {
    alert('Por favor, genera la liturgia primero pulsando "✠ GENERAR LA SANTA EUCARISTÍA".');
    return;
  }
  BCPLibrito.show(currentMassState);
}

window.toggleDarkMode = function () {
  document.body.classList.toggle('dark-mode');
  const btn = document.getElementById('dark-mode-btn');
  if (document.body.classList.contains('dark-mode')) {
    btn.innerHTML = '☀️ Modo Claro';
  } else {
    btn.innerHTML = '🌙 Modo Noche';
  }
};
