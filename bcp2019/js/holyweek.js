/**
 * holyweek.js — Pinta las liturgias de la Semana Santa (BCP 2019, Texto Estándar) a partir de holyweek-data.js.
 *
 * Los textos NO se escriben aquí: vienen del libro oficial en español, cortados por bcp2019-tools/build-holyweek.js.
 * Este archivo solo sabe presentarlos: en la liturgia principal (mismo marcado que eucharist.js, para que la
 * exportación a Word los reconozca) y en el Librito del pueblo.
 *
 * Secciones (ver holyweek-data.js): palmSundayPalms, maundyThursdayOpening, maundyThursdayFootWashing,
 * maundyThursdayClosing, goodFriday, holySaturday. El marcador LECTURAS lo sustituye el app con las lecturas del día.
 */
const BCPHolyWeek = (() => {
  const DATA = BCP_HOLYWEEK_DATA;
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const ETIQUETA = { CEL: ['Cel.', 'sacerdote'], OFIC: ['Ofic.', 'sacerdote'], OBISPO: ['Obispo', 'sacerdote'], PRES: ['Pres.', 'sacerdote'], DIAC: ['Diác.', 'sacerdote'],
    LECTOR: ['Lector', 'lector'], PUEBLO: ['Pueblo', 'pueblo'], TODOS: ['Todos', 'todos'] };

  // El saludo antes de cada Evangelio (DECISIÓN DEL USUARIO, 2026-11-27). El libro no lo trae ante el Evangelio, así que no
  // está en holyweek-data.js (copia del libro): se antepone aquí al anuncio de la Entrada Triunfal y al de la Vigilia, igual
  // que app.js lo antepone al Evangelio de cada día.
  const SALUDO = [{ t: 'DIAC', x: 'El Señor esté con ustedes.' }, { t: 'PUEBLO', x: 'Y con tu espíritu.' }];
  const ANUNCIO = /^El Santo Evangelio de nuestro Señor Jesucristo según/;
  // Versos que dice TODO el pueblo: van como las demás partes del pueblo (en negrita, también en el Word). En el Texto
  // Antiguo Renovado lo son todos; en los ritos propios, el Padrenuestro, las confesiones, el Gloria y el Credo.
  const VERSO_DE_TODOS = /^(Padre Nuestro|Padre santísimo y misericordioso|Dios todopoderoso, Padre de nuestro Señor Jesucristo|Gloria a Dios en el cielo|Creo en )/;
  const esDeTodos = (nombre, it) => it.t === 'V' && (/^renewed/.test(nombre) || VERSO_DE_TODOS.test(it.x));

  // Los elementos de una sección tal como se pintan. `opts.sinTitulo` omite el título con que abre (el app pone el suyo);
  // `opts.sin` omite las líneas con ese texto exacto (una rúbrica que ese día no corresponde); `opts.evangelista` rellena el
  // blanco que el libro deja en el anuncio de la Entrada Triunfal («según ______»); `opts.cortarEn` recorta el texto en
  // verso desde esa cadena (la doxología del Padrenuestro cuando le sigue el embolismo).
  function preparar(nombre, opts) {
    let items = DATA[nombre];
    if (!items) return null;
    if (opts.sinTitulo && items[0] && items[0].t === 'T') items = items.slice(1);
    if (opts.sin) items = items.filter(i => !opts.sin.includes(i.x));
    if (opts.cortarEn) items = items.map(i => (i.t === 'V' && i.x.includes(opts.cortarEn)) ? { ...i, x: i.x.slice(0, i.x.indexOf(opts.cortarEn)) } : i);
    const out = [];
    for (const it of items) {
      if (it.t === 'DIAC' && ANUNCIO.test(it.x)) {
        out.push(...SALUDO, opts.evangelista ? { ...it, x: it.x.replace(/_{5,}/, opts.evangelista) } : it);
      } else out.push(it);
    }
    return out;
  }
  const TEXTOS = ['LECCION', 'EVANGELIO', 'PALMAS'];

  // Liturgia principal: devuelve el HTML de la sección. `lecturas` es el HTML con las lecturas que sustituye a LECTURAS.
  // `leer(ref, citaDelLibro, tipo)` devuelve el HTML del texto bíblico de una lección de la Vigilia (tipo 'LECCION' o
  // 'EVANGELIO') o del Evangelio de la Entrada Triunfal del año que toca ('PALMAS'); sin él, esas citas no se pintan.
  // `prefacio()` devuelve el HTML del prefacio del día, que va donde el libro dice «Inserta el Prefacio indicado» (Texto
  // Antiguo Renovado). `opts`: ver preparar().
  function render(nombre, lecturas = '', leer = null, prefacio = null, opts = {}) {
    const items = preparar(nombre, opts);
    if (!items) return '';
    let html = '', bloque = '', trasTodos = false;
    const cierra = () => { if (bloque) { html += `<div class="liturgical-text-block holyweek-rite">${bloque}</div>`; bloque = ''; } };
    for (const it of items) {
      const todos = esDeTodos(nombre, it), seguido = todos && trasTodos;
      trasTodos = todos;
      if (it.t === 'LECTURAS') { cierra(); html += lecturas; continue; }
      if (it.t === 'PREFACIO') { cierra(); html += prefacio ? prefacio() : ''; continue; }
      if (TEXTOS.includes(it.t)) { cierra(); html += leer ? leer(it.ref, it.x, it.t) : ''; continue; }
      const x = esc(it.x);
      if (it.t === 'T') bloque += `<span class="lit-title">${x}</span>`;
      else if (it.t === 'R') bloque += `<span class="lit-rubric">(${x})</span>`;
      else if (it.t === 'REF') bloque += `<span class="lit-rubric">${x}</span>`;
      else if (it.t === 'P') bloque += `<span class="lit-prayer">${x}</span>`;
      else if (todos) bloque += `<span class="lit-line todos"><span class="lit-label">${seguido ? '' : 'Todos'}</span><span class="lit-text">${x.replace(/\n/g, '<br>')}</span></span>`;
      else if (it.t === 'V') bloque += `<span class="lit-prayer">${x.replace(/\n/g, '<br>')}</span>`;
      else if (ETIQUETA[it.t]) bloque += `<span class="lit-line ${ETIQUETA[it.t][1]}"><span class="lit-label">${ETIQUETA[it.t][0]}</span><span class="lit-text">${x}</span></span>`;
    }
    cierra();
    return html;
  }

  // Librito del pueblo: las rúbricas como instrucciones, las partes del pueblo en negrita, las oraciones íntegras.
  function renderLibrito(nombre, lecturas = '', leer = null, prefacio = null, opts = {}) {
    const items = preparar(nombre, opts);
    if (!items) return '';
    let html = '';
    for (const it of items) {
      if (it.t === 'LECTURAS') { html += lecturas; continue; }
      if (it.t === 'PREFACIO') { html += prefacio ? prefacio() : ''; continue; }
      if (TEXTOS.includes(it.t)) { html += leer ? leer(it.ref, it.x, it.t) : ''; continue; }
      const x = esc(it.x);
      if (it.t === 'T') html += `<h3>${x}</h3>`;
      else if (it.t === 'R') html += `<div class="librito-instruction"><p>${x}</p></div>`;
      else if (it.t === 'REF') html += `<div class="librito-instruction"><p>${x}</p></div>`;
      else if (it.t === 'P') html += `<div class="librito-text"><p>${x}</p></div>`;
      else if (it.t === 'V') html += `<div class="librito-text"><p>${x.replace(/\n/g, '<br>')}</p></div>`;
      else if (it.t === 'PUEBLO' || it.t === 'TODOS') html += `<div class="librito-response"><p><strong>${ETIQUETA[it.t][0]}: ${x}</strong></p></div>`;
      else if (ETIQUETA[it.t]) html += `<div class="librito-response"><p>${ETIQUETA[it.t][0]}: ${x}</p></div>`;
    }
    return html;
  }

  // Citas bíblicas de la Gran Vigilia (las doce lecciones, la Epístola y el Evangelio), en el orden del libro.
  const VIGIL_REFS = [];
  for (const sec of ['easterVigilReadings', 'easterVigilWord']) for (const it of DATA[sec] || []) if ((it.t === 'LECCION' || it.t === 'EVANGELIO') && !VIGIL_REFS.includes(it.ref)) VIGIL_REFS.push(it.ref);

  // El Evangelio de la Entrada Triunfal (Domingo de Ramos) de cada año: { A: ref, B: ref, C: ref }.
  const PALM_GOSPELS = {};
  for (const it of DATA.palmSundayPalms || []) if (it.t === 'PALMAS') PALM_GOSPELS[/^Año ([ABC])/.exec(it.x)[1]] = it.ref;

  return { render, renderLibrito, VIGIL_REFS, PALM_GOSPELS, SECCIONES: Object.keys(DATA) };
})();
