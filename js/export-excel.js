async function exportarExcelDashboard() {
            if (typeof ExcelJS === 'undefined') {
                alert('El motor de Excel aún está cargando. Intenta nuevamente en 2 segundos.');
                return;
            }
            if (!window.REGISTROS_GLOBALES || !window.REGISTROS_GLOBALES.length) {
                alert('No hay datos climáticos cargados para exportar.');
                return;
            }

            const btn = document.getElementById('btn-exportar-excel');
            const textoOriginal = btn ? btn.innerHTML : '';
            if (btn) {
                btn.disabled = true;
                btn.innerHTML = '<span>Generando...</span>';
            }

            try {
                const hayProd = PRODUCCION_DATA.semanas.length > 0;
                const semFiltro = document.getElementById('filtro-semana').value;
                const mesFiltro = document.getElementById('filtro-mes').value;
                const diaFiltro = document.getElementById('filtro-dia').value;

                if (semFiltro === 'todas' && mesFiltro === 'todos' && diaFiltro === 'todos') {
                    await asegurarMesesDisponibles(window.MAMAY_MANIFEST?.meses || []);
                } else if (mesFiltro !== 'todos') {
                    await asegurarMesesDisponibles([mesFiltro]);
                } else if (semFiltro !== 'todas') {
                    const objSExp = PRODUCCION_DATA.semanas.find(s => s.claveSem === semFiltro);
                    if (objSExp) {
                        await asegurarMesesDisponibles(Array.from(new Set([objSExp.inicio.slice(0, 7), objSExp.fin.slice(0, 7)])));
                    }
                } else if (diaFiltro !== 'todos') {
                    await asegurarMesesDisponibles([diaFiltro.slice(0, 7)]);
                }

                const seleccionadosTodos = CATALOGO_GALPONES.filter(g => galponesActivos.has(g));
                const seleccionadosConectados = seleccionadosTodos.filter(g => galponesConDatos.has(g));
                const filtrados = obtenerRegistrosClimaFiltrados(hayProd && vistaPrincipalActual === 'cruce');

                if (!filtrados.length && !hayProd) {
                    alert('No hay registros en el filtro actual para exportar.');
                    return;
                }

                const wb = new ExcelJS.Workbook();
                wb.creator = 'Inversiones Mamay E.I.R.L.';
                wb.created = new Date();

                const C_SLATE_DARK = 'FF0F172A';
                const C_ORANGE = 'FFEA580C';
                const C_BLUE_DARK = 'FF1D4ED8';
                const C_ZEBRA = 'FFF8FAFC';
                const C_BORDER = 'FFE2E8F0';
                const C_GREEN_BG = 'FFDCFCE7';
                const C_GREEN_TXT = 'FF166534';
                const C_AMBER_BG = 'FFFEF3C7';
                const C_AMBER_TXT = 'FF92400E';
                const C_RED_BG = 'FFFEE2E2';
                const C_RED_TXT = 'FF991B1B';
                const C_GRAY_BG = 'FFF1F5F9';
                const C_GRAY_TXT = 'FF475569';

                const bordeFino = {
                    top: { style: 'thin', color: { argb: C_BORDER } },
                    left: { style: 'thin', color: { argb: C_BORDER } },
                    bottom: { style: 'thin', color: { argb: C_BORDER } },
                    right: { style: 'thin', color: { argb: C_BORDER } }
                };

                const aplicarBanner = (ws, titulo, subtitulo, numCols) => {
                    ws.mergeCells(1, 1, 1, numCols);
                    const c1 = ws.getCell(1, 1);
                    c1.value = `INVERSIONES MAMAY E.I.R.L. — ${titulo}`;
                    c1.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFFFF' } };
                    c1.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C_SLATE_DARK } };
                    c1.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
                    ws.getRow(1).height = 28;

                    ws.mergeCells(2, 1, 2, numCols);
                    const c2 = ws.getCell(2, 1);
                    c2.value = subtitulo;
                    c2.font = { name: 'Calibri', size: 9.5, italic: true, color: { argb: C_GRAY_TXT } };
                    c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C_GRAY_BG } };
                    c2.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
                    ws.getRow(2).height = 20;
                };

                const estilizarHeaderTabla = (ws, filaIdx, headers, colorArgb = C_ORANGE) => {
                    const row = ws.getRow(filaIdx);
                    row.height = 24;
                    headers.forEach((h, i) => {
                        const cell = row.getCell(i + 1);
                        cell.value = h;
                        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
                        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: colorArgb } };
                        cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
                        cell.border = bordeFino;
                    });
                };

                const aplicarBadgeEstado = (cell, nivel) => {
                    if (nivel === 'critico') {
                        cell.value = 'CRÍTICO';
                        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C_RED_BG } };
                        cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: C_RED_TXT } };
                    } else if (nivel === 'preventivo' || nivel === 'limpieza') {
                        cell.value = nivel === 'limpieza' ? 'EN LIMPIEZA' : 'PREVENTIVO';
                        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C_AMBER_BG } };
                        cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: C_AMBER_TXT } };
                    } else if (nivel === 'sin_enlace' || nivel === 'sin_metricas' || nivel === 'venta' || nivel === 'sin_dato') {
                        cell.value = nivel === 'venta' ? 'EN VENTA' : (nivel === 'sin_metricas' ? 'SIN MÉTRICAS' : (nivel === 'sin_dato' ? 'SIN DATOS' : 'SIN ENLACE BFN'));
                        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C_GRAY_BG } };
                        cell.font = { name: 'Calibri', size: 9, italic: true, color: { argb: C_GRAY_TXT } };
                    } else {
                        cell.value = nivel === 'optimo_sin_prod' ? 'ÓPTIMO (SIN PROD.)' : 'ÓPTIMO / ACTIVO';
                        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C_GREEN_BG } };
                        cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: C_GREEN_TXT } };
                    }
                    cell.alignment = { vertical: 'middle', horizontal: 'center' };
                };

                const avg = arr => arr.length ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1)) : null;

                const multiAnio = tieneMultiplesAniosProduccion();
                const objSem = semFiltro !== 'todas'
                    ? PRODUCCION_DATA.semanas.find(s => s.claveSem === semFiltro)
                    : null;

                const etiquetaPeriodo = objSem
                    ? `${formatearEtiquetaSemana(objSem, multiAnio)} (${objSem.textoRango})`
                    : (diaFiltro !== 'todos' ? `Jornada ${formatearFechaCorta(diaFiltro)}` : (mesFiltro !== 'todos' ? `Período ${mesFiltro}` : 'Período Seleccionado'));

                const subInfo = `${etiquetaPeriodo} | Galpones elegidos: ${seleccionadosTodos.length} | Semana operativa Sáb–Vie | Generado: ${new Date().toLocaleString('es-PE')}`;

                const wsExec = wb.addWorksheet('Resumen Ejecutivo', { views: [{ showGridLines: true }] });
                aplicarBanner(wsExec, 'RESUMEN EJECUTIVO — CLIMA Y PRODUCCIÓN', subInfo, 9);

                wsExec.mergeCells(4, 1, 4, 9);
                const tClima = wsExec.getCell(4, 1);
                tClima.value = '1. RESUMEN CLIMÁTICO DEL PERÍODO (TELEMETRÍA AUTOMÁTICA)';
                tClima.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: C_SLATE_DARK } };
                wsExec.getRow(4).height = 22;

                estilizarHeaderTabla(wsExec, 5, [
                    'Galpones con Sensor', 'Total Lecturas', 'Temp. Prom. (°C)', 'Temp. Mín. (°C)',
                    'Temp. Máx. (°C)', 'Exterior Prom. (°C)', 'Humedad Prom. (%)',
                    'Alertas Prev. (≥26.5°)', 'Alertas Crít. (≥28.0°)'
                ], C_BLUE_DARK);

                const tempsAll = filtrados.map(r => sensTemp(r)).filter(v => v !== null);
                const extsAll = filtrados.map(r => r.ext).filter(v => v !== null);
                const humsAll = filtrados.map(r => r.hum).filter(v => v !== null);
                let cntCrit = 0, cntPrev = 0;
                filtrados.forEach(r => {
                    const nv = nivelPorSensacion(sensTemp(r));
                    if (nv === 'critico') cntCrit++;
                    else if (nv === 'preventivo') cntPrev++;
                });

                const rKpiClima = wsExec.getRow(6);
                rKpiClima.height = 24;
                [
                    seleccionadosConectados.length,
                    filtrados.length,
                    avg(tempsAll),
                    tempsAll.length ? Math.min(...tempsAll) : null,
                    tempsAll.length ? Math.max(...tempsAll) : null,
                    avg(extsAll),
                    humsAll.length ? Math.round(avg(humsAll)) : null,
                    cntPrev,
                    cntCrit
                ].forEach((v, idx) => {
                    const c = rKpiClima.getCell(idx + 1);
                    c.value = v !== null ? v : '—';
                    c.font = { name: 'Calibri', size: 11, bold: true, color: { argb: C_SLATE_DARK } };
                    c.alignment = { vertical: 'middle', horizontal: 'center' };
                    c.border = bordeFino;
                    if ([2, 3, 4, 5].includes(idx) && typeof v === 'number') c.numFmt = '0.0';
                    if (idx === 6 && typeof v === 'number') c.numFmt = '0"%"';
                });

                let filaActual = 8;

                let filasCruce = [];
                if (hayProd) {
                    filasCruce = obtenerRegistrosCruceFiltrados();
                    const ultimaSemObj = semFiltro === 'todas'
                        ? PRODUCCION_DATA.semanas[PRODUCCION_DATA.semanas.length - 1]
                        : (PRODUCCION_DATA.semanas.find(s => s.claveSem === semFiltro) || PRODUCCION_DATA.semanas[PRODUCCION_DATA.semanas.length - 1]);
                    const ultimaClaveSem = obtenerClaveSem(ultimaSemObj);
                    const filasUlt = filasCruce.filter(f => f.claveSem === ultimaClaveSem);
                    const activas = filasUlt.filter(f => f.avesActual > 0);

                    const totAves = activas.reduce((a, b) => a + b.avesActual, 0);
                    const totJavas = activas.reduce((a, b) => a + b.javasDiarias, 0);
                    const totMuertos = activas.reduce((a, b) => a + b.muertos, 0);
                    const pond = campo => {
                        let s = 0, w = 0;
                        activas.forEach(f => {
                            if (f[campo] !== null && f.avesActual > 0) { s += f[campo] * f.avesActual; w += f.avesActual; }
                        });
                        return w > 0 ? s / w : null;
                    };

                    wsExec.mergeCells(filaActual, 1, filaActual, 9);
                    const tProd = wsExec.getCell(filaActual, 1);
                    tProd.value = '2. RESUMEN PRODUCTIVO (EXCEL SEMANAL SÁB–VIE · EXCLUYE GALPONES EN LIMPIEZA Y G18 SIN MÉTRICAS)';
                    tProd.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: C_SLATE_DARK } };
                    wsExec.getRow(filaActual).height = 22;
                    filaActual++;

                    estilizarHeaderTabla(wsExec, filaActual, [
                        'Galpones en Postura', 'Población Activa', '% Postura Ponderada', '% Postura Estándar',
                        'Diferencial (pp)', 'Producción (Javas/día)', 'Peso Huevo Prom. (g)',
                        'Agua Prom. (ml/ave)', 'Mortalidad Semanal (%)'
                    ], C_ORANGE);
                    filaActual++;

                    const pReal = pond('postSem');
                    const pStd = pond('postStd');
                    const difP = (pReal !== null && pStd !== null) ? Number((pReal - pStd).toFixed(2)) : null;
                    const pHuevo = pond('pesoHuevoReal');
                    const pAgua = pond('aguaMl');
                    const mortPct = totAves > 0 ? Number(((totMuertos / (totAves + totMuertos)) * 100).toFixed(2)) : null;

                    const rKpiProd = wsExec.getRow(filaActual);
                    rKpiProd.height = 24;
                    [
                        activas.length,
                        totAves,
                        pReal !== null ? Number(pReal.toFixed(2)) : null,
                        pStd !== null ? Number(pStd.toFixed(2)) : null,
                        difP,
                        Math.round(totJavas),
                        pHuevo !== null ? Number(pHuevo.toFixed(2)) : null,
                        pAgua !== null ? Math.round(pAgua) : null,
                        mortPct
                    ].forEach((v, idx) => {
                        const c = rKpiProd.getCell(idx + 1);
                        c.value = v !== null ? v : '—';
                        c.font = { name: 'Calibri', size: 11, bold: true, color: { argb: C_SLATE_DARK } };
                        c.alignment = { vertical: 'middle', horizontal: 'center' };
                        c.border = bordeFino;
                        if (idx === 1 && typeof v === 'number') c.numFmt = '#,##0';
                        if ([2, 3, 8].includes(idx) && typeof v === 'number') c.numFmt = '0.00"%"';
                        if (idx === 4 && typeof v === 'number') c.numFmt = '+0.00;-0.00;0.00';
                        if (idx === 5 && typeof v === 'number') c.numFmt = '#,##0';
                        if (idx === 6 && typeof v === 'number') c.numFmt = '0.00';
                    });
                    filaActual += 2;
                }

                wsExec.mergeCells(filaActual, 1, filaActual, 9);
                const tZona = wsExec.getCell(filaActual, 1);
                tZona.value = '3. COMPARATIVA CONSOLIDADA POR ZONA OPERATIVA';
                tZona.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: C_SLATE_DARK } };
                wsExec.getRow(filaActual).height = 22;
                filaActual++;

                estilizarHeaderTabla(wsExec, filaActual, [
                    'Zona', 'Rango Galpones', 'Temp. Prom. (°C)', 'Temp. Máx. (°C)',
                    'Humedad Prom. (%)', 'Aves Activas', '% Postura Pond.',
                    'Javas / día', 'Alertas Críticas'
                ], C_SLATE_DARK);
                filaActual++;

                ['Arias', 'Castillo'].forEach(zona => {
                    const regsZ = filtrados.filter(r => r.encargado === zona);
                    const tZ = regsZ.map(r => sensTemp(r)).filter(v => v !== null);
                    const hZ = regsZ.map(r => r.hum).filter(v => v !== null);
                    const critZ = regsZ.filter(r => sensTemp(r) !== null && sensTemp(r) >= UMBRAL_TEMP_CRIT).length;

                    let avesZ = '—', postZ = '—', javasZ = '—';
                    if (hayProd) {
                        const ultimaSemObj = semFiltro === 'todas'
                            ? PRODUCCION_DATA.semanas[PRODUCCION_DATA.semanas.length - 1]
                            : (PRODUCCION_DATA.semanas.find(s => s.claveSem === semFiltro) || PRODUCCION_DATA.semanas[PRODUCCION_DATA.semanas.length - 1]);
                        const ultimaClaveSem = obtenerClaveSem(ultimaSemObj);
                        const fZ = filasCruce.filter(f => f.claveSem === ultimaClaveSem && f.zona === zona && f.avesActual > 0);
                        const sumAves = fZ.reduce((a, b) => a + b.avesActual, 0);
                        const sumJavas = fZ.reduce((a, b) => a + b.javasDiarias, 0);
                        let sP = 0, wP = 0;
                        fZ.forEach(f => { if (f.postSem !== null) { sP += f.postSem * f.avesActual; wP += f.avesActual; } });
                        avesZ = sumAves;
                        postZ = wP > 0 ? Number((sP / wP).toFixed(2)) : '—';
                        javasZ = Math.round(sumJavas);
                    }

                    const row = wsExec.getRow(filaActual++);
                    row.height = 21;
                    [
                        `Zona ${zona}`,
                        zona === 'Arias' ? 'G01 – G09' : 'G10 – G18 (G18 sin métricas)',
                        avg(tZ),
                        tZ.length ? Math.max(...tZ) : null,
                        hZ.length ? Math.round(avg(hZ)) : null,
                        avesZ,
                        postZ,
                        javasZ,
                        critZ
                    ].forEach((val, cIdx) => {
                        const cell = row.getCell(cIdx + 1);
                        cell.value = val !== null ? val : '—';
                        cell.font = { name: 'Calibri', size: 10, bold: cIdx === 0, color: { argb: C_SLATE_DARK } };
                        cell.alignment = { vertical: 'middle', horizontal: cIdx <= 1 ? 'left' : 'center', indent: cIdx <= 1 ? 1 : 0 };
                        cell.border = bordeFino;
                        if ([2, 3].includes(cIdx) && typeof val === 'number') cell.numFmt = '0.0';
                        if (cIdx === 4 && typeof val === 'number') cell.numFmt = '0"%"';
                        if ([5, 7].includes(cIdx) && typeof val === 'number') cell.numFmt = '#,##0';
                        if (cIdx === 6 && typeof val === 'number') cell.numFmt = '0.00"%"';
                    });
                });

                wsExec.columns = [
                    { width: 20 }, { width: 24 }, { width: 18 }, { width: 18 }, { width: 18 },
                    { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }
                ];

                const filaImg = filaActual + 1;
                const crearCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

                const cLine1 = crearCanvas(640, 310);
                const tiemposU = Array.from(new Set(filtrados.map(r => `${r.fecha} ${r.hora.slice(0, 5)}`))).sort();
                const chL1 = new Chart(cLine1.getContext('2d'), {
                    type: 'line',
                    data: {
                        labels: formatearEjeTiempo(tiemposU),
                        datasets: [
                            {
                                label: 'Temp. Interior Prom. (°C)',
                                data: tiemposU.map(t => {
                                    const vals = filtrados.filter(r => `${r.fecha} ${r.hora.slice(0, 5)}` === t && r.temp !== null).map(r => r.temp);
                                    return vals.length ? Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1)) : null;
                                }),
                                borderColor: '#EA580C',
                                borderWidth: 2.2,
                                tension: 0.3,
                                pointRadius: 0,
                                spanGaps: true
                            },
                            {
                                label: 'Temp. Exterior Prom. (°C)',
                                data: tiemposU.map(t => {
                                    const vals = filtrados.filter(r => `${r.fecha} ${r.hora.slice(0, 5)}` === t && r.ext !== null).map(r => r.ext);
                                    return vals.length ? Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1)) : null;
                                }),
                                borderColor: '#64748B',
                                borderDash: [4, 4],
                                borderWidth: 1.8,
                                tension: 0.3,
                                pointRadius: 0,
                                spanGaps: true
                            }
                        ]
                    },
                    options: {
                        responsive: false,
                        animation: false,
                        plugins: {
                            title: { display: true, text: 'Evolución Térmica Interior vs. Exterior (°C)', color: '#0F172A', font: { size: 12, weight: 'bold' } },
                            legend: { position: 'bottom', labels: { color: '#334155', font: { size: 10 } } }
                        },
                        scales: {
                            x: { ticks: { color: '#334155', maxTicksLimit: 8, font: { size: 9 } }, grid: { display: false } },
                            y: { suggestedMin: 18, suggestedMax: 32, ticks: { color: '#334155', font: { size: 9 } } }
                        }
                    }
                });

                const img1 = wb.addImage({ base64: cLine1.toDataURL('image/png'), extension: 'png' });
                wsExec.addImage(img1, { tl: { col: 0, row: filaImg }, ext: { width: 520, height: 250 } });
                chL1.destroy();

                if (hayProd) {
                    const ultimaSemObj = semFiltro === 'todas'
                        ? PRODUCCION_DATA.semanas[PRODUCCION_DATA.semanas.length - 1]
                        : (PRODUCCION_DATA.semanas.find(s => s.claveSem === semFiltro) || PRODUCCION_DATA.semanas[PRODUCCION_DATA.semanas.length - 1]);
                    const ultimaClaveSem = obtenerClaveSem(ultimaSemObj);
                    const fUlt = filasCruce.filter(f => f.claveSem === ultimaClaveSem);
                    const cLine2 = crearCanvas(640, 310);
                    const chL2 = new Chart(cLine2.getContext('2d'), {
                        type: 'line',
                        data: {
                            labels: fUlt.map(f => f.galpon.replace('Galpón ', 'G')),
                            datasets: [
                                {
                                    label: '% Postura Real',
                                    data: fUlt.map(f => f.postSem !== null ? Number(f.postSem.toFixed(1)) : null),
                                    borderColor: '#EA580C',
                                    borderWidth: 2.2,
                                    tension: 0.3,
                                    pointRadius: 3,
                                    spanGaps: true
                                },
                                {
                                    label: '% Postura Estándar',
                                    data: fUlt.map(f => (f.avesActual > 0 && f.postStd !== null) ? Number(f.postStd.toFixed(1)) : null),
                                    borderColor: '#16A34A',
                                    borderDash: [4, 4],
                                    borderWidth: 1.8,
                                    tension: 0.3,
                                    pointRadius: 2,
                                    spanGaps: true
                                }
                            ]
                        },
                        options: {
                            responsive: false,
                            animation: false,
                            plugins: {
                                title: { display: true, text: '% Postura Real vs. Estándar por Galpón', color: '#0F172A', font: { size: 12, weight: 'bold' } },
                                legend: { position: 'bottom', labels: { color: '#334155', font: { size: 10 } } }
                            },
                            scales: {
                                x: { ticks: { color: '#334155', font: { size: 9 } }, grid: { display: false } },
                                y: { suggestedMin: 50, suggestedMax: 100, ticks: { color: '#334155', font: { size: 9 } } }
                            }
                        }
                    });
                    const img2 = wb.addImage({ base64: cLine2.toDataURL('image/png'), extension: 'png' });
                    wsExec.addImage(img2, { tl: { col: 4.5, row: filaImg }, ext: { width: 520, height: 250 } });
                    chL2.destroy();
                }

                if (hayProd) {
                    const wsCruce = wb.addWorksheet('Cruce Clima x Prod', { views: [{ state: 'frozen', ySplit: 4 }] });
                    aplicarBanner(wsCruce, 'MATRIZ INTEGRADA CLIMA × PRODUCCIÓN (SEMANA OPERATIVA SÁB–VIE)', subInfo, 17);
                    estilizarHeaderTabla(wsCruce, 4, [
                        'Semana', 'Rango (Sáb–Vie)', 'Zona', 'Galpón', 'Estado', 'Línea',
                        'Aves Actual', '% Postura', '% Std', 'Dif. (pp)', 'Javas/día',
                        'Agua (ml)', 'Temp. Prom (°C)', 'Temp. Máx (°C)', 'Hum. Prom (%)',
                        'Hrs Calor ≥28°C', 'Hrs Calor ≥26.5°C'
                    ], C_SLATE_DARK);

                    filasCruce.forEach((f, idx) => {
                        const row = wsCruce.getRow(5 + idx);
                        row.height = 20;
                        const vals = [
                            f.etiquetaSem, f.textoRango, f.zona, f.galpon, '', f.linea,
                            f.avesActual,
                            f.postSem !== null ? Number(f.postSem.toFixed(2)) : null,
                            f.postStd !== null ? Number(f.postStd.toFixed(2)) : null,
                            f.difPost !== null ? Number(f.difPost.toFixed(2)) : null,
                            f.avesActual > 0 ? Math.round(f.javasDiarias) : null,
                            f.aguaMl !== null ? Math.round(f.aguaMl) : null,
                            f.tempProm !== null ? Number(f.tempProm.toFixed(1)) : null,
                            f.tempMax !== null ? Number(f.tempMax.toFixed(1)) : null,
                            f.humProm !== null ? Math.round(f.humProm) : null,
                            f.horasMonitoreadas > 0 ? f.horasCrit : null,
                            f.horasMonitoreadas > 0 ? f.horasPrev : null
                        ];
                        vals.forEach((v, cIdx) => {
                            const c = row.getCell(cIdx + 1);
                            c.value = v !== null ? v : '—';
                            c.border = bordeFino;
                            c.font = { name: 'Calibri', size: 10, color: { argb: C_SLATE_DARK } };
                            if (idx % 2 === 1) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C_ZEBRA } };
                            c.alignment = { vertical: 'middle', horizontal: 'center' };

                            if (cIdx === 4) {
                                let estadoExcel = f.estadoOperativo;
                                const sinClima = !f.horasMonitoreadas || f.horasMonitoreadas <= 0;
                                const sinAves = !f.avesActual || f.avesActual <= 0;
                                const estadosFijos = ['critico', 'preventivo', 'limpieza', 'venta', 'sin_metricas', 'sin_enlace'];
                                if (!estadosFijos.includes(estadoExcel)) {
                                    if (sinClima && sinAves) estadoExcel = 'sin_dato';
                                    else if (sinAves) estadoExcel = 'optimo_sin_prod';
                                }
                                aplicarBadgeEstado(c, estadoExcel);
                            }
                            if (cIdx === 6 && typeof v === 'number') c.numFmt = '#,##0';
                            if ([7, 8].includes(cIdx) && typeof v === 'number') c.numFmt = '0.00';
                            if (cIdx === 9 && typeof v === 'number') c.numFmt = '+0.00;-0.00;0.00';
                            if ([10, 11, 14, 15, 16].includes(cIdx) && typeof v === 'number') c.numFmt = '#,##0';
                            if ([12, 13].includes(cIdx) && typeof v === 'number') c.numFmt = '0.0';
                        });
                    });

                    wsCruce.autoFilter = { from: 'A4', to: `Q${4 + filasCruce.length}` };
                    wsCruce.columns = [
                        { width: 10 }, { width: 20 }, { width: 11 }, { width: 13 }, { width: 16 },
                        { width: 16 }, { width: 13 }, { width: 12 }, { width: 11 }, { width: 11 },
                        { width: 12 }, { width: 12 }, { width: 15 }, { width: 15 }, { width: 14 },
                        { width: 13 }, { width: 15 }
                    ];
                }

                const wsDiario = wb.addWorksheet('Consolidado Diario Clima', { views: [{ state: 'frozen', ySplit: 4 }] });
                aplicarBanner(wsDiario, 'CONSOLIDADO DIARIO DE CLIMA POR GALPÓN', subInfo, 7);
                estilizarHeaderTabla(wsDiario, 4, [
                    'Fecha', 'Zona', 'Galpón',
                    'Temp. Mín (°C)', 'Temp. Máx (°C)',
                    'Humedad Mín (%)', 'Humedad Máx (%)'
                ], C_BLUE_DARK);

                const gruposDiarios = {};
                filtrados.forEach(r => {
                    const key = `${r.fecha}|${r.galpon}`;
                    if (!gruposDiarios[key]) {
                        gruposDiarios[key] = { fecha: r.fecha, zona: r.encargado, galpon: r.galpon, temps: [], hums: [] };
                    }
                    if (r.temp !== null) gruposDiarios[key].temps.push(r.temp);
                    if (r.hum !== null) gruposDiarios[key].hums.push(r.hum);
                });

                const listaDiaria = Object.values(gruposDiarios).sort(
                    (a, b) => a.fecha.localeCompare(b.fecha) || obtenerNumGalpon(a.galpon) - obtenerNumGalpon(b.galpon)
                );

                listaDiaria.forEach((g, idx) => {
                    const row = wsDiario.getRow(5 + idx);
                    row.height = 20;
                    const tMin = g.temps.length ? Math.min(...g.temps) : null;
                    const tMax = g.temps.length ? Math.max(...g.temps) : null;
                    const hMin = g.hums.length ? Math.round(Math.min(...g.hums)) : null;
                    const hMax = g.hums.length ? Math.round(Math.max(...g.hums)) : null;

                    [g.fecha, g.zona, g.galpon, tMin, tMax, hMin, hMax].forEach((v, cIdx) => {
                        const c = row.getCell(cIdx + 1);
                        c.value = v !== null ? v : '—';
                        c.border = bordeFino;
                        c.font = { name: 'Calibri', size: 10, color: { argb: C_SLATE_DARK } };
                        if (idx % 2 === 1) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C_ZEBRA } };
                        c.alignment = { vertical: 'middle', horizontal: 'center' };
                        if ([3, 4].includes(cIdx) && typeof v === 'number') c.numFmt = '0.0';
                        else if ([5, 6].includes(cIdx) && typeof v === 'number') c.numFmt = '0';
                    });
                });

                wsDiario.autoFilter = { from: 'A4', to: `G${4 + listaDiaria.length}` };
                wsDiario.columns = [
                    { width: 13 }, { width: 11 }, { width: 13 },
                    { width: 16 }, { width: 16 }, { width: 16 }, { width: 16 }
                ];

                const wsAlert = wb.addWorksheet('Alertas Climáticas', { views: [{ state: 'frozen', ySplit: 4 }] });
                const incidencias = filtrados
                    .filter(r => nivelPorSensacion(sensTemp(r)) !== 'normal')
                    .sort((a, b) => {
                        const sevA = nivelPorSensacion(sensTemp(a)) === 'critico' ? 2 : 1;
                        const sevB = nivelPorSensacion(sensTemp(b)) === 'critico' ? 2 : 1;
                        return sevB - sevA || b.fecha.localeCompare(a.fecha) || b.hora.localeCompare(a.hora);
                    });

                aplicarBanner(wsAlert, `BITÁCORA DE ALERTAS CLIMÁTICAS (${incidencias.length} EVENTOS)`, subInfo, 10);
                estilizarHeaderTabla(wsAlert, 4, [
                    'Severidad', 'Fecha', 'Hora', 'Zona', 'Galpón',
                    'Sensación (°C)', 'Temp. Interior (°C)', 'Temp. Exterior (°C)', 'Humedad (%)', 'Motivo de Alerta'
                ], C_ORANGE);

                if (!incidencias.length) {
                    wsAlert.mergeCells(5, 1, 5, 10);
                    const cOk = wsAlert.getCell(5, 1);
                    cOk.value = `Sin incidencias climáticas en el período seleccionado (< ${UMBRAL_TEMP_PREV}°C y ≤ ${UMBRAL_HUM_PREV}%).`;
                    cOk.font = { name: 'Calibri', size: 10.5, italic: true, color: { argb: C_GREEN_TXT } };
                    cOk.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: C_GREEN_BG } };
                    cOk.alignment = { vertical: 'middle', horizontal: 'center' };
                    wsAlert.getRow(5).height = 26;
                } else {
                    incidencias.forEach((r, idx) => {
                        const row = wsAlert.getRow(5 + idx);
                        row.height = 20;
                        const sVal = sensTemp(r);
                        const nivel = nivelPorSensacion(sVal);
                        const motivos = [];
                        if (sVal !== null && sVal >= UMBRAL_TEMP_CRIT) motivos.push(`Sens. crítica (${sVal.toFixed(1)}°C ≥ ${UMBRAL_TEMP_CRIT.toFixed(1)}°C)`);
                        else if (sVal !== null && sVal >= UMBRAL_TEMP_PREV) motivos.push(`Sens. preventiva (${sVal.toFixed(1)}°C ≥ ${UMBRAL_TEMP_PREV.toFixed(1)}°C)`);
                        if (r.hum !== null && r.hum > UMBRAL_HUM_CRIT) motivos.push(`Humedad crítica (${r.hum}% > ${UMBRAL_HUM_CRIT}%)`);
                        else if (r.hum !== null && r.hum > UMBRAL_HUM_PREV) motivos.push(`Humedad preventiva (${r.hum}% > ${UMBRAL_HUM_PREV}%)`);

                        ['', r.fecha, r.hora.slice(0, 5), r.encargado, r.galpon, sVal, r.temp, r.ext, r.hum, motivos.join(' · ')].forEach((v, cIdx) => {
                            const c = row.getCell(cIdx + 1);
                            c.value = v !== null ? v : '—';
                            c.border = bordeFino;
                            c.font = { name: 'Calibri', size: 10, color: { argb: C_SLATE_DARK } };
                            c.alignment = { vertical: 'middle', horizontal: cIdx === 9 ? 'left' : 'center', indent: cIdx === 9 ? 1 : 0 };
                            if (cIdx === 0) aplicarBadgeEstado(c, nivel);
                            if ([5, 6, 7].includes(cIdx) && typeof v === 'number') c.numFmt = '0.0';
                            if (cIdx === 8 && typeof v === 'number') c.numFmt = '0';
                        });
                    });
                    wsAlert.autoFilter = { from: 'A4', to: `J${4 + incidencias.length}` };
                }

                wsAlert.columns = [
                    { width: 16 }, { width: 13 }, { width: 9 }, { width: 11 }, { width: 13 },
                    { width: 16 }, { width: 18 }, { width: 18 }, { width: 14 }, { width: 42 }
                ];

                const buffer = await wb.xlsx.writeBuffer();
                const blob = new Blob([buffer], {
                    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
                });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                const sufijo = objSem ? (objSem.claveSem || objSem.etiqueta.replace(/\s+/g, '')) : (diaFiltro !== 'todos' ? diaFiltro : (mesFiltro !== 'todos' ? mesFiltro : 'Consolidado'));
                a.href = url;
                a.download = `Reporte_Mamay_${sufijo}.xlsx`;
                document.body.appendChild(a);
                a.click();
                document.body.removeChild(a);
                URL.revokeObjectURL(url);
            } catch (err) {
                console.error('Error generando Excel:', err);
                alert('Ocurrió un error al generar el archivo Excel.');
            } finally {
                if (btn) {
                    btn.disabled = false;
                    btn.innerHTML = textoOriginal;
                }
            }
        }

        window.addEventListener('keydown', e => {
            if (e.key === 'Escape' && galponModalActual) cerrarModal();
            if (e.key === 'ArrowLeft' && galponModalActual) navegarModal(-1);
            if (e.key === 'ArrowRight' && galponModalActual) navegarModal(1);
        });

        window.addEventListener('DOMContentLoaded', cargarDatos);
