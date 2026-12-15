function numVal(v) {
            if (v === null || v === undefined || v === '' || v === '\u2014' || v === '?') return null;
            if (typeof v === 'object' && v.result !== undefined) v = v.result;
            const n = Number(v);
            return Number.isFinite(n) ? n : null;
        }

        function _extraerPistasFechaCabeceraExcel(ws, headerRowIdx) {
            const fechas = [];
            const anios = [];
            for (let r = 1; r <= headerRowIdx; r++) {
                ws.getRow(r).eachCell(cell => {
                    const v = cell.value;
                    if (v instanceof Date && !Number.isNaN(v.getTime())) {
                        fechas.push(v.toISOString().slice(0, 10));
                    } else if (typeof v === 'string') {
                        for (const mIso of v.matchAll(/\b(20\d{2})-(\d{2})-(\d{2})\b/g)) {
                            fechas.push(`${mIso[1]}-${mIso[2]}-${mIso[3]}`);
                        }
                        for (const mDmy of v.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(20\d{2})\b/g)) {
                            const dd = String(mDmy[1]).padStart(2, '0');
                            const mm = String(mDmy[2]).padStart(2, '0');
                            fechas.push(`${mDmy[3]}-${mm}-${dd}`);
                        }
                        for (const mAnio of v.matchAll(/\b(20(?:2[0-9]|3[0-9]))\b/g)) {
                            anios.push(parseInt(mAnio[1], 10));
                        }
                    }
                });
            }
            return { fechas, anios };
        }

        function _resolverAnioHojaExcel(numSem, anioNombre, fechas) {
            const aniosFecha = new Set();
            for (const fecha of fechas || []) {
                const anio = resolverAnioDesdeFechaOperativa(numSem, fecha);
                if (anio !== null) aniosFecha.add(anio);
            }

            if (aniosFecha.size > 1) {
                throw new Error("Las fechas del encabezado corresponden a a\u00f1os operativos distintos.");
            }
            if ((fechas || []).length && aniosFecha.size === 0) {
                throw new Error(`Las fechas del encabezado no coinciden con SEM ${String(numSem).padStart(2, '0')}.`);
            }

            const anioFecha = aniosFecha.size ? [...aniosFecha][0] : null;
            if (anioNombre !== null && anioFecha !== null && anioNombre !== anioFecha) {
                throw new Error(`El a\u00f1o del nombre de la pesta\u00f1a contradice las fechas del encabezado (${anioFecha}).`);
            }
            return anioNombre !== null ? anioNombre : anioFecha;
        }

        function _normalizarEncabezadoExcel(valor) {
            return String(valor || '').replace(/\n/g, ' ').normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9%]+/g, ' ').trim();
        }

        function _mapearColumnasProduccionExcel(ws, headerRowIdx) {
            const groupRow = ws.getRow(Math.max(1, headerRowIdx - 1));
            let grupoActual = '';
            const entradas = [];
            const maxCol = Math.max(ws.columnCount || 0, ws.getRow(headerRowIdx).cellCount || 0);
            for (let col = 1; col <= maxCol; col++) {
                const valorGrupo = _normalizarEncabezadoExcel(groupRow.getCell(col).value);
                if (valorGrupo) grupoActual = valorGrupo;
                const encabezado = _normalizarEncabezadoExcel(ws.getRow(headerRowIdx).getCell(col).value);
                entradas.push({ col, encabezado, grupo: grupoActual, texto: `${grupoActual} ${encabezado}`.trim() });
            }
            const find = fn => entradas.find(e => fn(e.encabezado, e.grupo, e.texto))?.col ?? null;
            const mortAcumCol = find(h => h.includes('ACUM')) || 13;
            const mortStdCol = entradas.find(e =>
                e.col === mortAcumCol + 1 && e.encabezado.includes('STD')
            )?.col ?? (mortAcumCol + 1);
            const pesoAveStdCol = find((h,g,t) => t.includes('PESO AVE') && h.includes('STD'));
            const pesoAveRealCol = find((h,g,t) => t.includes('PESO AVE') && (h.includes('GR') || h.includes('REAL')))
                || find((h,g,t) => t.includes('PESO AVE')) || 19;
            const c = {
                fase: find(h => h.includes('FASE')) || 2,
                linea: find(h => h.includes('LINEA')) || 3,
                glp: find(h => h.includes('GLP')) || 4,
                avesActual: find(h => h.includes('AVES') && h.includes('ACTUAL')) || 5,
                edadSem: find(h => h.includes('EDAD')) || 6,
                postStd: find((h,g) => g.includes('POSTURA') && h.includes('STD')) || 7,
                postSem: find((h,g) => g.includes('POSTURA') && (h.includes('SEM') || h.includes('REAL'))) || 8,
                difPost: find(h => h === 'DIF' || h.includes('DIFERENCIA')),
                ventaEstado: find(h => h === 'VENTA' || h.includes('ESTADO VENTA')),
                muertos: find(h => h.includes('MUERTOS')) || 11,
                mortSemPct: find((h,g) => (h.includes('MUERTO') || g.includes('MORTALIDAD')) && (h.includes('%') || h.includes('SEM')) && !h.includes('ACUM') && !h.includes('STD')) || 12,
                mortAcumPct: mortAcumCol,
                mortStdPct: mortStdCol,
                graStd: find((h,g) => (g.includes('ALIMENT') || h.includes('GRA')) && h.includes('GRA') && h.includes('STD')) || 13,
                graSem: find((h,g) => (g.includes('ALIMENT') || h.includes('GRA')) && h.includes('GRA') && h.includes('SEM')) || 14,
                convStd: find((h,g,t) => t.includes('CONVERSION') && h.includes('STD')) || 15,
                convReal: find((h,g,t) => t.includes('CONVERSION') && h.includes('REAL')) || 16,
                pesoAveStd: pesoAveStdCol,
                pesoAveReal: pesoAveRealCol,
                pesoAve: pesoAveRealCol,
                aguaMl: find((h,g,t) => t.includes('AGUA')) || 21,
                pesoHuevoStd: find((h,g) => g.includes('PESO HUEVO') && h.includes('STD')) || 20,
                pesoHuevoReal: find((h,g) => g.includes('PESO HUEVO') && h.includes('REAL')) || 21,
                masaHuevoStd: find((h,g) => g.includes('MASA HUEVO') && h.includes('STD')),
                masaHuevoReal: find((h,g) => g.includes('MASA HUEVO') && h.includes('REAL')),
                huevosAveStd: find((h,g) => (g.includes('HUEVOS AVE') || g.includes('HUEVOS ALOJADA')) && h.includes('STD')),
                huevosAveReal: find((h,g) => (g.includes('HUEVOS AVE') || g.includes('HUEVOS ALOJADA')) && h.includes('REAL'))
            };
            return c;
        }

        async function procesarExcelProduccion(event) {
            const file = event.target.files && event.target.files[0];
            if (!file) return;
            if (typeof ExcelJS === 'undefined') {
                alert('El motor de Excel a\u00fan est\u00e1 cargando. Intenta en 2 segundos.');
                return;
            }

            try {
                const buffer = await file.arrayBuffer();
                const wb = new ExcelJS.Workbook();
                await wb.xlsx.load(buffer);

                const hojasCandidatas = [];
                let errorValidacion = null;

                wb.eachSheet(ws => {
                    if (errorValidacion) return;
                    const matchSem = ws.name.trim().match(/^SEM\s*(\d+)(?:\s*[-_/]\s*(20\d{2}))?$/i);
                    if (!matchSem) return;
                    const numSem = parseInt(matchSem[1], 10);
                    if (!Number.isInteger(numSem) || numSem < 1 || numSem > 53) return;
                    const anioNombre = matchSem[2] ? parseInt(matchSem[2], 10) : null;

                    let headerRowIdx = 9;
                    for (let r = 1; r <= Math.min(ws.rowCount, 20); r++) {
                        const textos = [];
                        ws.getRow(r).eachCell(cell => textos.push(_normalizarEncabezadoExcel(cell.value)));
                        if (textos.some(t => t.includes('FASE')) && textos.some(t => t.includes('LINEA')) && textos.some(t => t.includes('GLP'))) {
                            headerRowIdx = r;
                            break;
                        }
                    }

                    const { fechas, anios } = _extraerPistasFechaCabeceraExcel(ws, headerRowIdx);
                    let anioResuelto;
                    try {
                        anioResuelto = _resolverAnioHojaExcel(numSem, anioNombre, fechas);
                    } catch (err) {
                        errorValidacion = err.message;
                        return;
                    }

                    if (anioResuelto === null && anios.length) {
                        const unicos = Array.from(new Set(anios));
                        if (unicos.length === 1) {
                            anioResuelto = unicos[0];
                        }
                    }

                    hojasCandidatas.push({
                        ws,
                        sheetName: ws.name,
                        numSem,
                        anio: anioResuelto,
                        headerRowIdx
                    });
                });

                if (errorValidacion) {
                    alert(errorValidacion);
                    return;
                }

                // Propagar anio solo entre hojas correlativas dentro del mismo libro
                for (let i = 0; i < hojasCandidatas.length; i++) {
                    const h = hojasCandidatas[i];
                    if (h.anio !== null) continue;
                    if (i > 0 && hojasCandidatas[i - 1].anio !== null) {
                        const prev = hojasCandidatas[i - 1];
                        if (prev.numSem >= 51 && h.numSem <= 3) h.anio = prev.anio + 1;
                        else if (prev.numSem < h.numSem && (h.numSem - prev.numSem) <= 6) h.anio = prev.anio;
                    }
                    if (h.anio === null && i + 1 < hojasCandidatas.length && hojasCandidatas[i + 1].anio !== null) {
                        const next = hojasCandidatas[i + 1];
                        if (h.numSem >= 51 && next.numSem <= 3) h.anio = next.anio - 1;
                        else if (h.numSem < next.numSem && (next.numSem - h.numSem) <= 6) h.anio = next.anio;
                    }
                }

                const sinAnio = hojasCandidatas.filter(h => h.anio === null).map(h => h.sheetName);
                if (sinAnio.length) {
                    alert(
                        `Ambig\u00fcedad de a\u00f1o en pesta\u00f1as sin fecha expl\u00edcita: ${sinAnio.join(', ')}. ` +
                        'Incluye el a\u00f1o o una fecha de semana en el encabezado de la hoja (ej. 2026 o 03/01/2026).'
                    );
                    return;
                }

                const semanasMap = new Map();
                const detalleLotes = [];

                for (const h of hojasCandidatas) {
                    const infoSem = obtenerRangoSemanaOperativa(h.numSem, h.anio);
                    const columnas = _mapearColumnasProduccionExcel(h.ws, h.headerRowIdx);
                    const pesoAveStdResumenRaw = columnas.pesoAveStd
                        ? h.ws.getRow(24).getCell(columnas.pesoAveStd).value
                        : null;
                    const pesoAveStdResumen = numVal(pesoAveStdResumenRaw?.result ?? pesoAveStdResumenRaw);
                    const pesoHuevoStdResumenRaw = h.ws.getRow(24).getCell(columnas.pesoHuevoStd).value;
                    const pesoHuevoRealResumenRaw = h.ws.getRow(24).getCell(columnas.pesoHuevoReal).value;
                    const pesoHuevoStdResumen = numVal(pesoHuevoStdResumenRaw?.result ?? pesoHuevoStdResumenRaw);
                    const pesoHuevoRealResumen = numVal(pesoHuevoRealResumenRaw?.result ?? pesoHuevoRealResumenRaw);
                    const consumoAlimentoStdRaw = h.ws.getRow(24).getCell(columnas.graStd).value;
                    const consumoAlimentoRealRaw = h.ws.getRow(24).getCell(columnas.graSem).value;
                    const consumoAlimentoStdResumen = numVal(consumoAlimentoStdRaw?.result ?? consumoAlimentoStdRaw);
                    const consumoAlimentoRealResumen = numVal(consumoAlimentoRealRaw?.result ?? consumoAlimentoRealRaw);
                    if (semanasMap.has(infoSem.claveSem)) {
                        alert(`Semana duplicada para el mismo a\u00f1o en el libro: ${infoSem.etiqueta} (${h.anio}) en pesta\u00f1a '${h.sheetName}'.`);
                        return;
                    }
                    semanasMap.set(infoSem.claveSem, { ...infoSem, pesoHuevoStdResumen, pesoHuevoRealResumen, consumoAlimentoStdResumen, consumoAlimentoRealResumen });

                    h.ws.eachRow((row, rowNumber) => {
                        if (rowNumber <= h.headerRowIdx) return;
                        const valor = campo => columnas[campo] ? row.getCell(columnas[campo]).value : null;
                        const fase = String(valor('fase') || '').trim();
                        if (fase.toUpperCase().includes('TOTAL')) return;

                        const glpRaw = String(valor('glp') || '').trim();
                        if (!glpRaw || !/GLP/i.test(glpRaw)) return;

                        const numGalpon = obtenerNumGalpon(glpRaw);
                        if (!numGalpon || numGalpon > TOTAL_GALPONES_GRANJA) return;

                        const galponNombre = `Galp\u00f3n ${String(numGalpon).padStart(2, '0')}`;
                        const zona = numGalpon <= 9 ? 'Arias' : 'Castillo';
                        const linea = String(valor('linea') || '').trim();
                        const avesActual = numVal(valor('avesActual')) ?? 0;
                        const edadSem = numVal(valor('edadSem'));
                        const postStd = numVal(valor('postStd'));
                        const postSem = numVal(valor('postSem'));
                        const difPost = numVal(valor('difPost')) ?? (postSem !== null && postStd !== null ? postSem - postStd : null);
                        const ventaEstado = String(valor('ventaEstado') || '').trim();
                        const muertos = numVal(valor('muertos')) ?? 0;
                        const mortSemPct = numVal(valor('mortSemPct'));
                        const mortAcumPct = numVal(valor('mortAcumPct'));
                        const mortStdPct = numVal(valor('mortStdPct'));
                        const graStd = numVal(valor('graStd'));
                        const graSem = numVal(valor('graSem'));
                        const convStd = numVal(valor('convStd'));
                        const convReal = numVal(valor('convReal'));
                        const pesoAveReal = numVal(valor('pesoAveReal')) ?? numVal(valor('pesoAve'));
                        const pesoAveStd = numVal(valor('pesoAveStd')) ?? pesoAveStdResumen;
                        const pesoAve = pesoAveReal;
                        const aguaMl = numVal(valor('aguaMl'));
                        const pesoHuevoStd = numVal(valor('pesoHuevoStd'));
                        const pesoHuevoReal = numVal(valor('pesoHuevoReal'));
                        const masaHuevoStd = numVal(valor('masaHuevoStd'));
                        const masaHuevoReal = numVal(valor('masaHuevoReal'));
                        const huevosAveStd = numVal(valor('huevosAveStd'));
                        const huevosAveReal = numVal(valor('huevosAveReal'));

                        const javasDiarias = (avesActual > 0 && postSem !== null)
                            ? (avesActual * (postSem / 100)) / 360
                            : 0;

                        detalleLotes.push({
                            anio: infoSem.anio,
                            numSem: infoSem.numSem,
                            claveSem: infoSem.claveSem,
                            etiquetaSem: infoSem.etiqueta,
                            inicioSem: infoSem.inicio,
                            finSem: infoSem.fin,
                            textoRango: infoSem.textoRango,
                            numGalpon,
                            galpon: galponNombre,
                            zona,
                            loteRaw: glpRaw,
                            fase,
                            linea,
                            avesActual,
                            edadSem,
                            postStd,
                            postSem,
                            difPost,
                            ventaEstado,
                            muertos,
                            mortSemPct,
                            mortAcumPct,
                            mortStdPct,
                            graStd,
                            graSem,
                            convStd,
                            convReal,
                            pesoAve,
                            pesoAveReal,
                            pesoAveStd,
                            aguaMl,
                            pesoHuevoStd,
                            pesoHuevoReal,
                            masaHuevoStd,
                            masaHuevoReal,
                            huevosAveStd,
                            huevosAveReal,
                            javasDiarias
                        });
                    });
                }

                if (!semanasMap.size || !detalleLotes.length) {
                    alert('No se encontraron pesta\u00f1as semanales v\u00e1lidas (ej. SEM 45, SEM 46, SEM 47) en el archivo.');
                    return;
                }

                const semanas = Array.from(semanasMap.values()).sort((a, b) => a.claveSem.localeCompare(b.claveSem));
                const consolidado = consolidarProduccionPorGalpon(semanas, detalleLotes);
                const generadoEn = new Date().toISOString();

                PRODUCCION_DATA = { semanas, consolidado, detalleLotes, generadoEn };
                sincronizarSemanasConClima();
                try {
                    localStorage.setItem(STORAGE_KEY_PROD, JSON.stringify(PRODUCCION_DATA));
                } catch (e) {
                    console.warn('No se pudo guardar en localStorage:', e);
                }

                actualizarUIProduccionCargada();
                cambiarVistaPrincipal('cruce');
            } catch (err) {
                console.error('Error procesando Excel de producci\u00f3n:', err);
                alert(`No se pudo leer el archivo Excel: ${err.message}`);
            } finally {
                event.target.value = '';
            }
        }

        function consolidarProduccionPorGalpon(semanas, detalleLotes) {
            const resultado = [];

            semanas.forEach(sem => {
                const claveObjetivo = obtenerClaveSem(sem);
                if (!claveObjetivo) return;
                const anioSem = Number(claveObjetivo.slice(0, 4));

                for (let num = 1; num <= TOTAL_GALPONES_GRANJA; num++) {
                    const galponNombre = `Galp\u00f3n ${String(num).padStart(2, '0')}`;
                    const zona = num <= 9 ? 'Arias' : 'Castillo';
                    const lotes = (detalleLotes || []).filter(d => obtenerClaveSem(d) === claveObjetivo && d.numGalpon === num);

                    if (!lotes.length) {
                        resultado.push({
                            anio: anioSem,
                            numSem: sem.numSem,
                            claveSem: claveObjetivo,
                            etiquetaSem: sem.etiqueta,
                            inicioSem: sem.inicio,
                            finSem: sem.fin,
                            textoRango: sem.textoRango,
                            numGalpon: num,
                            galpon: galponNombre,
                            zona,
                            estadoOperativo: num === 18 ? 'sin_metricas' : 'sin_datos',
                            etiquetaEstado: num === 18 ? 'Sin m\u00e9tricas' : 'Sin registro',
                            linea: '\u2014',
                            fase: '\u2014',
                            edadSem: null,
                            avesActual: 0,
                            postStd: null,
                            postSem: null,
                            difPost: null,
                            muertos: 0,
                            mortSemPct: null,
                            graStd: null,
                            graSem: null,
                            convStd: null,
                            convReal: null,
                            aguaMl: null,
                            pesoHuevoReal: null,
                            masaHuevoStd: null,
                            masaHuevoReal: null,
                            huevosAveStd: null,
                            huevosAveReal: null,
                            javasDiarias: 0
                        });
                        continue;
                    }

                    const totalAves = lotes.reduce((acc, x) => acc + (x.avesActual || 0), 0);
                    const totalMuertos = lotes.reduce((acc, x) => acc + (x.muertos || 0), 0);
                    const totalJavas = lotes.reduce((acc, x) => acc + (x.javasDiarias || 0), 0);
                    const lineasUnicas = Array.from(new Set(lotes.map(x => x.linea).filter(Boolean)));
                    const fasesUnicas = Array.from(new Set(lotes.map(x => x.fase).filter(Boolean)));
                    const ventaFlag = lotes.some(x => (x.ventaEstado || '').toUpperCase().includes('VENTA'));

                    const pond = campo => {
                        let s = 0, w = 0;
                        lotes.forEach(x => {
                            if (x[campo] !== null && x[campo] !== undefined && x.avesActual > 0) {
                                s += x[campo] * x.avesActual;
                                w += x.avesActual;
                            }
                        });
                        if (w > 0) return s / w;
                        const validos = lotes.map(x => x[campo]).filter(v => v !== null && v !== undefined);
                        return validos.length ? validos.reduce((a, b) => a + b, 0) / validos.length : null;
                    };

                    let estadoOperativo = 'activo';
                    let etiquetaEstado = 'Activo';
                    if (totalAves <= 0) {
                        if (num === 2) {
                            estadoOperativo = 'limpieza';
                            etiquetaEstado = 'En limpieza';
                        } else if (num === 18) {
                            estadoOperativo = 'sin_metricas';
                            etiquetaEstado = 'Sin m\u00e9tricas';
                        } else if (ventaFlag || num === 10) {
                            estadoOperativo = 'venta';
                            etiquetaEstado = 'En venta';
                        } else {
                            estadoOperativo = 'inactivo';
                            etiquetaEstado = 'Sin aves';
                        }
                    }

                    const postSem = totalAves > 0 ? pond('postSem') : null;
                    const postStd = totalAves > 0 ? pond('postStd') : null;
                    const difPost = (postSem !== null && postStd !== null) ? (postSem - postStd) : null;
                    const mortSemPct = totalAves > 0 ? (totalMuertos / (totalAves + totalMuertos)) * 100 : null;

                    resultado.push({
                        anio: anioSem,
                        numSem: sem.numSem,
                        claveSem: claveObjetivo,
                        etiquetaSem: sem.etiqueta,
                        inicioSem: sem.inicio,
                        finSem: sem.fin,
                        textoRango: sem.textoRango,
                        numGalpon: num,
                        galpon: galponNombre,
                        zona,
                        estadoOperativo,
                        etiquetaEstado,
                        linea: lineasUnicas.join(' + ') || '\u2014',
                        fase: fasesUnicas.join(' / ') || '\u2014',
                        edadSem: totalAves > 0 ? lotes[0].edadSem : null,
                        avesActual: totalAves,
                        postStd,
                        postSem,
                        difPost,
                        muertos: totalMuertos,
                        mortSemPct,
                        graStd: totalAves > 0 ? pond('graStd') : null,
                        graSem: totalAves > 0 ? pond('graSem') : null,
                        convStd: totalAves > 0 ? pond('convStd') : null,
                        convReal: totalAves > 0 ? pond('convReal') : null,
                        aguaMl: totalAves > 0 ? pond('aguaMl') : null,
                        pesoHuevoReal: totalAves > 0 ? pond('pesoHuevoReal') : null,
                        masaHuevoStd: totalAves > 0 ? pond('masaHuevoStd') : null,
                        masaHuevoReal: totalAves > 0 ? pond('masaHuevoReal') : null,
                        huevosAveStd: totalAves > 0 ? pond('huevosAveStd') : null,
                        huevosAveReal: totalAves > 0 ? pond('huevosAveReal') : null,
                        javasDiarias: totalJavas
                    });
                }
            });

            return resultado;
        }

        function _normalizarEstructuraProduccion(rawObj) {
            if (!rawObj || !Array.isArray(rawObj.semanas)) return null;
            const semanasNorm = [];
            const clavesValidas = new Set();

            for (const s of rawObj.semanas) {
                const clave = obtenerClaveSem(s);
                if (!clave) return null;
                const anio = Number(clave.slice(0, 4));
                const numSem = Number(clave.slice(6, 8));
                const rango = (s.inicio && s.fin)
                    ? {
                        anio,
                        numSem,
                        claveSem: clave,
                        etiqueta: s.etiqueta || `SEM ${String(numSem).padStart(2, '0')}`,
                        inicio: s.inicio,
                        fin: s.fin,
                        textoRango: s.textoRango || `S\u00e1b ${formatearFechaDiaMes(s.inicio)} \u2013 Vie ${formatearFechaDiaMes(s.fin)}`
                    }
                    : obtenerRangoSemanaOperativa(numSem, anio);
                if (!clavesValidas.has(clave)) {
                    clavesValidas.add(clave);
                    semanasNorm.push(rango);
                }
            }

            const lotesRaw = Array.isArray(rawObj.detalleLotes) ? rawObj.detalleLotes : [];
            const lotesNorm = [];
            for (const d of lotesRaw) {
                const clave = obtenerClaveSem(d);
                if (!clave) return null;
                const anio = Number(clave.slice(0, 4));
                const numSem = Number(clave.slice(6, 8));
                const rango = obtenerRangoSemanaOperativa(numSem, anio);
                if (!clavesValidas.has(clave)) {
                    clavesValidas.add(clave);
                    semanasNorm.push(rango);
                }
                lotesNorm.push({
                    ...d,
                    anio,
                    numSem,
                    claveSem: clave,
                    etiquetaSem: d.etiquetaSem || rango.etiqueta,
                    inicioSem: d.inicioSem || rango.inicio,
                    finSem: d.finSem || rango.fin,
                    textoRango: d.textoRango || rango.textoRango
                });
            }

            semanasNorm.sort((a, b) => a.claveSem.localeCompare(b.claveSem));
            return {
                semanas: semanasNorm,
                detalleLotes: lotesNorm,
                generadoEn: typeof rawObj.generadoEn === 'string' ? rawObj.generadoEn : null
            };
        }

        function sincronizarSemanasConClima() {
            const registros = window.REGISTROS_GLOBALES || [];
            if (!registros.length && !PRODUCCION_DATA.semanas.length) return;

            const semanasMap = new Map();
            (PRODUCCION_DATA.semanas || []).forEach(s => {
                const clave = obtenerClaveSem(s);
                if (!clave) return;
                const anio = Number(clave.slice(0, 4));
                const numSem = Number(clave.slice(6, 8));
                const rango = (s.inicio && s.fin)
                    ? { ...s, anio, numSem, claveSem: clave }
                    : obtenerRangoSemanaOperativa(numSem, anio);
                semanasMap.set(clave, rango);
            });

            const fechasUnicas = new Set();
            registros.forEach(r => {
                if (r.fecha && /^\d{4}-\d{2}-\d{2}$/.test(r.fecha)) {
                    fechasUnicas.add(r.fecha);
                }
            });

            let huboNuevas = false;
            fechasUnicas.forEach(fechaIso => {
                try {
                    const semOp = calcularSemanaOperativaDesdeFecha(fechaIso);
                    if (!semanasMap.has(semOp.claveSem)) {
                        semanasMap.set(semOp.claveSem, semOp);
                        huboNuevas = true;
                    }
                } catch (_) {
                    // Ignorar fechas fuera de rango operativo
                }
            });

            if (huboNuevas || !PRODUCCION_DATA.consolidado.length) {
                const semanasOrdenadas = Array.from(semanasMap.values()).sort((a, b) => a.claveSem.localeCompare(b.claveSem));
                PRODUCCION_DATA.semanas = semanasOrdenadas;
                PRODUCCION_DATA.consolidado = consolidarProduccionPorGalpon(semanasOrdenadas, PRODUCCION_DATA.detalleLotes || []);
            }
        }

        function exportarProduccionJson() {
            const lotes = PRODUCCION_DATA.detalleLotes || [];
            if (!lotes.length) {
                alert('Primero carga un archivo Excel (.xlsx) con datos de producci\u00f3n para exportarlo.');
                return;
            }
            const clavesConExcel = new Set(lotes.map(d => obtenerClaveSem(d)).filter(Boolean));
            const semanasBase = (PRODUCCION_DATA.semanas || []).filter(s => clavesConExcel.has(obtenerClaveSem(s)));
            const payload = {
                generadoEn: PRODUCCION_DATA.generadoEn || new Date().toISOString(),
                semanas: semanasBase,
                detalleLotes: lotes
            };
            const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'produccion.json';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        }

        function _debeActualizarProduccionCompartida(compartida, local = PRODUCCION_DATA) {
            const lotesLocales = local.detalleLotes || [];
            if (!lotesLocales.length) return true;

            const tsComp = compartida.generadoEn ? Date.parse(compartida.generadoEn) : NaN;
            const tsLocal = local.generadoEn ? Date.parse(local.generadoEn) : NaN;
            const localMasReciente = Number.isFinite(tsLocal) &&
                (!Number.isFinite(tsComp) || tsLocal > tsComp);
            if (localMasReciente) return false;

            const clavesLocales = new Set((local.semanas || []).map(s => obtenerClaveSem(s)).filter(Boolean));
            const clavesComp = compartida.semanas.map(s => s.claveSem);
            const maxClaveComp = clavesComp.length ? clavesComp[clavesComp.length - 1] : '';
            const maxClaveLocal = lotesLocales.map(d => obtenerClaveSem(d) || '').sort().pop() || '';
            const haySemanaNueva = clavesComp.some(c => !clavesLocales.has(c));
            const esMasRecientePorFecha = Number.isFinite(tsComp) &&
                (!Number.isFinite(tsLocal) || tsComp > tsLocal);

            const semsLocalBase = (local.semanas || []).filter(s =>
                lotesLocales.some(d => obtenerClaveSem(d) === obtenerClaveSem(s))
            );
            const cambioContenido =
                generarHuellaProduccion(compartida.semanas, compartida.detalleLotes) !==
                generarHuellaProduccion(semsLocalBase, lotesLocales);

            return esMasRecientePorFecha ||
                maxClaveComp > maxClaveLocal ||
                haySemanaNueva ||
                cambioContenido;
        }

        async function cargarProduccionCompartida() {
            try {
                const urlProd = window.location.protocol === 'file:'
                    ? `https://junietayme.github.io/monitor-clima-mamay/data/produccion.json?t=${Date.now()}`
                    : `data/produccion.json?t=${Date.now()}`;
                const resp = await fetch(urlProd, { cache: 'no-store' });
                if (!resp.ok) return;
                const compartidoRaw = await resp.json();
                if (!compartidoRaw || !Array.isArray(compartidoRaw.detalleLotes) || !compartidoRaw.detalleLotes.length) return;

                const normComp = _normalizarEstructuraProduccion(compartidoRaw);
                if (!normComp || !normComp.detalleLotes.length) {
                    console.warn('data/produccion.json contiene semanas ambiguas sin a\u00f1o o fechas v\u00e1lidas; se omite carga.');
                    return;
                }

                if (!_debeActualizarProduccionCompartida(normComp, PRODUCCION_DATA)) return;

                const consolidado = consolidarProduccionPorGalpon(normComp.semanas, normComp.detalleLotes);
                PRODUCCION_DATA = {
                    semanas: normComp.semanas,
                    consolidado,
                    detalleLotes: normComp.detalleLotes,
                    generadoEn: normComp.generadoEn
                };
                sincronizarSemanasConClima();
                try {
                    localStorage.setItem(STORAGE_KEY_PROD, JSON.stringify(PRODUCCION_DATA));
                } catch (_) {
                    // Ignorar cuota de almacenamiento llena
                }
                actualizarUIProduccionCargada();
                if (vistaPrincipalActual === 'cruce') renderizarVistaCruce();
            } catch (err) {
                console.warn('No se pudo cargar la producci?n compartida:', err);
            }
        }

        function restaurarProduccionDesdeStorage() {
            try {
                const raw = localStorage.getItem(STORAGE_KEY_PROD);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    const norm = _normalizarEstructuraProduccion(parsed);
                    if (norm && norm.semanas.length) {
                        PRODUCCION_DATA = {
                            semanas: norm.semanas,
                            consolidado: consolidarProduccionPorGalpon(norm.semanas, norm.detalleLotes),
                            detalleLotes: norm.detalleLotes,
                            generadoEn: norm.generadoEn
                        };
                    } else if (parsed && Array.isArray(parsed.semanas) && parsed.semanas.length) {
                        console.warn('Cach\u00e9 local de producci\u00f3n descartado por registros ambiguos sin a\u00f1o ni fechas.');
                        localStorage.removeItem(STORAGE_KEY_PROD);
                    }
                }
            } catch (e) {
                console.warn('Error restaurando producci\u00f3n guardada:', e);
            }
            sincronizarSemanasConClima();
            if (PRODUCCION_DATA.semanas.length) {
                actualizarUIProduccionCargada();
            }
            cargarProduccionCompartida();
        }

        function filtrarSemanasPorMes(semanas, mes) {
            if (!mes || mes === 'todos' || !/^\\d{4}-\\d{2}$/.test(mes)) return semanas;

            const [anio, numeroMes] = mes.split('-').map(Number);
            const inicioMes = `${mes}-01`;
            const ultimoDia = new Date(anio, numeroMes, 0).getDate();
            const finMes = `${mes}-${String(ultimoDia).padStart(2, '0')}`;

            return semanas.filter(s =>
                s.inicio && s.fin && s.inicio <= finMes && s.fin >= inicioMes
            );
        }

        function poblarSelectorSemanasPorMes(mes) {
            const selectSem = document.getElementById('filtro-semana');
            if (!selectSem) return [];

            const mesActual = mes || document.getElementById('filtro-mes')?.value || 'todos';
            const semanas = PRODUCCION_DATA?.semanas || [];
            const semanasVisibles = filtrarSemanasPorMes(semanas, mesActual);
            const valorPrevio = selectSem.value;

            const textoTodas = mesActual === 'todos'
                ? 'Todas las semanas'
                : 'Todas las semanas del mes';
            selectSem.innerHTML = `<option value="todas">${textoTodas}</option>`;

            [...semanasVisibles].reverse().forEach(s => {
                const opt = document.createElement('option');
                opt.value = s.claveSem;
                opt.textContent = formatearEtiquetaSemana(s, true);
                selectSem.appendChild(opt);
            });

            selectSem.value = valorPrevio === 'todas' ||
                semanasVisibles.some(s => s.claveSem === valorPrevio)
                    ? valorPrevio
                    : 'todas';

            return semanasVisibles;
        }

        function actualizarUIProduccionCargada() {
            const sems = PRODUCCION_DATA.semanas;
            const selectSem = document.getElementById('filtro-semana');
            const prevVal = selectSem.value;
            const mesActual = document.getElementById('filtro-mes')?.value || 'todos';
            const semanasVisibles = poblarSelectorSemanasPorMes(mesActual);
            const multiAnio = tieneMultiplesAniosProduccion(sems);

            if (sems.length > 0) {
                const primera = formatearEtiquetaSemana(sems[0], multiAnio);
                const ultima = formatearEtiquetaSemana(sems[sems.length - 1], multiAnio);
                const rangoStr = sems.length === 1 ? primera : `${primera}\u2013${ultima}`;

                const clavesExcel = Array.from(new Set(
                    (PRODUCCION_DATA.detalleLotes || []).map(d => obtenerClaveSem(d)).filter(Boolean)
                )).sort();
                const semsExcelObjs = sems.filter(s => clavesExcel.includes(s.claveSem));
                let excelStr = 'Sin Excel';
                if (semsExcelObjs.length === 1) {
                    excelStr = formatearEtiquetaSemana(semsExcelObjs[0], multiAnio);
                } else if (semsExcelObjs.length > 1) {
                    excelStr = `${formatearEtiquetaSemana(semsExcelObjs[0], multiAnio)}\u2013${formatearEtiquetaSemana(semsExcelObjs[semsExcelObjs.length - 1], multiAnio)}`;
                }

                document.getElementById('lbl-estado-prod').textContent = 'Subir Excel';
                const btnSubir = document.getElementById('btn-subir-prod');
                if (btnSubir) btnSubir.title = `Subir o actualizar Excel semanal (Cargado: ${excelStr})`;
                document.getElementById('badge-tab-semanas').textContent = rangoStr;
                const lblExcelInfo = document.getElementById('lbl-excel-cargado-info');
                if (lblExcelInfo) {
                    lblExcelInfo.textContent = clavesExcel.length
                        ? `Datos productivos cargados: ${excelStr} \u00b7 Semanas clim\u00e1ticas activas hasta ${ultima}`
                        : `Solo telemetr\u00eda clim\u00e1tica (${rangoStr}) \u00b7 Sube tu Excel para cruzar postura`;
                }

                if (prevVal === 'todas' || semanasVisibles.some(s => s.claveSem === prevVal)) {
                    selectSem.value = prevVal;
                } else {
                    selectSem.value = mesActual === 'todos' && semanasVisibles.length
                        ? semanasVisibles[semanasVisibles.length - 1].claveSem
                        : 'todas';
                }
                actualizarEtiquetaRangoActivo();

                const semAct = selectSem.value;
                if (semAct !== 'todas') {
                    const objS = sems.find(s => s.claveSem === semAct);
                    if (objS) {
                        asegurarMesesDisponibles(Array.from(new Set([objS.inicio.slice(0, 7), objS.fin.slice(0, 7)]))).then(() => {
                            if (vistaPrincipalActual === 'cruce') renderizarVistaCruce();
                        });
                    }
                }
            }
        }

        function actualizarEtiquetaRangoActivo() {
            const val = document.getElementById('filtro-semana').value;
            const lbl = document.getElementById('lbl-rango-activo');
            if (!PRODUCCION_DATA.semanas.length) {
                lbl.textContent = 'Sin Excel cargado';
                return;
            }
            const multiAnio = tieneMultiplesAniosProduccion();
            if (val === 'todas') {
                const s0 = PRODUCCION_DATA.semanas[0];
                const sN = PRODUCCION_DATA.semanas[PRODUCCION_DATA.semanas.length - 1];
                lbl.textContent = `${formatearEtiquetaSemana(s0, true)} a ${formatearEtiquetaSemana(sN, true)}`;
            } else {
                const found = PRODUCCION_DATA.semanas.find(s => s.claveSem === val);
                lbl.textContent = found ? formatearEtiquetaSemana(found, true) : 'Semana operativa';
            }
        }

        async function alCambiarSemana() {
            actualizarEtiquetaRangoActivo();
            const val = document.getElementById('filtro-semana').value;
            if (val === 'todas') {
                await asegurarMesesDisponibles(window.MAMAY_MANIFEST?.meses || []);
            } else {
                const objSem = PRODUCCION_DATA.semanas.find(s => s.claveSem === val);
                if (objSem) {
                    const mesesSem = Array.from(new Set([objSem.inicio.slice(0, 7), objSem.fin.slice(0, 7)]));
                    await asegurarMesesDisponibles(mesesSem);
                }
                if (vistaPrincipalActual === 'clima') {
                    document.getElementById('filtro-mes').value = 'todos';
                    poblarSelectorDias('todos', false);
                    document.getElementById('filtro-dia').value = 'todos';
                    poblarSelectorSemanasPorMes('todos');
                }
            }
            aplicarFiltros();
        }
