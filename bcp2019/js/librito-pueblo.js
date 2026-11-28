/**
 * librito-pueblo.js — Librito de la Santa Eucaristía para el Pueblo
 * Libro de Oración Común (2019), ACNA — Texto Estándar Anglicano
 *
 * Reutiliza siempre el estado ya calculado por generateLiturgy() (guardado
 * en currentMassState por app.js) — nunca recalcula fecha, lecturas ni
 * colecta por su cuenta, para garantizar que corresponda exactamente a lo
 * que está en pantalla. Mismo principio que js/librito-pueblo.js del Misal.
 *
 * A diferencia del Librito del Misal Anglicano, el Texto Estándar Anglicano
 * no tiene partes "secretas" del Celebrante que deban omitirse — todo el
 * Ordinario, incluida la Oración de Consagración, se dice en voz alta y es
 * audible para el pueblo. Este Librito añade rúbricas de postura dirigidas
 * al fiel en vez de instrucciones técnicas dirigidas al Celebrante.
 *
 * CRITERIO DE COMPLETITUD: nada se resume con "…". Todo lo que se dice en voz
 * alta —lo que el pueblo reza o sigue con el oído— va ÍNTEGRO, tomado de
 * BCPEucharist.PLAIN (los mismos arreglos de texto que imprime la liturgia
 * principal): Ofertorio, Oración de Consagración, Humilde Acceso, fórmulas e
 * invitación de la Comunión y Poscomunión (esta es oración "de Todos"). El
 * Texto Estándar Anglicano no tiene oraciones secretas del sacerdote, así que
 * a diferencia del Misal (SECRET_NOTE_ES) no hay nada que resumir con una
 * rúbrica. Solo se omiten las rúbricas dirigidas al Celebrante, que el
 * Librito reemplaza por indicaciones de postura para el fiel.
 */

