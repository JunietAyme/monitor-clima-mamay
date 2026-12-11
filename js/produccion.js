function numVal(v) {
            if (v === null || v === undefined || v === '' || v === '—') return null;
            if (typeof v === 'object' && v.result !== undefined) v = v.result;
            const n = Number(v);
            return Number.isFinite(n) ? n : null;
        }

        async function procesarExcelProduccion(event) {
            const file = event.target.files && event.target.files[0];
            if (!file) return;
            if (typeof ExcelJS === 'undefined') {
                alert('El motor de Excel aún está cargando. Intenta en 2 segundos.');
                return;
            }

            try {
                const buffer = await file.arrayBuffer();
                const wb = new ExcelJS.Workbook();
                await wb.xlsx.load(buffer);

                const semanasMap = new Map();
                const detalleLotes = [];

                wb.eachSheet(ws => {
                    const matchSem = ws.name.trim().match(/^SEM\s*(\d+)/i);
                    if (!matchSem) return;
                    const numSem = parseInt(matchSem[1], 10);
                    if (!numSem) return;

                    let headerRowIdx = 9;
                    for (let r = 6; r <= 12; r++) {
                        let encontrado = false;
                        ws.getRow(r).eachCell(cell => {
                            const txt = String(cell.value || '').toUpperCase();
                            if (txt.includes('GLP')) encontrado = true;
                        });
                        if (encontrado) {
                            headerRowIdx = r;
                            break;
                        }
                    }

                    let anio = null;
                    for (let r = 1; r <= headerRowIdx; r++) {
                        ws.getRow(r).eachCell(cell => {
                            const v = cell.value;
                            if (v instanceof Date) anio = v.getUTCFullYear();
                            else if (typeof v === 'string') {
                                const mAnio = v.match(/20(2[5-9]|3[0-9])/);
                                if (mAnio) anio = parseInt(mAnio[0], 10);
                            }
                        });
                    }

                    const ultimaFechaClima = (window.REGISTROS_GLOBALES && window.REGISTROS_GLOBALES.length)
                        ? window.REGISTROS_GLOBALES[window.REGISTROS_GLOBALES.length - 1].fecha
                        : new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
                    const anioRef = parseInt(ultimaFechaClima.slice(0, 4), 10) || new Date().getFullYear();
                    const semRef = calcularNumSemanaOperativa(ultimaFechaClima, anioRef);

                    if (!anio) {
                        anio = (numSem > semRef + 4) ? anioRef - 1 : anioRef;
                    } else if (numSem <= 10 && anio < anioRef) {
                        anio = anioRef;
                    }

                    const infoSem = obtenerRangoSemanaOperativa(numSem, anio);
                    semanasMap.set(numSem, infoSem);

                    ws.eachRow((row, rowNumber) => {
                        if (rowNumber <= headerRowIdx) return;
                        const fase = String(row.getCell(2).value || '').trim();
                        if (fase.toUpperCase().includes('TOTAL')) return;

                        const glpRaw = String(row.getCell(4).value || '').trim();
                        if (!glpRaw || !/GLP/i.test(glpRaw)) return;

                        const numGalpon = obtenerNumGalpon(glpRaw);
                        if (!numGalpon || numGalpon > TOTAL_GALPONES_GRANJA) return;

                        const galponNombre = `Galpón ${String(numGalpon).padStart(2, '0')}`;
                        const zona = numGalpon <= 9 ? 'Arias' : 'Castillo';
                        const linea = String(row.getCell(3).value || '').trim();
                        const avesActual = numVal(row.getCell(5).value) ?? 0;
                        const edadSem = numVal(row.getCell(6).value);
                        const postStd = numVal(row.getCell(7).value);
                        const postSem = numVal(row.getCell(8).value);
                        const difPost = numVal(row.getCell(9).value);
                        const ventaEstado = String(row.getCell(10).value || '').trim();
                        const muertos = numVal(row.getCell(11).value) ?? 0;
                        const mortSemPct = numVal(row.getCell(12).value);
                        const mortAcumPct = numVal(row.getCell(13).value);
                        const mortStdPct = numVal(row.getCell(14).value);
                        const graStd = numVal(row.getCell(15).value);
                        const graSem = numVal(row.getCell(16).value);
                        const convStd = numVal(row.getCell(17).value);
                        const convReal = numVal(row.getCell(18).value);
                        const pesoAve = numVal(row.getCell(19).value);
                        const aguaMl = numVal(row.getCell(21).value);
                        const pesoHuevoStd = numVal(row.getCell(22).value);
                        const pesoHuevoReal = numVal(row.getCell(23).value);

                        const javasDiarias = (avesActual > 0 && postSem !== null)
                            ? (avesActual * (postSem / 100)) / 360
                            : 0;

                        detalleLotes.push({
                            numSem,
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
                            aguaMl,
                            pesoHuevoStd,
                            pesoHuevoReal,
                            javasDiarias
                        });
                    });
                });

                if (!semanasMap.size || !detalleLotes.length) {
                    alert('No se encontraron pestañas semanales válidas (ej. SEM 45, SEM 46, SEM 47) en el archivo.');
                    return;
                }

                const semanas = Array.from(semanasMap.values()).sort((a, b) => a.numSem - b.numSem);
                const consolidado = consolidarProduccionPorGalpon(semanas, detalleLotes);

                PRODUCCION_DATA = { semanas, consolidado, detalleLotes };
                sincronizarSemanasConClima();
                try {
                    localStorage.setItem(STORAGE_KEY_PROD, JSON.stringify(PRODUCCION_DATA));
                } catch (e) {
                    console.warn('No se pudo guardar en localStorage:', e);
                }

                actualizarUIProduccionCargada();
                cambiarVistaPrincipal('cruce');
            } catch (err) {
                console.error('Error leyendo Excel de producción:', err);
                alert('Error al procesar el archivo Excel. Verifica que sea un libro .xlsx válido.');
            } finally {
                event.target.value = '';
            }
        }

        function consolidarProduccionPorGalpon(semanas, detalleLotes) {
            const resultado = [];

            semanas.forEach(sem => {
                for (let num = 1; num <= TOTAL_GALPONES_GRANJA; num++) {
                    const galponNombre = `Galpón ${String(num).padStart(2, '0')}`;
                    const zona = num <= 9 ? 'Arias' : 'Castillo';
                    const lotes = detalleLotes.filter(d => d.numSem === sem.numSem && d.numGalpon === num);

                    if (!lotes.length) {
                        resultado.push({
                            numSem: sem.numSem,
                            etiquetaSem: sem.etiqueta,
                            inicioSem: sem.inicio,
                            finSem: sem.fin,
                            textoRango: sem.textoRango,
                            numGalpon: num,
                            galpon: galponNombre,
                            zona,
                            estadoOperativo: num === 18 ? 'sin_metricas' : 'sin_datos',
                            etiquetaEstado: num === 18 ? 'Sin métricas' : 'Sin registro',
                            linea: '—',
                            fase: '—',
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
                            javasDiarias: 0
                        });
                        continue;
                    }

                    const totalAves = lotes.reduce((acc, x) => acc + (x.avesActual || 0), 0);
                    const totalMuertos = lotes.reduce((acc, x) => acc + (x.muertos || 0), 0);
                    const totalJavas = lotes.reduce((acc, x) => acc + (x.javasDiarias || 0), 0);
                    const lineasUnicas = Array.from(new Set(lotes.map(x => x.linea).filter(Boolean)));
                    const fasesUnicas = Array.from(new Set(lotes.map(x => x.fase).filter(Boolean)));
                    const ventaFlag = lotes.some(x => x.ventaEstado.toUpperCase().includes('VENTA'));

                    const pond = campo => {
                        let s = 0, w = 0;
                        lotes.forEach(x => {
                            if (x[campo] !== null && x.avesActual > 0) {
                                s += x[campo] * x.avesActual;
                                w += x.avesActual;
                            }
                        });
                        if (w > 0) return s / w;
                        const validos = lotes.map(x => x[campo]).filter(v => v !== null);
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
                            etiquetaEstado = 'Sin métricas';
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
                        numSem: sem.numSem,
                        etiquetaSem: sem.etiqueta,
                        inicioSem: sem.inicio,
                        finSem: sem.fin,
                        textoRango: sem.textoRango,
                        numGalpon: num,
                        galpon: galponNombre,
                        zona,
                        estadoOperativo,
                        etiquetaEstado,
                        linea: lineasUnicas.join(' + ') || '—',
                        fase: fasesUnicas.join(' / ') || '—',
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
                        javasDiarias: totalJavas
                    });
                }
            });

            return resultado;
        }

        function calcularNumSemanaOperativa(fechaIso, anio = 2026) {
            const [y, m, d] = fechaIso.split('-').map(Number);
            const fechaUtc = Date.UTC(y, m - 1, d);
            const ene1 = new Date(Date.UTC(anio, 0, 1));
            const diaSem = ene1.getUTCDay();
            const offsetSab = (6 - diaSem + 7) % 7;
            const primerSabado = Date.UTC(anio, 0, 1 + offsetSab);
            const diffDias = Math.floor((fechaUtc - primerSabado) / 86400000);
            return diffDias < 0 ? 1 : Math.floor(diffDias / 7) + 1;
        }

        function sincronizarSemanasConClima() {
            const registros = window.REGISTROS_GLOBALES || [];
            if (!registros.length && !PRODUCCION_DATA.semanas.length) return;

            let minFecha = null;
            let maxFecha = null;
            registros.forEach(r => {
                if (!r.fecha) return;
                if (!minFecha || r.fecha < minFecha) minFecha = r.fecha;
                if (!maxFecha || r.fecha > maxFecha) maxFecha = r.fecha;
            });

            const hoyIso = new Date(Date.now() - 5 * 3600000).toISOString().slice(0, 10);
            if (!maxFecha || hoyIso > maxFecha) maxFecha = hoyIso;
            const anioRef = parseInt(maxFecha.slice(0, 4), 10) || 2026;

            const semanasMap = new Map();
            PRODUCCION_DATA.semanas.forEach(s => semanasMap.set(s.numSem, s));

            const semMax = calcularNumSemanaOperativa(maxFecha, anioRef);
            const semMin = semanasMap.size
                ? Math.min(...semanasMap.keys())
                : (minFecha ? calcularNumSemanaOperativa(minFecha, anioRef) : semMax);

            let huboNuevas = false;
            for (let num = semMin; num <= semMax; num++) {
                if (!semanasMap.has(num)) {
                    semanasMap.set(num, obtenerRangoSemanaOperativa(num, anioRef));
                    huboNuevas = true;
                }
            }

            if (huboNuevas || !PRODUCCION_DATA.consolidado.length) {
                const semanasOrdenadas = Array.from(semanasMap.values()).sort((a, b) => a.numSem - b.numSem);
                PRODUCCION_DATA.semanas = semanasOrdenadas;
                PRODUCCION_DATA.consolidado = consolidarProduccionPorGalpon(semanasOrdenadas, PRODUCCION_DATA.detalleLotes || []);
            }
        }

        function exportarProduccionJson() {
            const lotes = PRODUCCION_DATA.detalleLotes || [];
            if (!lotes.length) {
                alert('Primero carga un archivo Excel (.xlsx) con datos de producción para exportarlo.');
                return;
            }
            const semsConExcel = new Set(lotes.map(d => d.numSem));
            const semanasBase = (PRODUCCION_DATA.semanas || []).filter(s => semsConExcel.has(s.numSem));
            const payload = {
                generadoEn: new Date().toISOString(),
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

        async function cargarProduccionCompartida() {
            try {
                const urlProd = window.location.protocol === 'file:'
                    ? `https://junietayme.github.io/monitor-clima-mamay/data/produccion.json?t=${Date.now()}`
                    : `data/produccion.json?t=${Date.now()}`;
                const resp = await fetch(urlProd, { cache: 'no-store' });
                if (!resp.ok) return;
                const compartido = await resp.json();
                if (!compartido || !Array.isArray(compartido.detalleLotes) || !compartido.detalleLotes.length) return;

                const lotesLocales = PRODUCCION_DATA.detalleLotes || [];
                const maxSemComp = Math.max(...compartido.detalleLotes.map(d => d.numSem || 0));
                const maxSemLocal = lotesLocales.length ? Math.max(...lotesLocales.map(d => d.numSem || 0)) : 0;

                if (!lotesLocales.length || maxSemComp > maxSemLocal || compartido.detalleLotes.length > lotesLocales.length) {
                    const semanas = Array.isArray(compartido.semanas)
                        ? [...compartido.semanas].sort((a, b) => a.numSem - b.numSem)
                        : [];
                    const consolidado = consolidarProduccionPorGalpon(semanas, compartido.detalleLotes);
                    PRODUCCION_DATA = { semanas, consolidado, detalleLotes: compartido.detalleLotes };
                    sincronizarSemanasConClima();
                    actualizarUIProduccionCargada();
                    if (vistaPrincipalActual === 'cruce') renderizarVistaCruce();
                }
            } catch (_) {
                // Silencioso si aun no existe data/produccion.json o se abre en modo file://
            }
        }

        function restaurarProduccionDesdeStorage() {
            try {
                const raw = localStorage.getItem(STORAGE_KEY_PROD);
                if (raw) {
                    const parsed = JSON.parse(raw);
                    if (parsed && Array.isArray(parsed.semanas) && parsed.semanas.length) {
                        PRODUCCION_DATA = parsed;
                    }
                }
            } catch (e) {
                console.warn('Error restaurando producción guardada:', e);
            }
            sincronizarSemanasConClima();
            if (PRODUCCION_DATA.semanas.length) {
                actualizarUIProduccionCargada();
            }
            cargarProduccionCompartida();
        }

        function actualizarUIProduccionCargada() {
            const sems = PRODUCCION_DATA.semanas;
            const selectSem = document.getElementById('filtro-semana');
            const prevVal = selectSem.value;

            selectSem.innerHTML = '<option value="todas">Todas las semanas (Sáb–Vie)</option>';
            [...sems].reverse().forEach((s, idx) => {
                const opt = document.createElement('option');
                opt.value = String(s.numSem);
                opt.textContent = `${s.etiqueta} · ${s.textoRango}${idx === 0 ? ' (Última)' : ''}`;
                selectSem.appendChild(opt);
            });

            if (sems.length > 0) {
                const primera = sems[0].etiqueta;
                const ultima = sems[sems.length - 1].etiqueta;
                const rangoStr = sems.length === 1 ? primera : `${primera}–${ultima}`;
                const semsConExcel = new Set((PRODUCCION_DATA.detalleLotes || []).map(d => d.numSem));
                const excelStr = semsConExcel.size
                    ? `SEM ${String(Math.min(...semsConExcel)).padStart(2, '0')}–${String(Math.max(...semsConExcel)).padStart(2, '0')}`
                    : 'Sin Excel';
                document.getElementById('lbl-estado-prod').textContent = 'Subir Excel';
                const btnSubir = document.getElementById('btn-subir-prod');
                if (btnSubir) btnSubir.title = `Subir o actualizar Excel semanal (Cargado: ${excelStr})`;
                document.getElementById('badge-tab-semanas').textContent = rangoStr;
                const lblExcelInfo = document.getElementById('lbl-excel-cargado-info');
                if (lblExcelInfo) {
                    lblExcelInfo.textContent = semsConExcel.size
                        ? `Datos productivos cargados: ${excelStr} · Semanas climáticas activas hasta ${ultima}`
                        : `Solo telemetría climática (${rangoStr}) · Sube tu Excel para cruzar postura`;
                }

                if (prevVal && sems.some(s => String(s.numSem) === prevVal)) {
                    selectSem.value = prevVal;
                } else {
                    selectSem.value = String(sems[sems.length - 1].numSem);
                }
                actualizarEtiquetaRangoActivo();

                const semAct = selectSem.value;
                if (semAct !== 'todas') {
                    const objS = sems.find(s => String(s.numSem) === semAct);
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
            if (val === 'todas') {
                const s0 = PRODUCCION_DATA.semanas[0];
                const sN = PRODUCCION_DATA.semanas[PRODUCCION_DATA.semanas.length - 1];
                lbl.textContent = `${s0.etiqueta} a ${sN.etiqueta} (${formatearFechaDiaMes(s0.inicio)} – ${formatearFechaDiaMes(sN.fin)})`;
            } else {
                const found = PRODUCCION_DATA.semanas.find(s => String(s.numSem) === val);
                lbl.textContent = found ? `${found.etiqueta} (${found.textoRango})` : 'Semana operativa';
            }
        }

        async function alCambiarSemana() {
            actualizarEtiquetaRangoActivo();
            const val = document.getElementById('filtro-semana').value;
            if (val === 'todas') {
                await asegurarMesesDisponibles(window.MAMAY_MANIFEST?.meses || []);
            } else {
                const objSem = PRODUCCION_DATA.semanas.find(s => String(s.numSem) === val);
                if (objSem) {
                    const mesesSem = Array.from(new Set([objSem.inicio.slice(0, 7), objSem.fin.slice(0, 7)]));
                    await asegurarMesesDisponibles(mesesSem);
                }
                if (vistaPrincipalActual === 'clima') {
                    document.getElementById('filtro-mes').value = 'todos';
                    poblarSelectorDias('todos', false);
                    document.getElementById('filtro-dia').value = 'todos';
                }
            }
            aplicarFiltros();
        }