const BCPLibrito = (() => {

  // Texto plano de una pieza de BCPEucharist.PLAIN, filtrado por tipo.
  const plainItems = (piece, ...types) => BCPEucharist.PLAIN[piece].filter(i => types.includes(i.type));
  const celLine = text => `<strong>Celebrante: ${text}</strong>`;
  const puebloLine =text => `<strong>Pueblo: ${text}</strong>`;

  // Oración de Consagración completa. Las palabras de la institución (tipo 'C')
  // van precedidas de la indicación de silencio reverente, y el resto sigue en
  // orden de fuente.
  function consecrationHtml(pieza = 'PRAYER_OF_CONSECRATION') {
    let html = '', open = false, instructed = false;
    for (const it of plainItems(pieza, 'O', 'C')) {
      if (it.type === 'C' && !instructed) {
        if (open) html += '</div>';
        html += `<div class="librito-instruction warning">
          <p><strong>Al pronunciar las palabras de la institución sobre el pan y el cáliz</strong>, guardamos un silencio reverente. Muchos fieles se inclinan en este momento en adoración.</p>
        </div>`;
        open = false;
        instructed = true;
      }
      if (!open) { html += '<div class="librito-text">'; open = true; }
      html += `<p>${it.text}</p>`;
    }
    return html + (open ? '</div>' : '');
  }

  // El diálogo del Sursum Corda, desde «El Señor esté con ustedes» (faltaba en el Librito: empezaba en «Levantemos el
  // corazón»). Sale de los mismos arreglos que la liturgia; el último parlamento del Celebrante (la introducción del
  // Prefacio) no va, porque no lo responde el pueblo.
  function sursumHtml() {
    const dialogo = plainItems('SURSUM_CORDA', 'CEL', 'PUEBLO').slice(0, -1);
    return `<div class="librito-response"><p>${dialogo.map(i => (i.type === 'CEL' ? celLine : puebloLine)(i.text)).join('<br>')}</p></div>`;
  }

  // La salutación de la Colecta del Día completa, con su «Oremos» (que faltaba en el Librito).
  const saludoColectaHtml = '<div class="librito-response"><p><strong>Celebrante: El Señor esté con ustedes.</strong><br><strong>Pueblo: Y con tu espíritu.</strong><br><strong>Celebrante: Oremos.</strong></p></div>';

  // El embolismo tras el Padrenuestro, de los mismos arreglos que la liturgia: lo dice el Celebrante y el pueblo responde
  // con la doxología.
  function embolismoHtml() {
    const [dicho] = plainItems('EMBOLISM', 'CEL'), [respuesta] = plainItems('EMBOLISM', 'PUEBLO');
    return `<h3>EL EMBOLISMO</h3>
        <div class="librito-response"><p>Celebrante: ${dicho.text}<br>${puebloLine(respuesta.text)}</p></div>`;
  }

  function generateLibrito(state) {
    const { date, dayInfo, readings, firstReading, secondReading, gospel, psalmVerses, psalmAnt, collect, preface, borrowedFromSunday } = state;
    const dateStr = formatLiturgyDate(date);
    const colorName = getColorName(dayInfo.color);
    // Igual que app.js: la Aclamación la decide acclamationKind (utils.js); la Fracción sin Aleluya rige en
    // Cuaresma y Semana Santa (isLent); la Despedida con «aleluya» llega hasta el Día de Pentecostés (isEaster).
    const acclamation = acclamationKind(dayInfo);
    // Semana Santa (igual que app.js): la Pasión se lee sin las respuestas habituales; Ramos antepone la Liturgia de las
    // Palmas; el Jueves Santo tiene apertura, lavatorio y cierre propios, sin bendición ni despedida (holyweek.js).
    const hwKey = dayInfo.key;
    const isPalm = hwKey === 'palmSunday', isMaundy = hwKey === 'maundyThursday', isPassion = isPalm || hwKey === 'goodFriday';
    const isAsh = hwKey === 'ashWednesday';   // el rito propio del Miércoles de Ceniza (ver app.js)
    const isLent = dayInfo.season === 'lent' || dayInfo.season === 'holyWeek';
    const isEaster = dayInfo.season === 'easter' || dayInfo.key === 'pentecost';
    const omitGloria = shouldOmitGloria(dayInfo);
    // Orden Penitencial (igual que app.js): en vez de los Ritos Iniciales habituales, solo en días de Eucaristía ordinarios.
    const penitential = !!state.penitential && !isPalm && !isMaundy && !isAsh && !noEucharistNotice(dayInfo);
    // Orden de 1662 (igual que app.js): solo el Texto Estándar y días de Eucaristía ordinarios.
    const order1662 = !!state.order1662 && !isPalm && !isMaundy && !isAsh && !noEucharistNotice(dayInfo) && state.form !== 'renewed';
    // Segunda forma del libro (Texto Antiguo Renovado), igual que en app.js: desde el Credo el texto es el propio del libro.
    const renewed = state.form === 'renewed';
    const formName = renewed ? 'Texto Antiguo Renovado' : 'Texto Estándar Anglicano';
    const rat = (nombre, prefacio = null) => BCPHolyWeek.renderLibrito(nombre, '', null, prefacio, { sinTitulo: true });

    const fmtReading = (ref, data, label) => {
      if (!data) return '';
      // La respuesta del pueblo tras la lectura (igual que app.js). Las lecciones de la Vigilia ('LECCIÓN') no la llevan.
      const respuesta = (label === 'LECCIÓN' || label === 'EVANGELIO DE LA ENTRADA') ? '' : '<div class="librito-response"><p>Lector: Palabra del Señor.<br><strong>Pueblo: Demos gracias a Dios.</strong></p></div>';
      return `
        <div class="librito-reading">
          <p class="reading-ref">${label}</p>
          <p class="reading-ref-small">${ref}</p>
          <p class="reading-text">${data.text}</p>
          ${respuesta}
        </div>`;
    };

    const fmtGospel = (ref, data) => {
      if (!data) return '';
      const segun = getGospelAuthor(ref) ? ' según ' + getGospelAuthor(ref) : '';
      if (isPassion) return `
        <div class="librito-gospel">
          <p class="gospel-ref">✠ LA PASIÓN</p>
          <p class="reading-ref-small">${ref}</p>
          <div class="librito-response"><p>Sacerdote: La Pasión de Nuestro Señor Jesucristo${segun}.</p></div>
          <div class="librito-instruction"><p>Se omiten las respuestas habituales antes y después del Evangelio.</p></div>
          <p class="reading-text">${data.text}</p>
        </div>`;
      // Aleluya antes del Evangelio (igual que app.js): la aclamación con la línea del Evangelio dentro; se omite en
      // Cuaresma y Semana Santa.
      const triple = '<strong>Todos: ¡Aleluya! ¡Aleluya! ¡Aleluya!</strong>';
      const linea = data.alleluia ? `<br>Lector: ${data.alleluia.text} <em>(${translateBibleReference(data.alleluia.ref)})</em><br>${triple}` : '';
      const aleluya = isLent
        ? '<div class="librito-instruction"><p>En Cuaresma se omite el Aleluya.</p></div>'
        : `<div class="librito-instruction"><p>Todos de pie. Puede cantarse el Aleluya u otro canto de alabanza apropiado antes del Evangelio.</p></div>
        <div class="librito-response librito-alleluia"><p>${triple}${linea}</p></div>`;
      return `
        ${aleluya}
        <div class="librito-gospel">
          <p class="gospel-ref">✠ SANTO EVANGELIO</p>
          <p class="reading-ref-small">${ref}</p>
          <div class="librito-response"><p>Sacerdote: El Señor esté con ustedes.<br><strong>Pueblo: Y con tu espíritu.</strong><br>Sacerdote: El Santo Evangelio de nuestro Señor Jesucristo${segun}.<br><strong>Pueblo: ¡Gloria a ti, Cristo Señor!</strong></p></div>
          <p class="reading-text">${data.text}</p>
          <div class="librito-response"><p>Sacerdote: El Evangelio del Señor.<br><strong>Pueblo: Te alabamos, Cristo Señor.</strong></p></div>
        </div>`;
    };

    const fmtPsalm = (ref, verses, ant) => {
      if (!verses || !verses.length) return '';
      // Igual que app.js: se alterna por versículos, el Lector primero y el Pueblo después (en negrita, como
      // las demás partes del pueblo del Librito).
      let html = `<div class="librito-psalm"><p class="rubric">${ref}</p><p class="rubric">Se reza alternando los versículos: el Lector lee el primero y el Pueblo el siguiente.</p>`;
      if (ant) html += `<p class="psalm-response">${ant}</p>`;
      verses.forEach((v, i) => {
        const role = i % 2 === 0 ? 'lector' : 'pueblo';
        const verse = `<span class="verse-num">${v.v}</span>${v.content}`;
        html += `<div class="psalm-verse psalm-${role}"><p><span class="psalm-role">${role === 'lector' ? 'Lector' : 'Pueblo'}</span> ${role === 'pueblo' ? `<strong>${verse}</strong>` : verse}</p></div>`;
      });
      if (ant) html += `<p class="psalm-response">${ant}</p>`;
      html += `</div>`;
      return html;
    };

    // Feria sin lecturas propias (igual que app.js): las cuatro lecciones del Leccionario del Oficio Diario, con el salmo de cada
    // Oración, y el celebrante elige cuáles lee. Una lección que es de un Evangelio se anuncia como Evangelio.
    const officeReading = (l, label) => {
      if (!l || !l.data) return '';
      const shown = l.label || translateBibleReference(BCPDailyOffice.shownRef(l.ref));
      const abrev = l.abrev ? `<div class="librito-instruction"><p>Puede abreviarse: vv. ${l.abrev.replace(/,/g, ', ')}.</p></div>` : '';
      return abrev + (!l.label && getGospelAuthor(shown) ? fmtGospel(shown, l.data) : fmtReading(shown, l.data, label));
    };
    const officeBlock = (titulo, o) => `
        <div class="librito-instruction"><p><strong>${titulo}</strong></p></div>
        ${o.psalms.map(p => fmtPsalm(translateBibleReference(p.ref), p.verses)).join('')}
        ${officeReading(o.first, 'PRIMERA LECTURA')}
        ${officeReading(o.second, 'SEGUNDA LECTURA')}`;
    const officeLibrito = !state.office ? '' : `
        <div class="librito-instruction"><p>Hoy no hay lecturas propias asignadas: se ofrecen las del Leccionario del Oficio Diario para el ${date.toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}. El celebrante elige cuáles lee.</p></div>
        ${officeBlock('LECCIONES DE LA ORACIÓN MATUTINA', state.office.mp)}
        ${officeBlock('LECCIONES DE LA ORACIÓN VESPERTINA', state.office.ep)}`;

    const headHtml = `
      <div class="cover-page">
        <div class="cover-cross">✠</div>
        <h2 class="cover-title">LIBRITO DE LA<br>SANTA EUCARISTÍA</h2>
        <p class="cover-subtitle">Partes del Pueblo Cristiano</p>
        <div class="cover-divider"></div>
        <h2 class="cover-feast">${dayInfo.nameEs || dayInfo.name}</h2>
        <p class="cover-date">${dateStr}</p>
      </div>

      <div class="librito-header">
        <div class="librito-cross">✠</div>
        <h2>LIBRITO DE LA SANTA EUCARISTÍA</h2>
        <p class="librito-subtitle">Libro de Oración Común (2019) · ${formName}</p>
        <p class="librito-date">${dateStr}</p>
        <p class="librito-feast">${dayInfo.nameEs || dayInfo.name}</p>
        <p class="librito-meta">Color: <strong>${colorName}</strong> · Ciclo: <strong>${dayInfo.cycle}</strong></p>
      </div>`;

    // Final de la Eucaristía, de la Confesión a la Despedida: lo comparten la de cada día y la de la Gran Vigilia (prefacio de
    // Pascua, Fracción y Despedida con Aleluya).
    // El Miércoles de Ceniza (ash) trae su propia confesión, absolución y paz (holyweek.js): se salta lo habitual y, antes de
    // la bendición, va la oración de cierre del libro.
    const libritoEndHtml = ({ preface: pf = preface, vigil = false, ash = false, sinConfesion = false } = {}) => {
      const sinConfesionNiPaz = ash || sinConfesion;   // Ceniza trae las suyas; el Bautismo, la paz (igual que app.js)
      const fraccionSinAleluya = vigil ? false : isLent, despedidaConAleluya = vigil ? true : isEaster;
      if (renewed) {
        // Texto Antiguo Renovado (igual que app.js): el texto propio del libro, íntegro. El Prefacio lo dice el Celebrante, así
        // que aquí va como indicación y no como texto, igual que en el Texto Estándar; la Fracción es la misma en las dos formas.
        const prefacioLibrito = () => `<div class="librito-instruction"><p>El Celebrante dice el Prefacio propio del día (${pf ? pf.title : 'Prefacio Común'}).</p></div>`;
        return `
      ${(sinConfesionNiPaz || penitential) ? '' : `<section class="librito-section">
        <h2>✠ CONFESIÓN Y ABSOLUCIÓN</h2>
        <div class="librito-instruction"><p><strong>Nos arrodillamos si podemos.</strong></p></div>
        ${rat('renewedConfession')}
      </section>`}

      ${sinConfesionNiPaz ? '' : `<section class="librito-section">
        <h2>✠ LA PAZ</h2>
        <div class="librito-instruction"><p><strong>Nos ponemos de pie.</strong></p></div>
        ${rat('renewedPeace')}
      </section>`}

      <section class="librito-section">
        <h2>✠ EL OFERTORIO</h2>
        ${rat('renewedOffertory')}
      </section>

      <section class="librito-section">
        <h2>✠ PREFACIO: ${pf ? pf.title.toUpperCase() : 'PREFACIO COMÚN'}</h2>
        ${rat('renewedSursum', prefacioLibrito)}
      </section>

      <section class="librito-section warning">
        <h2>✠ LA ORACIÓN DE CONSAGRACIÓN</h2>
        <div class="librito-instruction warning">
          <p><strong>Nos arrodillamos en reverencia.</strong> Al pronunciar las palabras de la institución sobre el pan y el cáliz guardamos un silencio reverente; muchos fieles se inclinan en este momento en adoración.</p>
        </div>
        ${rat('renewedConsecration')}
      </section>

      <section class="librito-section">
        <h2>✠ EL PADRENUESTRO</h2>
        ${BCPHolyWeek.renderLibrito('renewedLordsPrayer', '', null, null, { sinTitulo: true, cortarEn: DOXOLOGIA_RENOVADO })}
        ${embolismoHtml()}

        <h3>LA FRACCIÓN</h3>
        <div class="librito-response">
          <p><strong>Celebrante: ${fraccionSinAleluya ? 'Cristo, nuestra Pascua, es sacrificado por nosotros.' : '[Aleluya.] Cristo, nuestra Pascua, es sacrificado por nosotros.'}</strong><br><strong>Pueblo: Celebremos la fiesta.${fraccionSinAleluya ? '' : ' [Aleluya.]'}</strong></p>
        </div>

        <h3>ORACIÓN DE HUMILDE ACCESO</h3>
        ${rat('renewedHumbleAccess')}

        <h3>EL AGNUS DEI</h3>
        ${rat('renewedAgnusDei')}
      </section>

      <section class="librito-section">
        <h2>✠ LA SAGRADA COMUNIÓN</h2>
        ${rat('renewedAdministration')}
      </section>

      <section class="librito-section">
        <h2>✠ ORACIÓN DE POSCOMUNIÓN</h2>
        <div class="librito-instruction"><p><strong>Nos ponemos de pie.</strong></p></div>
        ${rat('renewedPostCommunion')}
      </section>

      ${isMaundy ? `<section class="librito-section">
        <h2>✠ AL TERMINAR LA LITURGIA</h2>
        ${BCPHolyWeek.renderLibrito('maundyThursdayClosing')}
      </section>` : `<section class="librito-section">
        <h2>✠ LA BENDICIÓN Y LA DESPEDIDA</h2>
        ${ash ? BCPHolyWeek.renderLibrito('ashWednesdayClosing') : ''}
        ${rat('renewedBlessing')}
        ${rat('renewedDismissal')}
        ${despedidaConAleluya ? BCPHolyWeek.renderLibrito('renewedDismissalAlleluia') : ''}
      </section>`}
`;
      }
      return `
      ${(sinConfesionNiPaz || penitential) ? '' : `<section class="librito-section">
        <h2>✠ CONFESIÓN Y ABSOLUCIÓN</h2>
        <div class="librito-instruction"><p><strong>Nos arrodillamos si podemos.</strong> Todos juntos:</p></div>
        <div class="librito-text">
          <p>Dios Todopoderoso, Padre de nuestro Señor Jesucristo, Creador y juez de todos nosotros: Confesamos y lamentamos nuestros muchos pecados y ofensas, que hemos cometido de pensamiento, palabra y obra contra tu divina majestad, provocando muy justamente tu razonable ira contra nosotros. Sentimos profundamente nuestras transgresiones; la carga de ellas es más de lo que podemos soportar. Ten misericordia de nosotros, ten misericordia de nosotros, Padre misericordioso; por amor de tu Hijo, nuestro Señor Jesucristo, perdónanos todo lo pasado; y concédenos que podamos servirte y agradarte cada vez más en una vida nueva, para el honor y la gloria de tu Nombre; por Jesucristo nuestro Señor. Amén.</p>
        </div>
        <div class="librito-instruction"><p>El Celebrante pronuncia la Absolución.</p></div>
      </section>`}

      ${sinConfesionNiPaz ? '' : `<section class="librito-section">
        <h2>✠ LA PAZ</h2>
        <div class="librito-instruction"><p><strong>Nos ponemos de pie</strong> y nos saludamos en el Nombre del Señor.</p></div>
        <div class="librito-response"><p><strong>Celebrante: La paz del Señor esté siempre con ustedes.</strong><br><strong>Pueblo: Y con tu espíritu.</strong></p></div>
      </section>`}

      <section class="librito-section">
        <h2>✠ EL OFERTORIO</h2>
        <div class="librito-instruction"><p>Se presentan el pan, el vino y las ofrendas del pueblo.</p></div>
        <div class="librito-response"><p>${celLine(plainItems('OFFERTORY_SENTENCE', 'CEL')[0].text)}<br>${puebloLine(plainItems('OFFERTORY_SENTENCE', 'PUEBLO')[0].text)}</p></div>
      </section>

      <section class="librito-section">
        <h2>✠ PREFACIO: ${pf ? pf.title.toUpperCase() : 'PREFACIO COMÚN'}</h2>
        ${sursumHtml()}
        <div class="librito-instruction"><p>El Celebrante continúa con el Prefacio propio del día, y todos cantan o recitan:</p></div>
      </section>

      <section class="librito-section">
        <h2>✠ SANCTUS</h2>
        <div class="librito-text">
          <p>Santo, Santo, Santo es el Señor, Dios del universo, llenos están el cielo y la tierra de tu gloria. Hosanna en el cielo. Bendito el que viene en el Nombre del Señor. Hosanna en el cielo.</p>
        </div>
      </section>

      <section class="librito-section warning">
        <h2>✠ LA ORACIÓN DE CONSAGRACIÓN</h2>
        <div class="librito-instruction warning">
          <p><strong>Nos arrodillamos en reverencia.</strong> A diferencia de otras tradiciones, en este rito la Plegaria se dice en voz alta y es compartida por toda la congregación — no hay partes secretas.</p>
        </div>
        ${consecrationHtml()}
      </section>

      <section class="librito-section">
        <h2>✠ EL PADRENUESTRO</h2>
        <div class="librito-response"><p>${celLine(plainItems('LORDS_PRAYER', 'CEL')[0].text)}</p></div>
        <div class="librito-text">
          <p>${plainItems('LORDS_PRAYER_BEFORE_EMBOLISM', 'TODOS')[0].text}</p>
        </div>
        ${embolismoHtml()}

        <h3>LA FRACCIÓN</h3>
        <div class="librito-response">
          <p><strong>Celebrante: ${fraccionSinAleluya ? 'Cristo, nuestra Pascua, es sacrificado por nosotros.' : '[Aleluya.] Cristo, nuestra Pascua, es sacrificado por nosotros.'}</strong><br><strong>Pueblo: Celebremos la fiesta.${fraccionSinAleluya ? '' : ' [Aleluya.]'}</strong></p>
        </div>

        <h3>ORACIÓN DE HUMILDE ACCESO</h3>
        <div class="librito-instruction"><p>${plainItems('HUMBLE_ACCESS', 'R')[0].text}</p></div>
        <div class="librito-text">
          <p>${plainItems('HUMBLE_ACCESS', 'TODOS')[0].text}</p>
        </div>

        <h3>EL AGNUS DEI</h3>
        <div class="librito-text">
          <p>Cordero de Dios, que quitas el pecado del mundo; ten misericordia de nosotros. Cordero de Dios, que quitas el pecado del mundo; ten misericordia de nosotros. Cordero de Dios, que quitas el pecado del mundo; danos tu paz.</p>
        </div>
      </section>

      <section class="librito-section">
        <h2>✠ LA SAGRADA COMUNIÓN</h2>
        ${(() => {
          // Invitación y fórmulas de distribución, íntegras: son las palabras
          // que cada comulgante oye al recibir el Pan y el Cáliz.
          const [invitation, ...formulas] = plainItems('ADMINISTRATION', 'CEL').map(i => i.text);
          return `<div class="librito-response"><p>${celLine(invitation)}</p></div>
        <div class="librito-instruction"><p>Nos acercamos a recibir el Pan y el Cáliz.</p></div>
        <div class="librito-response">
          <p>${formulas.map(celLine).join('<br>')}</p>
        </div>`;
        })()}
        <div class="librito-instruction"><p><strong>Después de comulgar</strong>, volvemos a nuestro lugar y oramos en silencio.</p></div>
      </section>

      <section class="librito-section">
        <h2>✠ ORACIÓN DE POSCOMUNIÓN</h2>
        <div class="librito-instruction"><p><strong>Nos ponemos de pie.</strong></p></div>
        <div class="librito-response"><p>${celLine(plainItems('POST_COMMUNION', 'CEL')[0].text)}</p></div>
        <div class="librito-instruction"><p>Todos juntos:</p></div>
        <div class="librito-text">
          <p>${plainItems('POST_COMMUNION', 'TODOS')[0].text}</p>
        </div>
      </section>

      ${isMaundy ? `<section class="librito-section">
        <h2>✠ AL TERMINAR LA LITURGIA</h2>
        ${BCPHolyWeek.renderLibrito('maundyThursdayClosing')}
      </section>` : `<section class="librito-section">
        <h2>✠ LA BENDICIÓN Y LA DESPEDIDA</h2>
        ${ash ? BCPHolyWeek.renderLibrito('ashWednesdayClosing') : ''}
        <div class="librito-instruction"><p>El Celebrante da la Bendición final.</p></div>
        <div class="librito-response">
          <p><strong>Celebrante: Salgamos en el Nombre de Cristo.${despedidaConAleluya ? ' Aleluya, aleluya.' : ''}</strong><br><strong>Pueblo: Demos gracias a Dios.${despedidaConAleluya ? ' Aleluya, aleluya.' : ''}</strong></p>
        </div>
      </section>`}
`;
    };

    // Oración de los Fieles: en el Texto Antiguo Renovado el libro trae la letanía completa (con las respuestas del pueblo).
    const prayersLibrito = conExhortacion => `<section class="librito-section">
        <h2>✠ ORACIÓN DE LOS FIELES</h2>
        ${renewed ? BCPHolyWeek.renderLibrito('renewedPrayers', '', null, null, { sinTitulo: true, sin: conExhortacion ? [] : [RUBRICA_EXHORTACION] }) : `<div class="librito-instruction"><p>Un Lector dirige las peticiones. Después de cada una:</p></div>
        <div class="librito-response"><p><strong>Lector: Señor, en tu misericordia:</strong><br><strong>Pueblo: Escucha nuestra oración.</strong></p></div>`}
      </section>`;

    // Las lecturas del día en el Librito, para el rito propio del Viernes y el Sábado Santo (reemplazan al marcador LECTURAS).
    const lecturasLibrito = `
        ${firstReading && readings ? fmtReading(translateBibleReference(readings.first), firstReading, 'PRIMERA LECTURA') : ''}
        ${psalmVerses && psalmVerses.length && readings ? fmtPsalm(translateBibleReference(readings.psalm), psalmVerses, psalmAnt) : ''}
        ${secondReading && readings && readings.second ? fmtReading(translateBibleReference(readings.second), secondReading, 'SEGUNDA LECTURA') : ''}
        ${gospel && readings ? fmtGospel(translateBibleReference(readings.gospel), gospel) : ''}`;

    // Ramos: de las tres citas del libro sale solo el Evangelio de la Entrada Triunfal del año que toca (igual que app.js).
    const leerPalmas = ref => (isPalm && ref === palmGospel(dayInfo).ref && state.vigilTexts && state.vigilTexts[ref]) ? fmtReading(translateBibleReference(ref), state.vigilTexts[ref], 'EVANGELIO DE LA ENTRADA') : '';

    // Viernes y Sábado Santo: sin Eucaristía; rito propio (BCPHolyWeek, texto del libro en español).
    const noEucharist = noEucharistNotice(dayInfo);
    if (noEucharist) {
      // Sábado Santo: junto al rito del día va la Gran Vigilia Pascual, con su Eucaristía.
      const leerVigilia = (ref) => state.vigilTexts && state.vigilTexts[ref] ? fmtReading(translateBibleReference(ref), state.vigilTexts[ref], 'LECCIÓN') : '';
      const vigiliaLibrito = hwKey !== 'holySaturday' ? '' : `
      <section class="librito-section">
        <h2>✠ LA GRAN VIGILIA DE RESURRECCIÓN</h2>
        ${BCPHolyWeek.renderLibrito('easterVigilIntro')}
      </section>

      <section class="librito-section">
        <h2>✠ EL SERVICIO DE LA LUZ</h2>
        ${BCPHolyWeek.renderLibrito('easterVigilLight')}
        <h3>EL MARCADO DEL CIRIO PASCUAL (OPCIONAL)</h3>
        ${BCPHolyWeek.renderLibrito('easterVigilCandle')}
        ${BCPHolyWeek.renderLibrito('easterVigilLightLit')}
      </section>

      <section class="librito-section">
        <h2>✠ EL SERVICIO DE LAS LECTURAS</h2>
        ${BCPHolyWeek.renderLibrito('easterVigilReadings', '', leerVigilia, null, { sinTitulo: true })}
      </section>

      <section class="librito-section">
        <h2>✠ LA ACLAMACIÓN PASCUAL Y LA PALABRA</h2>
        ${BCPHolyWeek.renderLibrito('easterVigilWord', '', leerVigilia, null, { sinTitulo: true })}
      </section>

      <section class="librito-section">
        ${state.baptism === 'baptism' ? `<h2>✠ EL SANTO BAUTISMO</h2>
        ${BCPHolyWeek.renderLibrito('easterVigilBaptism')}`
        : state.baptism === 'baptismConf' ? `<h2>✠ EL SANTO BAUTISMO CON CONFIRMACIÓN, RECEPCIÓN Y REAFIRMACIÓN</h2>
        ${BCPHolyWeek.renderLibrito('easterVigilBaptismConf')}
        ${BCPHolyWeek.renderLibrito('easterVigilContinues')}`
        : `${BCPHolyWeek.renderLibrito('easterVigilRenewal')}
        ${BCPHolyWeek.renderLibrito('easterVigilContinues')}`}
      </section>

      ${state.baptism === 'baptism' ? '' : prayersLibrito(false)}

      ${libritoEndHtml({ preface: BCPPropers.PREFACES.easter, vigil: true, sinConfesion: state.baptism === 'baptism' })}`;
      return `
    <div class="librito-document">
      ${headHtml}

      <section class="librito-section">
        <h2>✠ ${dayInfo.nameEs || dayInfo.name}</h2>
        ${BCPHolyWeek.renderLibrito(hwKey, lecturasLibrito)}
      </section>
      ${vigiliaLibrito}

      <div class="librito-footer">
        <p>✠ Soli Deo Gloria ✠</p>
        <p>Librito de la Santa Eucaristía para el Pueblo Cristiano</p>
      </div>

    </div>
    `;
    }

    // El Texto Estándar en el orden de 1662 (LOC l. 3706-3736): los textos salen de los MISMOS arreglos que la liturgia (sin HTML), de modo que no
    // pueden divergir. La Exhortación y la Bendición las dice el Celebrante: aquí solo se indica.
    if (order1662) {
      const plano = html => String(html).replace(/<span class="lit-label">[^<]*<\/span>/g, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
      const delPueblo = pieza => plainItems(pieza, 'TODOS').map(i => i.text).join(' ');
      const pf = preface;
      const [invitacion, ...formulas] = plainItems('ADMINISTRATION', 'CEL').map(i => i.text);
      return `
    <div class="librito-document">

      ${headHtml}

      <section class="librito-section">
        <h2>✠ ANTES DE COMENZAR</h2>
        <div class="librito-instruction"><p><strong>Nos preparamos en silencio.</strong> Hoy la liturgia sigue el orden de 1662.</p></div>
      </section>

      <section class="librito-section">
        <h2>✠ EL PADRENUESTRO</h2>
        <div class="librito-instruction"><p><strong>Todos de pie.</strong> Todos juntos:</p></div>
        <div class="librito-text"><p>${plano(BCPEucharist.LORDS_PRAYER_TEXT)}</p></div>
      </section>

      <section class="librito-section">
        <h2>✠ EL DECÁLOGO</h2>
        <div class="librito-instruction"><p><strong>Nos arrodillamos si podemos.</strong> El pueblo responde a cada mandamiento:</p></div>
        ${BCPHolyWeek.renderLibrito('decalogue', '', null, null, { sinTitulo: true })}
      </section>

      <section class="librito-section">
        <h2>✠ LA COLECTA DEL DÍA</h2>
        ${saludoColectaHtml}
        <div class="librito-text"><p>${collect}</p></div>
        ${state.collectBorrowed ? '<div class="librito-instruction"><p>Hoy se repite la Colecta del Domingo o fiesta correspondiente.</p></div>' : ''}
      </section>

      <section class="librito-section">
        <h2>✠ LITURGIA DE LA PALABRA</h2>
        <div class="librito-instruction"><p><strong>Nos sentamos.</strong></p></div>
        ${state.office ? officeLibrito : `${borrowedFromSunday ? '<div class="librito-instruction"><p>Hoy se repiten las lecturas del Domingo o fiesta correspondiente.</p></div>' : ''}
        ${firstReading && readings ? fmtReading(translateBibleReference(readings.first), firstReading, 'PRIMERA LECTURA') : ''}
        ${psalmVerses && psalmVerses.length && readings ? fmtPsalm(translateBibleReference(readings.psalm), psalmVerses, psalmAnt) : ''}
        ${secondReading && readings && readings.second ? fmtReading(translateBibleReference(readings.second), secondReading, 'SEGUNDA LECTURA') : ''}
        <div class="librito-instruction"><p><strong>Nos ponemos de pie</strong> para el Evangelio.</p></div>
        ${gospel && readings ? fmtGospel(translateBibleReference(readings.gospel), gospel) : ''}`}
      </section>

      <section class="librito-section">
        <h2>✠ EL CREDO NICENO</h2>
        <div class="librito-instruction"><p><strong>Nos ponemos de pie.</strong> Todos juntos:</p></div>
        <div class="librito-text"><p>${delPueblo('CREED')}</p></div>
        <div class="librito-instruction"><p><strong>Nos sentamos</strong> para el Sermón.</p></div>
      </section>

      <section class="librito-section">
        <h2>✠ EL OFERTORIO</h2>
        <div class="librito-instruction"><p>Se presentan el pan, el vino y las ofrendas del pueblo.</p></div>
        <div class="librito-response"><p>${celLine(plainItems('OFFERTORY_SENTENCE', 'CEL')[0].text)}<br>${puebloLine(plainItems('OFFERTORY_SENTENCE', 'PUEBLO')[0].text)}</p></div>
      </section>

      ${prayersLibrito(true)}

      <section class="librito-section">
        <h2>✠ LA EXHORTACIÓN</h2>
        <div class="librito-instruction"><p>El Celebrante dice la Exhortación.</p></div>
      </section>

      <section class="librito-section">
        <h2>✠ CONFESIÓN Y ABSOLUCIÓN</h2>
        <div class="librito-instruction"><p><strong>Nos arrodillamos si podemos.</strong> Todos juntos:</p></div>
        <div class="librito-text"><p>${delPueblo('CONFESSION')}</p></div>
        <div class="librito-instruction"><p>El Celebrante pronuncia la Absolución y las Palabras Reconfortantes.</p></div>
      </section>

      <section class="librito-section">
        <h2>✠ PREFACIO: ${pf ? pf.title.toUpperCase() : 'PREFACIO COMÚN'}</h2>
        ${sursumHtml()}
        <div class="librito-instruction"><p>El Celebrante continúa con el Prefacio propio del día, y todos cantan o recitan:</p></div>
        <h3>SANCTUS</h3>
        <div class="librito-text"><p>${plano(BCPEucharist.SANCTUS)}</p></div>
      </section>

      <section class="librito-section">
        <h2>✠ ORACIÓN DE HUMILDE ACCESO</h2>
        <div class="librito-instruction"><p>${plainItems('HUMBLE_ACCESS', 'R')[0].text}</p></div>
        <div class="librito-text"><p>${plainItems('HUMBLE_ACCESS', 'TODOS')[0].text}</p></div>
      </section>

      <section class="librito-section warning">
        <h2>✠ LA ORACIÓN DE CONSAGRACIÓN</h2>
        <div class="librito-instruction warning"><p><strong>Nos arrodillamos en reverencia.</strong></p></div>
        ${consecrationHtml('PRAYER_OF_CONSECRATION_1662_A')}
        ${plainItems('PRAYER_OF_CONSECRATION_1662_A', 'R').slice(-1).map(i => `<div class="librito-instruction"><p>${i.text}</p></div>`).join('')}
      </section>

      <section class="librito-section">
        <h2>✠ LA SAGRADA COMUNIÓN</h2>
        <div class="librito-response"><p>${celLine(invitacion)}</p></div>
        <div class="librito-instruction"><p>Nos acercamos a recibir el Pan y el Cáliz.</p></div>
        <div class="librito-response"><p>${formulas.map(celLine).join('<br>')}</p></div>
        <div class="librito-instruction"><p><strong>Después de comulgar</strong>, volvemos a nuestro lugar y oramos en silencio.</p></div>
      </section>

      <section class="librito-section">
        <h2>✠ EL PADRENUESTRO</h2>
        <div class="librito-instruction"><p><strong>Nos ponemos de pie.</strong></p></div>
        <div class="librito-response"><p>${celLine(plainItems('LORDS_PRAYER', 'CEL')[0].text)}</p></div>
        <div class="librito-text"><p>${delPueblo('LORDS_PRAYER')}</p></div>
      </section>

      <section class="librito-section">
        <h2>✠ ORACIÓN DE POSCOMUNIÓN</h2>
        <div class="librito-response"><p>${celLine(plainItems('POST_COMMUNION', 'CEL')[0].text)}</p></div>
        <div class="librito-instruction"><p>Todos juntos:</p></div>
        <div class="librito-text"><p>${plainItems('POST_COMMUNION', 'TODOS')[0].text}</p></div>
        <h3>O BIEN, EL RESTO DE LA ORACIÓN DE CONSAGRACIÓN</h3>
        ${consecrationHtml('PRAYER_OF_CONSECRATION_1662_B')}
      </section>

      <section class="librito-section">
        <h2>✠ EL GLORIA EN LAS ALTURAS</h2>
        ${omitGloria
          ? `<div class="librito-instruction"><p>${gloriaOmittedRubric(dayInfo)}</p></div>`
          : `<div class="librito-instruction"><p>Todos juntos:</p></div>
        <div class="librito-text"><p>${delPueblo('GLORIA')}</p></div>`}
      </section>

      <section class="librito-section">
        <h2>✠ LA BENDICIÓN</h2>
        <div class="librito-instruction"><p>El Celebrante da la Bendición final.</p></div>
      </section>

      <div class="librito-footer">
        <p>✠ Soli Deo Gloria ✠</p>
        <p>Librito de la Santa Eucaristía para el Pueblo Cristiano</p>
        <p><em>"Haced esto en memoria de mí."</em> — Lucas 22:19</p>
      </div>

    </div>
    `;
    }

    return `
    <div class="librito-document">

      ${headHtml}

      <section class="librito-section">
        <h2>✠ ANTES DE COMENZAR</h2>
        <div class="librito-instruction">
          <p><strong>Nos preparamos en silencio.</strong> Cada uno reza para disponer el alma a recibir a Nuestro Señor Jesucristo.</p>
        </div>
      </section>

      ${isPalm ? `<section class="librito-section">
        <h2>✠ DOMINGO DE RAMOS</h2>
        ${BCPHolyWeek.renderLibrito('palmSundayPalms', '', leerPalmas, null, { evangelista: palmGospel(dayInfo).evangelista })}
      </section>

      <section class="librito-section">
        <h2>✠ EN LA EUCARISTÍA</h2>
        <div class="librito-instruction"><p>Cuando la Liturgia de las Palmas precede inmediatamente a la Eucaristía, la celebración comienza con el Saludo y la Colecta del Día.</p></div>
      </section>` : isAsh ? `<section class="librito-section">
        <h2>✠ MIÉRCOLES DE CENIZA</h2>
        ${BCPHolyWeek.renderLibrito('ashWednesdayOpening')}
      </section>

      <section class="librito-section">
        <h2>✠ INVITACIÓN A LA SANTA CUARESMA</h2>
        ${BCPHolyWeek.renderLibrito('ashWednesdayInvitation')}
      </section>` : `<section class="librito-section">
        <h2>✠ RITOS INICIALES</h2>
        <div class="librito-instruction"><p><strong>Todos de pie.</strong></p></div>

        <h3>LA ACLAMACIÓN</h3>
        ${isMaundy ? BCPHolyWeek.renderLibrito('maundyThursdayOpening') : `<div class="librito-response">
          ${acclamation === 'easter' ? `<p><strong>Celebrante: ¡Aleluya! ¡Cristo ha resucitado!</strong><br><strong>Pueblo: ¡Ciertamente el Señor ha resucitado! ¡Aleluya!</strong></p>`
          : acclamation === 'lent' ? `<p><strong>Celebrante: Bendigamos al Señor que perdona todos nuestros pecados.</strong><br><strong>Pueblo: Su misericordia perdura para siempre.</strong></p>`
          : acclamation === 'holyWeek' ? `<p><strong>Celebrante: Bendito sea nuestro Dios.</strong><br><strong>Pueblo: Ahora y por siempre. Amén.</strong></p>`
          : acclamation === 'advent' ? `<p><strong>Celebrante: El Señor dice: “Sí, vengo pronto”.</strong><br><strong>Pueblo: Amén. ¡Ven Señor Jesús!</strong></p>`
          : acclamation === 'christmas' ? `<p><strong>Celebrante: Porque nos ha nacido un niño,</strong><br><strong>Pueblo: Se nos ha concedido un hijo.</strong></p>`
          : acclamation === 'epiphany' ? `<p><strong>Celebrante: Te pongo ahora como luz para las naciones,</strong><br><strong>Pueblo: A fin de que lleves mi salvación hasta los confines de la tierra.</strong></p>`
          : acclamation === 'allSaints' ? `<p><strong>Celebrante: Digno eres, Señor y Dios nuestro</strong><br><strong>Pueblo: Para recibir gloria, honra y poder.</strong></p>`
          : acclamation === 'pentecost' ? `<p><strong>Celebrante: Derramaré mi Espíritu sobre todo el género humano.</strong><br><strong>Pueblo: Y los hijos y las hijas de ustedes profetizarán.</strong></p>
            <p><strong>Celebrante: Tendrán sueños los ancianos</strong><br><strong>Pueblo: Y visiones los jóvenes.</strong></p>
            <p><strong>Celebrante: Entonces sabrán que yo estoy en medio de Israel,</strong><br><strong>Pueblo: Que yo soy el Señor su Dios y no hay otro fuera de Mí</strong></p>
            <p><strong>Celebrante: Y esto sucederá</strong><br><strong>Pueblo: Que todo el que invoque el Nombre del Señor será salvado.</strong></p>`
          : `<p><strong>Celebrante: Bendito sea Dios: Padre, Hijo y Espíritu Santo.</strong><br><strong>Pueblo: Y bendito sea su reino, ahora y por siempre. Amén.</strong></p>`}
        </div>`}

        ${penitential ? `<h3>ORDEN PENITENCIAL</h3>
        <div class="librito-instruction"><p><strong>Nos arrodillamos si podemos.</strong> El Decálogo; el pueblo responde a cada mandamiento:</p></div>
        ${BCPHolyWeek.renderLibrito('decalogue', '', null, null, { sinTitulo: true })}
        <h3>CONFESIÓN Y ABSOLUCIÓN</h3>
        ${renewed ? rat('renewedConfession') : `<div class="librito-instruction"><p>Todos juntos:</p></div>
        <div class="librito-text">
          <p>Dios Todopoderoso, Padre de nuestro Señor Jesucristo, Creador y juez de todos nosotros: Confesamos y lamentamos nuestros muchos pecados y ofensas, que hemos cometido de pensamiento, palabra y obra contra tu divina majestad, provocando muy justamente tu razonable ira contra nosotros. Sentimos profundamente nuestras transgresiones; la carga de ellas es más de lo que podemos soportar. Ten misericordia de nosotros, ten misericordia de nosotros, Padre misericordioso; por amor de tu Hijo, nuestro Señor Jesucristo, perdónanos todo lo pasado; y concédenos que podamos servirte y agradarte cada vez más en una vida nueva, para el honor y la gloria de tu Nombre; por Jesucristo nuestro Señor. Amén.</p>
        </div>
        <div class="librito-instruction"><p>El Celebrante pronuncia la Absolución.</p></div>`}` : ''}

        <h3>${state.trisagion ? 'EL TRISAGIO' : 'KYRIE'}</h3>
        ${state.trisagion ? `<div class="librito-instruction"><p>Todos juntos:</p></div>
        <div class="librito-text"><p>${BCPEucharist.TRISAGION.replace(/<span class="lit-label">[^<]*<\/span>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()}</p></div>` : `<div class="librito-response">
          <p><strong>Celebrante: Señor, ten piedad de nosotros.</strong><br><strong>Pueblo: Cristo, ten piedad de nosotros.</strong><br><strong>Celebrante: Señor, ten piedad de nosotros.</strong></p>
        </div>`}

        ${penitential ? '' : `<h3>EL GLORIA EN LAS ALTURAS</h3>
        ${omitGloria
          ? `<div class="librito-instruction"><p>${gloriaOmittedRubric(dayInfo)}</p></div>`
          : `<div class="librito-instruction"><p>Todos juntos:</p></div>
        <div class="librito-text">
          <p>Gloria a Dios en el cielo, y paz en la tierra a quienes ama el Señor. Por tu inmensa gloria te alabamos, te bendecimos, te adoramos, te glorificamos, te damos gracias; Señor Dios, Rey celestial, Dios Padre Todopoderoso. Señor, Hijo único Jesucristo, Señor Dios, Cordero de Dios, Hijo del Padre: Tú que quitas el pecado del mundo, ten piedad de nosotros; Tú que quitas el pecado del mundo, atiende a nuestra súplica; Tú que estás sentado a la derecha del Padre, ten piedad de nosotros. Porque solo tú eres Santo, sólo tú Señor, sólo tú Altísimo, Jesucristo, con el Espíritu Santo, en la gloria de Dios Padre. Amén.</p>
        </div>`}`}
      </section>`}

      ${isAsh ? '' : `<section class="librito-section">
        <h2>✠ LA COLECTA DEL DÍA</h2>
        ${saludoColectaHtml}
        <div class="librito-text"><p>${collect}</p></div>
        ${state.collectBorrowed ? '<div class="librito-instruction"><p>Hoy se repite la Colecta del Domingo o fiesta correspondiente.</p></div>' : ''}
      </section>`}

      <section class="librito-section">
        <h2>✠ LITURGIA DE LA PALABRA</h2>
        <div class="librito-instruction"><p><strong>Nos sentamos.</strong></p></div>
        ${state.office ? officeLibrito : `${borrowedFromSunday ? '<div class="librito-instruction"><p>Hoy se repiten las lecturas del Domingo o fiesta correspondiente.</p></div>' : ''}

        ${firstReading && readings ? fmtReading(translateBibleReference(readings.first), firstReading, 'PRIMERA LECTURA') : ''}
        ${psalmVerses && psalmVerses.length && readings ? fmtPsalm(translateBibleReference(readings.psalm), psalmVerses, psalmAnt) : ''}
        ${secondReading && readings && readings.second ? fmtReading(translateBibleReference(readings.second), secondReading, 'SEGUNDA LECTURA') : ''}

        <div class="librito-instruction"><p><strong>Nos ponemos de pie</strong> para el Evangelio.</p></div>
        ${gospel && readings ? fmtGospel(translateBibleReference(readings.gospel), gospel) : ''}`}

        <div class="librito-instruction"><p><strong>Nos sentamos</strong> para el Sermón.</p></div>

        ${isMaundy ? BCPHolyWeek.renderLibrito('maundyThursdayFootWashing') : ''}

        ${isPalm ? `<div class="librito-instruction"><p>Siguiendo el Sermón, cuando ha precedido la Liturgia de las Palmas, el Credo de Nicea y las Oraciones del Pueblo pueden omitirse en la Eucaristía.</p></div>` : isAsh ? '' : renewed ? `
        <h3>EL CREDO NICENO</h3>
        <div class="librito-instruction"><p><strong>Nos ponemos de pie.</strong></p></div>
        ${rat('renewedCreed')}` : `
        <h3>EL CREDO NICENO</h3>
        <div class="librito-instruction"><p><strong>Nos ponemos de pie.</strong></p></div>
        <div class="librito-credo">
          <p>Creemos en un solo Dios, Padre todopoderoso, creador del cielo y de la tierra, de todo lo visible y lo invisible. Creemos en un solo Señor Jesucristo, Hijo único de Dios, nacido del Padre antes de todos los siglos: Dios de Dios, luz de luz, Dios verdadero de Dios verdadero, engendrado, no creado, de la misma naturaleza del Padre por quien todo fue hecho; que por nosotros y por nuestra salvación bajó del cielo:</p>
          <div class="credo-incline">
            <p>✠ INCLINACIÓN ✠</p>
            <p><em>y por obra del Espíritu Santo se encarnó de María la Virgen, y se hizo hombre.</em></p>
            <p>✠ ✠ ✠</p>
          </div>
          <p>Por nuestra causa fue crucificado en tiempos de Poncio Pilato: padeció y fue sepultado. Resucitó al tercer día, según las escrituras; subió al cielo, y está sentado a la derecha del Padre. De nuevo vendrá con gloria para juzgar a vivos y muertos, y su reino no tendrá fin. Creemos en el Espíritu Santo, Señor y dador de vida, que procede del Padre y del Hijo; que con el Padre y el Hijo recibe una misma adoración y gloria, y que habló por los profetas. Creemos en la Iglesia, que es una, santa, católica y apostólica. Confesamos que hay un solo Bautismo para el perdón de los pecados. Esperamos la resurrección de los muertos y la vida del mundo futuro. Amén.</p>
        </div>`}
      </section>

      ${isPalm ? '' : isAsh ? `<section class="librito-section">
        <h2>✠ SALMO PENITENCIAL E IMPOSICIÓN DE LA CENIZA</h2>
        ${BCPHolyWeek.renderLibrito('ashWednesdayAshes', '', null, null, { sinTitulo: true })}
      </section>

      <section class="librito-section">
        <h2>✠ CONFESIÓN Y LETANÍA DE PENITENCIA</h2>
        ${BCPHolyWeek.renderLibrito('ashWednesdayConfession', '', null, null, { sinTitulo: true })}
      </section>

      <section class="librito-section">
        ${BCPHolyWeek.renderLibrito('ashWednesdayAbsolution')}
      </section>` : prayersLibrito(!penitential)}

      ${libritoEndHtml({ ash: isAsh })}

      <div class="librito-footer">
        <p>✠ Soli Deo Gloria ✠</p>
        <p>Librito de la Santa Eucaristía para el Pueblo Cristiano</p>
        <p><em>"Haced esto en memoria de mí."</em> — Lucas 22:19</p>
      </div>

    </div>
    `;
  }

  function show(state) {
    if (document.getElementById('librito-overlay')) return;

    const overlay = document.createElement('div');
    overlay.id = 'librito-overlay';
    overlay.className = 'librito-overlay';

    const html = generateLibrito(state);

    overlay.innerHTML = `
      <div class="librito-modal">
        <div class="librito-controls">
          <button class="librito-print-btn" onclick="window.print()">⬡ Imprimir Librito</button>
          <button id="librito-docx-btn" class="librito-docx-btn" onclick="BCPDocxExport.downloadLibritoDocx()">⬇ Descargar DOCX</button>
          <button class="librito-close-btn" onclick="BCPLibrito.hide()">✕ Cerrar</button>
        </div>
        ${html}
      </div>
    `;

    document.body.appendChild(overlay);
    document.body.style.overflow = 'hidden';
    // @media print oculta la liturgia principal mientras hay un overlay abierto,
    // para que "Imprimir Librito" no imprima antes toda la liturgia.
    document.body.classList.add('overlay-open');

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) hide();
    });
  }

  function hide() {
    const overlay = document.getElementById('librito-overlay');
    if (overlay) overlay.remove();
    document.body.style.overflow = '';
    document.body.classList.remove('overlay-open');
  }

  return { show, hide, generateLibrito };
})();
