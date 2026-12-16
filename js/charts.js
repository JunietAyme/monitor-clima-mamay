// MAMAY_MAYUSCULAS_CANVAS
if (typeof CanvasRenderingContext2D !== 'undefined') {
    const protoCanvasMamay = CanvasRenderingContext2D.prototype;
    for (const metodoTexto of ['fillText', 'strokeText']) {
        const originalTexto = protoCanvasMamay[metodoTexto];
        if (typeof originalTexto === 'function' && !originalTexto.__mamayMayusculas) {
            const textoMayusculas = function(texto, ...args) {
                const valor = typeof texto === 'string' ? texto.toLocaleUpperCase('es-PE') : texto;
                return originalTexto.call(this, valor, ...args);
            };
            textoMayusculas.__mamayMayusculas = true;
            protoCanvasMamay[metodoTexto] = textoMayusculas;
        }
    }
}

function getChartBaseOptions(minY, maxY, rawLabels, mostrarLeyenda = true) {
            const isDark = document.documentElement.classList.contains('dark');
            const gridColor = isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.05)';
            const tickColor = '#8E8E93';

            return {
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: {
                        display: mostrarLeyenda,
                        position: 'bottom',
                        labels: {
                            color: tickColor,
                            usePointStyle: true,
                            pointStyle: 'circle',
                            boxWidth: 6,
                            padding: 12,
                            font: { size: 11, family: '-apple-system, BlinkMacSystemFont, Inter, sans-serif' }
                        }
                    },
                    tooltip: {
                        backgroundColor: isDark ? 'rgba(28, 28, 30, 0.94)' : 'rgba(255, 255, 255, 0.96)',
                        titleColor: isDark ? '#FFFFFF' : '#18181B',
                        bodyColor: isDark ? '#E4E4E7' : '#3F3F46',
                        borderColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)',
                        borderWidth: 1,
                        cornerRadius: 12,
                        padding: 10,
                        boxPadding: 4,
                        usePointStyle: true,
                        callbacks: {
                            title(items) {
                                const idx = items[0]?.dataIndex ?? 0;
                                return rawLabels && rawLabels[idx] ? rawLabels[idx] : items[0]?.label;
                            }
                        }
                    }
                },
                scales: {
                    x: {
                        grid: { display: false },
                        border: { display: false },
                        ticks: { color: tickColor, maxTicksLimit: 10, font: { size: 10 } }
                    },
                    y: {
                        grid: { color: gridColor },
                        border: { display: false },
                        ticks: { color: tickColor, font: { size: 10 } },
                        suggestedMin: minY,
                        suggestedMax: maxY
                    }
                }
            };
        }

        function crearPluginUmbrales(valorPrev, valorCrit) {
            return {
                id: 'umbralesApple',
                afterDraw(chart) {
                    const { ctx, chartArea: { left, right, top, bottom }, scales: { y } } = chart;
                    const lineas = [
                        { val: valorPrev, color: 'rgba(255, 159, 10, 0.45)' },
                        { val: valorCrit, color: 'rgba(255, 69, 58, 0.6)' }
                    ];
                    lineas.forEach(l => {
                        const yPos = y.getPixelForValue(l.val);
                        if (yPos >= top && yPos <= bottom) {
                            ctx.save();
                            ctx.beginPath();
                            ctx.moveTo(left, yPos);
                            ctx.lineTo(right, yPos);
                            ctx.lineWidth = 1;
                            ctx.strokeStyle = l.color;
                            ctx.setLineDash([4, 4]);
                            ctx.stroke();
                            ctx.restore();
                        }
                    });
                }
            };
        }

        function renderizarGraficos(filtrados, seleccionados) {
            const ctxTemp = document.getElementById('chartTemp').getContext('2d');
            const ctxHum = document.getElementById('chartHum').getContext('2d');
            if (chartTempInstance) chartTempInstance.destroy();
            if (chartHumInstance) chartHumInstance.destroy();

            if (tipoGraficoActual === 'barras') {
                const labels = seleccionados.map(g => g.replace('Galpón ', 'G'));
                const ultimosTemp = seleccionados.map(g => {
                    const arr = filtrados.filter(r => r.galpon === g && r.temp !== null);
                    return arr.length ? arr[arr.length - 1].temp : null;
                });
                const ultimosExt = seleccionados.map(g => {
                    const arr = filtrados.filter(r => r.galpon === g && r.ext !== null);
                    return arr.length ? arr[arr.length - 1].ext : null;
                });
                const ultimosHum = seleccionados.map(g => {
                    const arr = filtrados.filter(r => r.galpon === g && r.hum !== null);
                    return arr.length ? arr[arr.length - 1].hum : null;
                });

                chartTempInstance = new Chart(ctxTemp, {
                    type: 'bar',
                    data: {
                        labels,
                        datasets: [
                            {
                                label: 'Interior (°C)',
                                data: ultimosTemp,
                                backgroundColor: ultimosTemp.map(v => {
                                    if (v === null) return '#8E8E93';
                                    if (v >= UMBRAL_TEMP_CRIT) return '#FF453A';
                                    if (v > UMBRAL_TEMP_PREV) return '#FF9F0A';
                                    return '#30D158';
                                }),
                                borderRadius: 6,
                                maxBarThickness: 22
                            },
                            {
                                label: 'Exterior (°C)',
                                data: ultimosExt,
                                backgroundColor: 'rgba(142, 142, 147, 0.35)',
                                borderRadius: 6,
                                maxBarThickness: 16
                            }
                        ]
                    },
                    options: getChartBaseOptions(18, 32, seleccionados, true),
                    plugins: [crearPluginUmbrales(UMBRAL_TEMP_PREV, UMBRAL_TEMP_CRIT)]
                });

                chartHumInstance = new Chart(ctxHum, {
                    type: 'bar',
                    data: {
                        labels,
                        datasets: [{
                            label: 'Humedad (%)',
                            data: ultimosHum,
                            backgroundColor: ultimosHum.map(v => {
                                if (v === null) return '#8E8E93';
                                if (v > UMBRAL_HUM_CRIT) return '#FF453A';
                                if (v > UMBRAL_HUM_PREV) return '#FF9F0A';
                                return '#0A84FF';
                            }),
                            borderRadius: 6,
                            maxBarThickness: 24
                        }]
                    },
                    options: getChartBaseOptions(50, 95, seleccionados, false),
                    plugins: [crearPluginUmbrales(UMBRAL_HUM_PREV, UMBRAL_HUM_CRIT)]
                });
                return;
            }

            const tiemposSet = new Set();
            const idxGalponTiempo = new Map();
            const idxPorTiempo = new Map();

            filtrados.forEach(r => {
                const tKey = `${r.fecha} ${r.hora.slice(0, 5)}`;
                tiemposSet.add(tKey);
                idxGalponTiempo.set(`${r.galpon}|${tKey}`, r);
                let bucket = idxPorTiempo.get(tKey);
                if (!bucket) {
                    bucket = { exts: [], temps: [], hums: [] };
                    idxPorTiempo.set(tKey, bucket);
                }
                if (r.ext !== null) bucket.exts.push(r.ext);
                const sB = sensTemp(r); if (sB !== null) bucket.temps.push(sB);
                if (r.hum !== null) bucket.hums.push(r.hum);
            });

            const rawLabels = Array.from(tiemposSet).sort();
            const labels = formatearEjeTiempo(rawLabels);

            const serieExterior = rawLabels.map(t => {
                const vals = idxPorTiempo.get(t)?.exts || [];
                if (!vals.length) return null;
                return Number((vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1));
            });

            if (tipoGraficoActual === 'banda') {
                const calcStats = campo => rawLabels.map(t => {
                    const b = idxPorTiempo.get(t);
                    const vals = b ? (campo === 'temp' ? b.temps : b.hums) : [];
                    if (!vals.length) return { min: null, avg: null, max: null };
                    const sum = vals.reduce((a, b) => a + b, 0);
                    return {
                        min: Math.min(...vals),
                        avg: Number((sum / vals.length).toFixed(1)),
                        max: Math.max(...vals)
                    };
                });

                const statsT = calcStats('temp');
                const statsH = calcStats('hum');

                chartTempInstance = new Chart(ctxTemp, {
                    type: 'line',
                    data: {
                        labels,
                        datasets: [
                            {
                                label: 'Máximo Interior',
                                data: statsT.map(s => s.max),
                                borderColor: 'rgba(255, 69, 58, 0.55)',
                                backgroundColor: 'rgba(255, 159, 10, 0.14)',
                                borderWidth: 1.2,
                                borderDash: [3, 3],
                                fill: '+2',
                                tension: 0.35,
                                pointRadius: 0,
                                spanGaps: true
                            },
                            {
                                label: 'Promedio Interior',
                                data: statsT.map(s => s.avg),
                                borderColor: '#FF9F0A',
                                backgroundColor: '#FF9F0A',
                                borderWidth: 2.5,
                                tension: 0.35,
                                pointRadius: 0,
                                pointHoverRadius: 5,
                                spanGaps: true
                            },
                            {
                                label: 'Mínimo Interior',
                                data: statsT.map(s => s.min),
                                borderColor: 'rgba(48, 209, 88, 0.55)',
                                borderWidth: 1.2,
                                borderDash: [3, 3],
                                fill: false,
                                tension: 0.35,
                                pointRadius: 0,
                                spanGaps: true
                            },
                            {
                                label: 'Exterior Ref.',
                                data: serieExterior,
                                borderColor: '#8E8E93',
                                backgroundColor: '#8E8E93',
                                borderWidth: 1.8,
                                borderDash: [5, 4],
                                tension: 0.35,
                                pointRadius: 0,
                                pointHoverRadius: 4,
                                spanGaps: true
                            }
                        ]
                    },
                    options: getChartBaseOptions(18, 32, rawLabels, true),
                    plugins: [crearPluginUmbrales(UMBRAL_TEMP_PREV, UMBRAL_TEMP_CRIT)]
                });

                chartHumInstance = new Chart(ctxHum, {
                    type: 'line',
                    data: {
                        labels,
                        datasets: [
                            {
                                label: 'Máximo',
                                data: statsH.map(s => s.max),
                                borderColor: 'rgba(255, 69, 58, 0.5)',
                                backgroundColor: 'rgba(10, 132, 255, 0.14)',
                                borderWidth: 1.2,
                                borderDash: [3, 3],
                                fill: '+2',
                                tension: 0.35,
                                pointRadius: 0,
                                spanGaps: true
                            },
                            {
                                label: 'Promedio Grupo',
                                data: statsH.map(s => s.avg),
                                borderColor: '#0A84FF',
                                backgroundColor: '#0A84FF',
                                borderWidth: 2.5,
                                tension: 0.35,
                                pointRadius: 0,
                                pointHoverRadius: 5,
                                spanGaps: true
                            },
                            {
                                label: 'Mínimo',
                                data: statsH.map(s => s.min),
                                borderColor: 'rgba(142, 142, 147, 0.5)',
                                borderWidth: 1.2,
                                borderDash: [3, 3],
                                fill: false,
                                tension: 0.35,
                                pointRadius: 0,
                                spanGaps: true
                            }
                        ]
                    },
                    options: getChartBaseOptions(55, 93, rawLabels, true),
                    plugins: [crearPluginUmbrales(UMBRAL_HUM_PREV, UMBRAL_HUM_CRIT)]
                });
                return;
            }

            const datasetsTemp = [
                {
                    label: 'Exterior',
                    data: serieExterior,
                    borderColor: '#8E8E93',
                    backgroundColor: '#8E8E93',
                    borderWidth: 1.8,
                    borderDash: [5, 4],
                    tension: 0.35,
                    pointRadius: 0,
                    pointHoverRadius: 4,
                    spanGaps: true
                }
            ];
            const datasetsHum = [];

            seleccionados.forEach((g, idx) => {
                const color = applePalette[idx % applePalette.length];
                const estilo = {
                    label: g.replace('Galpón ', 'G'),
                    borderColor: color,
                    backgroundColor: color,
                    borderWidth: 2,
                    tension: 0.35,
                    pointRadius: 0,
                    pointHoverRadius: 5,
                    spanGaps: true
                };

                datasetsTemp.push({
                    ...estilo,
                    data: rawLabels.map(t => {
                        const f = idxGalponTiempo.get(`${g}|${t}`);
                        return f ? f.temp : null;
                    })
                });

                datasetsHum.push({
                    ...estilo,
                    data: rawLabels.map(t => {
                        const f = idxGalponTiempo.get(`${g}|${t}`);
                        return f ? f.hum : null;
                    })
                });
            });

            chartTempInstance = new Chart(ctxTemp, {
                type: 'line',
                data: { labels, datasets: datasetsTemp },
                options: getChartBaseOptions(18, 32, rawLabels, true),
                plugins: [crearPluginUmbrales(UMBRAL_TEMP_PREV, UMBRAL_TEMP_CRIT)]
            });

            chartHumInstance = new Chart(ctxHum, {
                type: 'line',
                data: { labels, datasets: datasetsHum },
                options: getChartBaseOptions(55, 92, rawLabels, true),
                plugins: [crearPluginUmbrales(UMBRAL_HUM_PREV, UMBRAL_HUM_CRIT)]
            });
        }

        // --- VISTA 2: CRUCE CLIMA × PRODUCCIÓN ---
        function obtenerRegistrosCruceFiltrados(semanasOverride = null) {
            const semFiltro = document.getElementById('filtro-semana').value;
            const seleccionadosTodos = CATALOGO_GALPONES.filter(g => galponesActivos.has(g));
            const multiAnio = tieneMultiplesAniosProduccion();
            const semanasElegidas = Array.isArray(semanasOverride)
                ? semanasOverride
                : (semFiltro === 'todas'
                    ? PRODUCCION_DATA.semanas
                    : PRODUCCION_DATA.semanas.filter(s => s.claveSem === semFiltro));

            const filas = [];
            semanasElegidas.forEach(sem => {
                const claveObjetivo = obtenerClaveSem(sem);
                const etqSem = formatearEtiquetaSemana(sem, multiAnio);
                seleccionadosTodos.forEach(g => {
                    const num = obtenerNumGalpon(g);
                    const prod = PRODUCCION_DATA.consolidado.find(p => obtenerClaveSem(p) === claveObjetivo && p.numGalpon === num);
                    const regsClima = (window.REGISTROS_GLOBALES || []).filter(r =>
                        r.galpon === g && r.fecha >= sem.inicio && r.fecha <= sem.fin
                    );

                    const temps = regsClima.map(r => sensTemp(r)).filter(v => v !== null);
                    const exts = regsClima.map(r => r.ext).filter(v => v !== null);
                    const hums = regsClima.map(r => r.hum).filter(v => v !== null);
                    const alertasCrit = regsClima.filter(r => sensTemp(r) !== null && sensTemp(r) >= UMBRAL_TEMP_CRIT).length;

                    const estadoPorHora = new Map();
                    regsClima.forEach(r => {
                        if (!r.fecha || !r.hora || r.temp === null) return;
                        const tRef = sensTemp(r);
                        const nivelH = tRef >= UMBRAL_TEMP_CRIT ? 'critico' : (tRef >= UMBRAL_TEMP_PREV ? 'preventivo' : 'normal');
                        const claveH = `${r.fecha} ${r.hora.slice(0, 2)}`;
                        const prevH = estadoPorHora.get(claveH);
                        if (nivelH === 'critico' || prevH === 'critico') {
                            estadoPorHora.set(claveH, 'critico');
                        } else if (nivelH === 'preventivo' || prevH === 'preventivo') {
                            estadoPorHora.set(claveH, 'preventivo');
                        } else {
                            estadoPorHora.set(claveH, 'normal');
                        }
                    });
                    let horasCrit = 0, horasPrev = 0;
                    estadoPorHora.forEach(est => {
                        if (est === 'critico') horasCrit++;
                        else if (est === 'preventivo') horasPrev++;
                    });

                    const avg = arr => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null;

                    filas.push({
                        anio: sem.anio,
                        numSem: sem.numSem,
                        claveSem: claveObjetivo,
                        etiquetaSem: etqSem,
                        textoRango: sem.textoRango,
                        numGalpon: num,
                        galpon: g,
                        zona: num <= 9 ? 'Arias' : 'Castillo',
                        estadoOperativo: prod ? prod.estadoOperativo : (num === 18 ? 'sin_metricas' : 'sin_datos'),
                        etiquetaEstado: prod ? prod.etiquetaEstado : (num === 18 ? 'Sin métricas' : 'Sin registro'),
                        linea: prod ? prod.linea : '—',
                        fase: prod ? prod.fase : '—',
                        edadSem: prod ? prod.edadSem : null,
                        avesActual: prod ? prod.avesActual : 0,
                        postStd: prod ? prod.postStd : null,
                        postSem: prod ? prod.postSem : null,
                        difPost: prod ? prod.difPost : null,
                        muertos: prod ? prod.muertos : 0,
                        mortSemPct: prod ? prod.mortSemPct : null,
                        graSem: prod ? prod.graSem : null,
                        convReal: prod ? prod.convReal : null,
                        aguaMl: prod ? prod.aguaMl : null,
                        pesoHuevoReal: prod ? prod.pesoHuevoReal : null,
                        javasDiarias: prod ? prod.javasDiarias : 0,
                        tempProm: avg(temps),
                        tempMin: temps.length ? Math.min(...temps) : null,
                        tempMax: temps.length ? Math.max(...temps) : null,
                        extProm: avg(exts),
                        humProm: avg(hums),
                        humMax: hums.length ? Math.max(...hums) : null,
                        alertasCrit,
                        horasCrit,
                        horasPrev,
                        horasMonitoreadas: estadoPorHora.size,
                        lecturasClima: regsClima.length
                    });
                });
            });

            return filas;
        }

        function renderizarVistaCruce() {
            const empty = document.getElementById('cruce-empty-state');
            const cont = document.getElementById('cruce-contenido-activo');

            if (!PRODUCCION_DATA.semanas.length) {
                empty.classList.remove('hidden');
                cont.classList.add('hidden');
                return;
            }

            empty.classList.add('hidden');
            cont.classList.remove('hidden');

            const filas = obtenerRegistrosCruceFiltrados();
            const semFiltro = document.getElementById('filtro-semana').value;

            const multiAnio = tieneMultiplesAniosProduccion();
            const ultimaSemObj = semFiltro === 'todas'
                ? PRODUCCION_DATA.semanas[PRODUCCION_DATA.semanas.length - 1]
                : (PRODUCCION_DATA.semanas.find(s => s.claveSem === semFiltro) || PRODUCCION_DATA.semanas[PRODUCCION_DATA.semanas.length - 1]);
            const ultimaClaveSem = obtenerClaveSem(ultimaSemObj);

            const filasUltimaSem = filas.filter(f => f.claveSem === ultimaClaveSem);
            const activasProd = filasUltimaSem.filter(f => f.avesActual > 0);

            const totalAves = activasProd.reduce((acc, f) => acc + f.avesActual, 0);
            const totalJavas = activasProd.reduce((acc, f) => acc + f.javasDiarias, 0);
            const totalMuertos = activasProd.reduce((acc, f) => acc + f.muertos, 0);

            const pondProd = campo => {
                let s = 0, w = 0;
                activasProd.forEach(f => {
                    if (f[campo] !== null && f.avesActual > 0) {
                        s += f[campo] * f.avesActual;
                        w += f.avesActual;
                    }
                });
                return w > 0 ? s / w : null;
            };

            const postRealProm = pondProd('postSem');
            const postStdProm = pondProd('postStd');
            const pesoHuevoProm = pondProd('pesoHuevoReal');
            const aguaProm = pondProd('aguaMl');
            const convProm = pondProd('convReal');
            const mortPct = totalAves > 0 ? (totalMuertos / (totalAves + totalMuertos)) * 100 : null;

            document.getElementById('cruce-tag-lotes').textContent =
                `${activasProd.length} galpones en producción (${formatearEtiquetaSemana(ultimaSemObj, multiAnio)})`;
            document.getElementById('prod-kpi-aves').textContent = totalAves.toLocaleString('es-PE');
            const sinAvesTxt = filasUltimaSem.filter(f => f.avesActual <= 0).map(f => f.galpon.replace('Galpón ', 'G') + ' (' + f.etiquetaEstado.toLowerCase() + ')').join(' · ');
            document.getElementById('prod-kpi-aves-sub').textContent = sinAvesTxt || 'Todos los galpones filtrados activos';

            document.getElementById('prod-kpi-postura').textContent = postRealProm !== null ? `${postRealProm.toFixed(2)}%` : '—';
            if (postRealProm !== null && postStdProm !== null) {
                const dif = postRealProm - postStdProm;
                document.getElementById('prod-kpi-postura-sub').textContent =
                    `Std: ${postStdProm.toFixed(2)}% · Dif: ${dif >= 0 ? '+' : ''}${dif.toFixed(2)} pp`;
            } else {
                document.getElementById('prod-kpi-postura-sub').textContent = 'Sin estándar';
            }

            document.getElementById('prod-kpi-javas').textContent = `${Math.round(totalJavas).toLocaleString('es-PE')} javas/d`;
            document.getElementById('prod-kpi-huevo').textContent =
                pesoHuevoProm !== null ? `Peso huevo prom.: ${pesoHuevoProm.toFixed(2)} g` : 'Peso huevo: —';

            document.getElementById('prod-kpi-mort').textContent = mortPct !== null ? `${mortPct.toFixed(2)}%` : '—';
            document.getElementById('prod-kpi-agua').textContent =
                `Agua: ${aguaProm !== null ? Math.round(aguaProm) + ' ml' : '—'} · Conv: ${convProm !== null ? convProm.toFixed(2) : '—'}`;

            const regsClimaPer = obtenerRegistrosClimaFiltrados(true);
            const tempsC = regsClimaPer.map(r => sensTemp(r)).filter(v => v !== null);
            const extsC = regsClimaPer.map(r => r.ext).filter(v => v !== null);
            const humsC = regsClimaPer.map(r => r.hum).filter(v => v !== null);
            const critC = regsClimaPer.filter(r => sensTemp(r) !== null && sensTemp(r) >= UMBRAL_TEMP_CRIT).length;

            const promTC = tempsC.length ? tempsC.reduce((a, b) => a + b, 0) / tempsC.length : null;
            const promEC = extsC.length ? extsC.reduce((a, b) => a + b, 0) / extsC.length : null;
            const promHC = humsC.length ? humsC.reduce((a, b) => a + b, 0) / humsC.length : null;

            const filasActivasClima = filasUltimaSem.filter(f => !excluirGalponesLimpieza || f.horasMonitoreadas > 0);
            const totalHrsCritSem = filasActivasClima.reduce((acc, f) => acc + (f.horasCrit || 0), 0);
            const totalHrsPrevSem = filasActivasClima.reduce((acc, f) => acc + (f.horasPrev || 0), 0);
            const galpCalor = [...filasActivasClima]
                .filter(f => f.horasMonitoreadas > 0)
                .sort((a, b) => (b.horasCrit - a.horasCrit) || ((b.tempMax || 0) - (a.tempMax || 0)))[0];

            document.getElementById('cruce-tag-clima').textContent = `${regsClimaPer.length.toLocaleString('es-PE')} lecturas`;
            document.getElementById('cruce-kpi-temp').textContent = promTC !== null ? `${promTC.toFixed(1)}°C` : '—';
            document.getElementById('cruce-kpi-temp-rango').textContent = tempsC.length
                ? `Mín ${Math.min(...tempsC).toFixed(1)}° · Máx ${Math.max(...tempsC).toFixed(1)}°`
                : 'Sin lecturas';

            if (promTC !== null && promEC !== null) {
                const d = promTC - promEC;
                document.getElementById('cruce-kpi-delta').textContent = `${d >= 0 ? '+' : ''}${d.toFixed(1)}°C`;
                document.getElementById('cruce-kpi-ext').textContent = `Exterior prom.: ${promEC.toFixed(1)}°C`;
            } else {
                document.getElementById('cruce-kpi-delta').textContent = '—';
                document.getElementById('cruce-kpi-ext').textContent = 'Exterior prom.: —';
            }

            document.getElementById('cruce-kpi-hum').textContent = promHC !== null ? `${Math.round(promHC)}%` : '—';
            document.getElementById('cruce-kpi-hum-max').textContent = humsC.length
                ? `Máx. período: ${Math.round(Math.max(...humsC))}%`
                : 'Máx. período: —';

            document.getElementById('cruce-kpi-alertas').textContent = `${totalHrsCritSem}h ≥${UMBRAL_TEMP_CRIT}° · ${totalHrsPrevSem}h ≥${UMBRAL_TEMP_PREV}°`;
            document.getElementById('cruce-kpi-galpon-calor').textContent = galpCalor
                ? `Mayor estrés: ${galpCalor.galpon.replace('Galpón ', 'G')} (${galpCalor.horasCrit}h ≥${UMBRAL_TEMP_CRIT}° · Int. máx ${galpCalor.tempMax !== null ? galpCalor.tempMax.toFixed(1) + '°C' : '—'})`
                : 'Mayor estrés: —';

            const tbody = document.getElementById('tabla-cruce-body');
            tbody.innerHTML = '';

            filasUltimaSem.forEach(f => {
                const tr = document.createElement('tr');
                tr.className = 'hover:bg-black/[0.03] dark:hover:bg-white/[0.05] transition-colors cursor-pointer';
                tr.onclick = () => abrirModalGalpon(f.galpon);

                let badgeHtml = `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-apple-green/15 text-apple-green">Activo</span>`;
                if (f.estadoOperativo === 'limpieza') {
                    badgeHtml = `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-apple-orange/15 text-apple-orangeLight dark:text-apple-orange">En limpieza</span>`;
                } else if (f.estadoOperativo === 'sin_metricas') {
                    badgeHtml = `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-zinc-500/15 text-zinc-400">Sin métricas</span>`;
                } else if (f.estadoOperativo === 'venta') {
                    badgeHtml = `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-purple-500/15 text-purple-400">En venta</span>`;
                } else if (f.estadoOperativo === 'sin_datos' || ((!f.horasMonitoreadas || f.horasMonitoreadas <= 0) && (!f.avesActual || f.avesActual <= 0))) {
                    badgeHtml = `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-zinc-500/15 text-zinc-400">Sin datos</span>`;
                } else if (!f.avesActual || f.avesActual <= 0) {
                    badgeHtml = `<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-apple-green/15 text-apple-green">Activo (sin prod.)</span>`;
                }

                const clasePost = f.difPost !== null
                    ? (f.difPost >= 0 ? 'text-apple-green font-semibold' : (f.difPost < -5 ? 'text-apple-red font-semibold' : 'text-apple-orange font-semibold'))
                    : 'text-apple-grayText';

                const claseTMax = f.tempMax !== null && f.tempMax >= UMBRAL_TEMP_CRIT
                    ? 'text-apple-red font-bold'
                    : (f.tempMax !== null && f.tempMax > UMBRAL_TEMP_PREV ? 'text-apple-orange font-semibold' : '');

                tr.innerHTML = `
                    <td class="py-3 px-4 font-semibold" title="${escapeHtml(f.linea)} · ${escapeHtml(f.fase)}">${escapeHtml(f.galpon.replace('Galpón ', 'G'))} <span class="text-[10px] font-normal text-apple-grayText">${escapeHtml(f.zona)}</span></td>
                    <td class="py-3 px-3">${badgeHtml}</td>
                    <td class="py-3 px-3 text-right font-mono tabular-nums">${f.avesActual > 0 ? f.avesActual.toLocaleString('es-PE') : '0'}</td>
                    <td class="py-3 px-3 text-right font-mono tabular-nums ${clasePost}">${f.postSem !== null ? f.postSem.toFixed(1) + '%' : '—'}</td>
                    <td class="py-3 px-3 text-right font-mono text-apple-grayText tabular-nums">${f.postStd !== null ? f.postStd.toFixed(1) + '%' : '—'}</td>
                    <td class="py-3 px-3 text-right font-mono tabular-nums">${Number.isFinite(f.graSem) ? f.graSem.toFixed(2) : '-'}</td>
                    <td class="py-3 px-3 text-right font-mono tabular-nums">${f.mortSemPct !== null ? f.mortSemPct.toFixed(2) + '%' : '—'}</td>
                    <td class="py-3 px-3 text-right font-mono text-apple-blue tabular-nums">${f.aguaMl !== null ? Math.round(f.aguaMl) : '—'}</td>
                    <td class="py-3 px-3 text-right font-mono tabular-nums">${f.tempProm !== null ? f.tempProm.toFixed(1) + '°' : '—'}</td>
                    <td class="py-3 px-3 text-right font-mono tabular-nums ${claseTMax}">${f.tempMax !== null ? f.tempMax.toFixed(1) + '°' : '—'}</td>
                    <td class="py-3 px-3 text-right font-mono text-apple-grayText tabular-nums">${f.humProm !== null ? Math.round(f.humProm) + '%' : '—'}</td>
                `;
                tbody.appendChild(tr);
            });

            renderizarGraficosCruce(filas, filasUltimaSem);
        }

        function renderizarComparacionSemanasProduccion() {
            const lista = document.getElementById('comparador-semanas-checkboxes');
            const resumen = document.getElementById('comparador-semanas-resumen');
            const cuerpo = document.getElementById('comparador-semanas-cuerpo');
            const muertesHead = document.getElementById('comparador-muertes-head');
            const muertesBody = document.getElementById('comparador-muertes-body');
            if (!lista || !resumen || !cuerpo || !muertesHead || !muertesBody) return;
            window.__comparadorSemanalCharts = window.__comparadorSemanalCharts || {};
            Object.values(window.__comparadorSemanalCharts).forEach(chart => chart.destroy());
            window.__comparadorSemanalCharts = {};


            const semanas = [...(PRODUCCION_DATA?.semanas || [])]
                .sort((a, b) => obtenerClaveSem(a).localeCompare(obtenerClaveSem(b)));
            const controles = [...lista.querySelectorAll('input[data-compara-semana]')];
            const yaInicializado = controles.length > 0;
            const previas = new Set(controles.filter(el => el.checked).map(el => el.value));
            const seleccion = yaInicializado
                ? previas
                : new Set(semanas.slice(-2).map(s => obtenerClaveSem(s)));

            lista.innerHTML = '';
            semanas.forEach(sem => {
                const clave = obtenerClaveSem(sem);
                const etiqueta = document.createElement('label');
                etiqueta.className = 'flex items-center gap-2 rounded-xl border border-black/[0.08] dark:border-white/[0.1] px-3 py-2 text-xs cursor-pointer hover:bg-black/[0.03] dark:hover:bg-white/[0.04]';
                const check = document.createElement('input');
                check.type = 'checkbox';
                check.value = clave;
                check.dataset.comparaSemana = '1';
                check.checked = seleccion.has(clave);
                check.addEventListener('change', renderizarComparacionSemanasProduccion);
                const texto = document.createElement('span');
                texto.textContent = formatearEtiquetaSemana(sem, true);
                etiqueta.append(check, texto);
                lista.appendChild(etiqueta);
            });

            const claves = new Set([...lista.querySelectorAll('input[data-compara-semana]:checked')].map(el => el.value));
            const elegidas = semanas.filter(sem => claves.has(obtenerClaveSem(sem)));
            if (elegidas.length < 2) {
                resumen.textContent = semanas.length
                    ? 'Marca al menos dos semanas para ver sus diferencias.'
                    : 'Carga un Excel de producción para comparar semanas.';
                cuerpo.innerHTML = '<tr><td colspan="19" class="py-4 text-center text-apple-grayText">Selecciona al menos dos semanas.</td></tr>';
                muertesHead.innerHTML = '<th class="py-2 px-2">Galpón</th>';
                muertesBody.innerHTML = '<tr><td colspan="2" class="py-3 px-2 text-center text-apple-grayText">Selecciona al menos dos semanas.</td></tr>';
                return;
            }

            const lotes = PRODUCCION_DATA?.detalleLotes || [];
            const galpones = new Set(CATALOGO_GALPONES
                .filter(g => galponesActivos.has(g))
                .map(g => Number(obtenerNumGalpon(g))));
            const promedio = (sem, campo, soloPositivos = false) => {
                const valores = lotes
                    .filter(l => obtenerClaveSem(l) === obtenerClaveSem(sem)
                        && galpones.has(Number(l.numGalpon))
                        && Number(l.avesActual) > 0
                        && l[campo] !== null && l[campo] !== undefined
                        && Number.isFinite(Number(l[campo]))
                        && (!soloPositivos || Number(l[campo]) > 0))
                    .map(l => Number(l[campo]));
                return valores.length ? valores.reduce((a, b) => a + b, 0) / valores.length : null;
            };
            const gap = (real, std) => real === null || std === null ? null : real - std;
            const fmt = (v, d = 1) => v === null
                ? '?'
                : new Intl.NumberFormat('es-PE', { minimumFractionDigits: d, maximumFractionDigits: d }).format(v);

            const datos = elegidas.map(sem => ({
                sem,
                posturaReal: promedio(sem, 'postSem'),
                posturaStd: promedio(sem, 'postStd'),
                huevosReal: promedio(sem, 'huevosAveReal'),
                huevosStd: promedio(sem, 'huevosAveStd'),
                masaReal: promedio(sem, 'masaHuevoReal'),
                masaStd: promedio(sem, 'masaHuevoStd'),
                mortalidadReal: promedio(sem, 'mortAcumPct'),
                mortalidadStd: promedio(sem, 'mortStdPct'),
                pesoReal: promedio(sem, 'pesoAveReal'),
                pesoStd: promedio(sem, 'pesoAveStd'),
                conversionReal: promedio(sem, 'convReal'),
                conversionStd: promedio(sem, 'convStd', true),
                pesoHuevoReal: sem.pesoHuevoRealResumen ?? null,
                pesoHuevoStd: sem.pesoHuevoStdResumen ?? null,
                consumoAlimentoReal: sem.consumoAlimentoRealResumen ?? null,
                consumoAlimentoStd: sem.consumoAlimentoStdResumen ?? null
            }));


            const etiquetasGrafico = datos.map(d => formatearEtiquetaSemana(d.sem, true));
            const specsGraficos = [
                {
                    id: 'comparador-chart-postura',
                    real: 'posturaReal',
                    std: 'posturaStd',
                    eje: 'POSTURA (%)',
                    decimales: 1,
                    color: '#FF9F0A'
                },
                {
                    id: 'comparador-chart-huevos',
                    real: 'huevosReal',
                    std: 'huevosStd',
                    eje: 'HUEVOS POR AVE ALOJADA',
                    decimales: 1,
                    color: '#0A84FF'
                },
                {
                    id: 'comparador-chart-masa',
                    real: 'masaReal',
                    std: 'masaStd',
                    eje: 'MASA DE HUEVO (G)',
                    decimales: 2,
                    color: '#BF5AF2'
                },
                {
                    id: 'comparador-chart-mortalidad',
                    real: 'mortalidadReal',
                    std: 'mortalidadStd',
                    eje: 'MORTALIDAD SEMANAL (%)',
                    decimales: 2,
                    color: '#FF453A'
                },
                {
                    id: 'comparador-chart-peso',
                    real: 'pesoReal',
                    std: 'pesoStd',
                    eje: 'PESO DEL AVE (G)',
                    decimales: 0,
                    color: '#64D2FF'
                },
                {
                    id: 'comparador-chart-conversion',
                    real: 'conversionReal',
                    std: 'conversionStd',
                    eje: 'CONVERSIÓN ALIMENTICIA',
                    decimales: 3,
                    color: '#FFD60A'
                },
                {
                    id: 'comparador-chart-peso-huevo',
                    real: 'pesoHuevoReal',
                    std: 'pesoHuevoStd',
                    eje: 'PESO DEL HUEVO (G)',
                    decimales: 2,
                    color: '#30D158'
                },
                {
                    id: 'comparador-chart-alimento',
                    real: 'consumoAlimentoReal',
                    std: 'consumoAlimentoStd',
                    eje: 'CONSUMO DE ALIMENTO (G)',
                    decimales: 2,
                    color: '#0A84FF'
                }
            ];


            const numerosGalponesPostura = [...galpones]
                .filter(num => Number.isInteger(num) && num >= 1 && num <= 18)
                .sort((a, b) => a - b);

            const posturaPorSemanaGalpon = elegidas.map(sem => ({
                sem,
                valores: numerosGalponesPostura.map(num => {
                    const registros = lotes.filter(l =>
                        obtenerClaveSem(l) === obtenerClaveSem(sem)
                        && Number(l.numGalpon) === num
                        && Number(l.avesActual) > 0
                    );
                    const ponderado = campo => {
                        const validos = registros.filter(l =>
                            l[campo] !== null
                            && l[campo] !== undefined
                            && Number.isFinite(Number(l[campo]))
                        );
                        const pesoTotal = validos.reduce((s, l) => s + Number(l.avesActual), 0);
                        if (!pesoTotal) return null;
                        return validos.reduce(
                            (s, l) => s + Number(l[campo]) * Number(l.avesActual),
                            0
                        ) / pesoTotal;
                    };
                    return { num, real: ponderado('postSem'), std: ponderado('postStd') };
                })
            }));

            const galponesConPostura = numerosGalponesPostura.filter(num =>
                posturaPorSemanaGalpon.some(m => m.valores.some(v =>
                    v.num === num && (v.real !== null || v.std !== null)
                ))
            );

            const canvasPostura = document.getElementById('comparador-chart-postura');
            if (canvasPostura && typeof Chart !== 'undefined' && numerosGalponesPostura.length === 1) {
                const muestrasPosturaUnGalpon = posturaPorSemanaGalpon
                    .map(m => ({ sem: m.sem, valor: m.valores[0] }))
                    .filter(m => m.valor && (m.valor.real !== null || m.valor.std !== null));

                if (muestrasPosturaUnGalpon.length) {
                    window.__comparadorSemanalCharts['comparador-chart-postura'] =
                        new Chart(canvasPostura.getContext('2d'), {
                            type: 'bar',
                            data: {
                                labels: muestrasPosturaUnGalpon.map(m => 'SEM ' + String(m.sem.numSem).padStart(2, '0')),
                                datasets: [
                                    {
                                        type: 'bar', order: 10,
                                        label: 'REAL',
                                        data: muestrasPosturaUnGalpon.map(m => m.valor.real),
                                        backgroundColor: '#0A84FFB8',
                                        borderColor: '#0A84FF',
                                        borderWidth: 1,
                                        borderRadius: 7,
                                        maxBarThickness: 56,
                                    },
                                    {
                                        type: 'line', order: -10,
                                        label: 'EST\u00c1NDAR',
                                        data: muestrasPosturaUnGalpon.map(m => m.valor.std),
                                        borderColor: '#FF453A',
                                        backgroundColor: '#FF453A',
                                        borderWidth: 2.5, borderDash: [6, 4],
                                        pointRadius: 4,
                                        pointBackgroundColor: '#FFFFFF',
                                        pointBorderColor: '#FF453A',
                                        tension: 0.15,
                                        pointHoverRadius: 6,
                                        spanGaps: false,
                                    }
                                ]
                            },
                            options: {
                                responsive: true,
                                maintainAspectRatio: false,
                                interaction: { mode: 'index', intersect: false },
                                plugins: {
                                    legend: {
                                        position: 'bottom',
                                        labels: {
                                            usePointStyle: true,
                                            boxWidth: 9,
                                            padding: 16
                                        }
                                    },
                                    tooltip: {
                                        callbacks: {
                                            afterBody: items => {
                                                if (!items.length) return '';
                                                const item = items[0];
                                                const datasets = item.chart.data.datasets;
                                                const real = datasets[0].data[item.dataIndex];
                                                const std = datasets[1].data[item.dataIndex];
                                                if (real === null || std === null) return '';
                                                const dif = Number(real) - Number(std);
                                                if (!Number.isFinite(dif)) return '';
                                                return 'BRECHA: ' + (dif > 0 ? '+' : '') +
                                                    dif.toFixed(1) + ' PP';
                                            },
                                            label: ctx => `${ctx.dataset.label}: ${ctx.parsed.y === null
                                                ? 'SIN DATO' : Number(ctx.parsed.y).toFixed(1) + '%'}`
                                        }
                                    }
                                },
                                scales: {
                                    x: { grid: { display: false } },
                                    y: { beginAtZero: false, min: Math.max(0, Math.floor(Math.min(...muestrasPosturaUnGalpon.flatMap(m => [m.valor.real, m.valor.std]).filter(v => v !== null && Number.isFinite(Number(v)))) - 2)), max: Math.min(100, Math.ceil(Math.max(...muestrasPosturaUnGalpon.flatMap(m => [m.valor.real, m.valor.std]).filter(v => v !== null && Number.isFinite(Number(v)))) + 2)),
                                         title: { display: true, text: 'POSTURA (%)' } }
                                }
                            }
                        });
                }
            } else if (canvasPostura && typeof Chart !== 'undefined' && galponesConPostura.length) {
                const coloresPosturaReal = [
                    '#0A84FF', '#FF9F0A', '#BF5AF2', '#30D158',
                    '#64D2FF', '#FFD60A', '#FF375F', '#AC8E68'
                ];
                const seriesPostura = posturaPorSemanaGalpon.flatMap((m, indice) => {
                    const etiquetaSem = formatearEtiquetaSemana(m.sem, true).toLocaleUpperCase('es-PE');
                    const valorDe = (campo, num) =>
                        m.valores.find(v => v.num === num)?.[campo] ?? null;
                    const colorReal = coloresPosturaReal[indice % coloresPosturaReal.length];
                    return [
                        {
                            type: 'bar', order: 10,
                            label: `${etiquetaSem} REAL`,
                            data: galponesConPostura.map(num => valorDe('real', num)),
                            borderColor: colorReal,
                            backgroundColor: colorReal + 'B8',
                            borderWidth: 1,
                            borderRadius: 4,
                            barPercentage: 0.85,
                            categoryPercentage: 0.8
                        },
                        {
                            type: 'line', order: -10,
                            label: `${etiquetaSem} EST\u00c1NDAR`,
                            data: galponesConPostura.map(num => valorDe('std', num)),
                            borderColor: '#FF453A',
                            backgroundColor: '#FF453A',
                            borderDash: [5, 4],
                            borderWidth: 2,
                            pointRadius: 2.5,
                            tension: 0.2,
                            spanGaps: false,
                            fill: false
                        }
                    ];
                });

                window.__comparadorSemanalCharts['comparador-chart-postura'] =
                    new Chart(canvasPostura.getContext('2d'), {
                        type: 'bar',
                        data: {
                            labels: galponesConPostura.map(num => `G${String(num).padStart(2, '0')}`),
                            datasets: seriesPostura
                        },
                        options: {
                            responsive: true,
                            maintainAspectRatio: false,
                            interaction: { mode: 'index', intersect: false },
                            plugins: {
                                legend: {
                                    position: 'bottom',
                                    labels: { usePointStyle: true, boxWidth: 8, color: '#8E8E93' }
                                },
                                tooltip: {
                                    callbacks: {
                                        label: ctx => `${ctx.dataset.label}: ${ctx.parsed.y === null
                                            ? 'SIN DATO'
                                            : Number(ctx.parsed.y).toFixed(1) + '%'}`
                                    }
                                }
                            },
                            scales: {
                                x: { grid: { display: false }, ticks: { color: '#8E8E93' } },
                                y: {
                                    beginAtZero: true,
                                    suggestedMax: 100,
                                    title: { display: true, text: 'POSTURA (%)', color: '#8E8E93' },
                                    ticks: { color: '#8E8E93' }
                                }
                            }
                        }
                    });
            }

            specsGraficos.forEach(spec => {
                if (spec.id === 'comparador-chart-postura') return;
                const canvas = document.getElementById(spec.id);
                if (!canvas || typeof Chart === 'undefined') return;
                const valores = datos
                    .flatMap(d => [d[spec.real], d[spec.std]])
                    .filter(v => v !== null && v !== undefined && Number.isFinite(Number(v)))
                    .map(Number);
                const minimo = valores.length ? Math.min(...valores) : 0;
                const maximo = valores.length ? Math.max(...valores) : 1;
                const margen = Math.max((maximo - minimo) * 0.2, Math.abs(maximo) * 0.03, 0.01);
                window.__comparadorSemanalCharts[spec.id] = new Chart(canvas.getContext('2d'), {
                    plugins: [{
                        id: 'estandarSobreBarras',
                        afterDatasetsDraw(chart) {
                            chart.data.datasets.forEach((dataset, i) => {
                                if (dataset.type === 'line' && chart.isDatasetVisible(i)) {
                                    chart.getDatasetMeta(i).controller.draw();
                                }
                            });
                        }
                    }],
                    type: 'bar',
                    data: {
                        labels: datos.map(d => 'SEM ' + String(d.sem.numSem).padStart(2, '0')),
                        datasets: [
                            {
                                type: 'bar', order: 10,
                                label: 'REAL',
                                data: datos.map(d => d[spec.real]),
                                backgroundColor: spec.color + 'B8',
                                borderColor: spec.color,
                                borderWidth: 1,
                                borderRadius: 7,
                                maxBarThickness: 56
                            },
                            {
                                type: 'line', order: -10,
                                label: 'ESTÁNDAR',
                                data: datos.map(d => d[spec.std]),
                                borderColor: '#FF453A',
                                backgroundColor: '#FF453A',
                                borderDash: [6, 4],
                                borderWidth: 2.5,
                                pointRadius: 4,
                                pointHoverRadius: 6,
                                pointBackgroundColor: '#FFFFFF',
                                pointBorderColor: '#FF453A',
                                tension: 0.2,
                                spanGaps: false
                            }
                        ]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        interaction: { mode: 'index', intersect: false },
                        plugins: {
                            legend: {
                                position: 'bottom',
                                labels: { usePointStyle: true, boxWidth: 8, color: '#8E8E93' }
                            },
                            tooltip: {
                                callbacks: {
                                    afterBody: items => {
                                        if (!items.length) return '';
                                        const i = items[0].dataIndex;
                                        const d = datos[i];
                                        const real = d[spec.real];
                                        const std = d[spec.std];
                                        if (real == null || std == null) return '';
                                        const dif = Number(real) - Number(std);
                                        if (!Number.isFinite(dif)) return '';
                                        return 'BRECHA: ' + (dif > 0 ? '+' : '') +
                                            dif.toFixed(spec.decimales) +
                                            (spec.id === 'comparador-chart-mortalidad' ? ' PP' : '');
                                    },
                                    label: ctx => `${ctx.dataset.label}: ${ctx.parsed.y === null
                                        ? 'SIN DATO'
                                        : Number(ctx.parsed.y).toFixed(spec.decimales)}`
                                }
                            }
                        },
                        scales: {
                            x: { grid: { display: false }, ticks: { color: '#8E8E93' } },
                            y: {
                                beginAtZero: false,
                                min: Math.max(0, minimo - margen),
                                max: spec.id === 'comparador-chart-postura' || spec.id === 'comparador-chart-mortalidad'
                                    ? Math.min(100, maximo + margen) : maximo + margen,
                                title: { display: true, text: spec.eje, color: '#8E8E93' },
                                ticks: { color: '#8E8E93' }
                            }
                        }
                    }
                });
            });

            const primera = datos[0], ultima = datos[datos.length - 1];
            const delta = (campo, decimales, unidad) => {
                const a = primera[campo], b = ultima[campo];
                if (a === null || b === null) return 'sin datos suficientes';
                const d = b - a;
                return `${d > 0 ? '+' : ''}${fmt(d, decimales)}${unidad ? ' ' + unidad : ''}`;
            };
            resumen.textContent =
                `Cambio de ${formatearEtiquetaSemana(primera.sem, true)} a ${formatearEtiquetaSemana(ultima.sem, true)}: ` +
                `postura ${delta('posturaReal', 1, 'pp')} ? huevos/ave ${delta('huevosReal', 1, '')} ? masa ${delta('masaReal', 2, 'g')}.`;

            cuerpo.innerHTML = datos.map(d => {
                const difPostura = gap(d.posturaReal, d.posturaStd);
                const difHuevos = gap(d.huevosReal, d.huevosStd);
                const difMasa = gap(d.masaReal, d.masaStd);
                const difMortalidad = gap(d.mortalidadReal, d.mortalidadStd);
                const difPeso = gap(d.pesoReal, d.pesoStd);
                const difConversion = gap(d.conversionReal, d.conversionStd);
                return `<tr class="border-b border-black/[0.05] dark:border-white/[0.06]">
                    <td class="py-2.5 px-2 font-semibold whitespace-nowrap">${formatearEtiquetaSemana(d.sem, true)}</td>
                    <td class="py-2.5 px-2 text-right">${fmt(d.posturaReal)}%</td>
                    <td class="py-2.5 px-2 text-right">${fmt(d.posturaStd)}%</td>
                    <td class="py-2.5 px-2 text-right">${difPostura === null ? '?' : fmt(difPostura) + ' pp'}</td>
                    <td class="py-2.5 px-2 text-right">${fmt(d.huevosReal)}</td>
                    <td class="py-2.5 px-2 text-right">${fmt(d.huevosStd)}</td>
                    <td class="py-2.5 px-2 text-right">${fmt(difHuevos)}</td>
                    <td class="py-2.5 px-2 text-right">${fmt(d.masaReal, 2)}</td>
                    <td class="py-2.5 px-2 text-right">${fmt(d.masaStd, 2)}</td>
                    <td class="py-2.5 px-2 text-right">${difMasa === null ? '?' : fmt(difMasa, 2)}</td>
                    <td class="py-2.5 px-2 text-right">${fmt(d.mortalidadReal, 2)}</td>
                    <td class="py-2.5 px-2 text-right">${fmt(d.mortalidadStd, 2)}</td>
                    <td class="py-2.5 px-2 text-right">${difMortalidad === null ? '?' : fmt(difMortalidad, 2) + ' pp'}</td>
                    <td class="py-2.5 px-2 text-right">${fmt(d.pesoReal, 0)}</td>
                    <td class="py-2.5 px-2 text-right">${fmt(d.pesoStd, 0)}</td>
                    <td class="py-2.5 px-2 text-right">${difPeso === null ? '?' : fmt(difPeso, 0)}</td>
                    <td class="py-2.5 px-2 text-right">${fmt(d.conversionReal, 3)}</td>
                    <td class="py-2.5 px-2 text-right">${fmt(d.conversionStd, 3)}</td>
                    <td class="py-2.5 px-2 text-right">${difConversion === null ? '?' : fmt(difConversion, 3)}</td>
                </tr>`;
            }).join('');

            const numsGalpones = [...galpones].sort((a, b) => a - b);
            muertesHead.innerHTML =
                '<th class="py-2 px-2">Galpón</th>' +
                elegidas.map(sem => `<th class="py-2 px-3 text-right whitespace-nowrap">${formatearEtiquetaSemana(sem, true)}</th>`).join('') +
                '<th class="py-2 px-3 text-right">Total</th>';

            const muertesPorGalpon = numsGalpones.map(num => {
                const etiquetaGalpon = CATALOGO_GALPONES.find(g => Number(obtenerNumGalpon(g)) === num) || `G${String(num).padStart(2, '0')}`;
                const valores = elegidas.map(sem => {
                    const registros = lotes.filter(l =>
                        obtenerClaveSem(l) === obtenerClaveSem(sem) &&
                        Number(l.numGalpon) === num
                    );
                    if (!registros.length) return null;
                    return registros.reduce((suma, l) => {
                        const muertos = Number(l.muertos);
                        return suma + (Number.isFinite(muertos) ? muertos : 0);
                    }, 0);
                });
                const disponibles = valores.filter(v => v !== null);
                return {
                    etiquetaGalpon,
                    valores,
                    total: disponibles.length ? disponibles.reduce((a, b) => a + b, 0) : null
                };
            });

            const totalesSemana = elegidas.map((sem, indice) => {
                const disponibles = muertesPorGalpon
                    .map(g => g.valores[indice])
                    .filter(v => v !== null);
                return disponibles.length ? disponibles.reduce((a, b) => a + b, 0) : null;
            });

            muertesBody.innerHTML =
                muertesPorGalpon.map(g => `<tr class="border-b border-black/[0.05] dark:border-white/[0.06]">
                    <td class="py-2 px-2 font-medium whitespace-nowrap">${g.etiquetaGalpon}</td>
                    ${g.valores.map(v => `<td class="py-2 px-3 text-right">${v === null ? '?' : fmt(v, 0)}</td>`).join('')}
                    <td class="py-2 px-3 text-right font-semibold">${g.total === null ? '?' : fmt(g.total, 0)}</td>
                </tr>`).join('') +
                `<tr class="font-semibold bg-black/[0.03] dark:bg-white/[0.04]">
                    <td class="py-2 px-2">Total semanal</td>
                    ${totalesSemana.map(v => `<td class="py-2 px-3 text-right">${v === null ? '?' : fmt(v, 0)}</td>`).join('')}
                    <td class="py-2 px-3 text-right">${totalesSemana.some(v => v !== null) ? fmt(totalesSemana.filter(v => v !== null).reduce((a, b) => a + b, 0), 0) : '?'}</td>
                </tr>`;

        }

        function renderizarGraficosProduccionExcel() {
            const canvasHuevos = document.getElementById('chartHuevosAve');
            const canvasMasa = document.getElementById('chartMasaHuevo');
            if (!canvasHuevos || !canvasMasa) return;
            if (chartHuevosAveInst) chartHuevosAveInst.destroy();
            if (chartMasaHuevoInst) chartMasaHuevoInst.destroy();

            const semanas = PRODUCCION_DATA?.semanas || [];
            const lotes = PRODUCCION_DATA?.detalleLotes || [];
            const seleccionados = new Set(CATALOGO_GALPONES
                .filter(g => galponesActivos.has(g))
                .map(g => obtenerNumGalpon(g)));
            const labels = semanas.map(s => formatearEtiquetaSemana(s, true));
            const valoresPorSemana = campo => semanas.map(sem => lotes
                .filter(l => obtenerClaveSem(l) === obtenerClaveSem(sem)
                    && seleccionados.has(Number(l.numGalpon))
                    && Number(l.avesActual) > 0
                    && l[campo] !== null && l[campo] !== undefined
                    && Number.isFinite(Number(l[campo])))
                .map(l => Number(l[campo])));
            const promedios = valores => valores.map(xs => xs.length
                ? Number((xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(2))
                : null);

            const isDark = document.documentElement.classList.contains('dark');
            const tickColor = '#8E8E93';
            const gridColor = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.05)';
            const opciones = (tituloEje, decimales = 1) => ({
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: { position: 'bottom', labels: { color: tickColor, usePointStyle: true, pointStyle: 'circle', boxWidth: 7, padding: 14 } },
                    tooltip: { callbacks: { label: ctx => `${ctx.dataset.label}: ${ctx.parsed.y === null ? 'SIN DATO' : ctx.parsed.y.toFixed(decimales)} · ${ctx.dataset.lotesValidos?.[ctx.dataIndex] || 0} lotes` } }
                },
                scales: {
                    x: { grid: { display: false }, ticks: { color: tickColor } },
                    y: { beginAtZero: true, grid: { color: gridColor }, ticks: { color: tickColor }, title: { display: true, text: tituloEje, color: tickColor } }
                }
            });
            const serie = (label, data, color, lotesValidos, dashed = false, tipo = 'line') => ({
                type: tipo,
                label, data, lotesValidos, borderColor: color, backgroundColor: color, borderWidth: dashed ? 1.8 : 2.5,
                borderDash: dashed ? [5, 4] : [], tension: 0.25, pointRadius: 3.5, pointHoverRadius: 5,
                spanGaps: false, fill: false
            });

            const huevosStd = valoresPorSemana('huevosAveStd');
            const huevosReal = valoresPorSemana('huevosAveReal');
            const masaStd = valoresPorSemana('masaHuevoStd');
            const masaReal = valoresPorSemana('masaHuevoReal');
            chartHuevosAveInst = new Chart(canvasHuevos.getContext('2d'), {
                type: 'line', data: { labels, datasets: [
                    serie('Estándar (huevos/ave alojada)', promedios(huevosStd), '#30D158', huevosStd.map(x => x.length), true),
                    serie('Real (huevos/ave alojada)', promedios(huevosReal), '#FF9F0A', huevosReal.map(x => x.length), false, 'bar')
                ] }, options: opciones('Huevos por ave alojada', 1)
            });
            chartMasaHuevoInst = new Chart(canvasMasa.getContext('2d'), {
                type: 'line', data: { labels, datasets: [
                    serie('Masa estándar (g)', promedios(masaStd), '#30D158', masaStd.map(x => x.length), true),
                    serie('Masa real (g)', promedios(masaReal), '#0A84FF', masaReal.map(x => x.length), false, 'bar')
                ] }, options: opciones('Masa de huevo (g)', 2)
            });
            renderizarComparacionSemanasProduccion();
        }

        function renderizarGraficosCruce(filasTodasSemanas, filasSemanaActual) {
            renderizarGraficosProduccionExcel();
            const ctx1 = document.getElementById('chartCrucePostura').getContext('2d');
            const ctx2 = document.getElementById('chartCruceAgua').getContext('2d');
            if (chartCrucePosturaInst) chartCrucePosturaInst.destroy();
            if (chartCruceAguaInst) chartCruceAguaInst.destroy();

            const isDark = document.documentElement.classList.contains('dark');
            const gridColor = isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.05)';
            const tickColor = '#8E8E93';

            const baseDualOptions = (titleY1, min1, max1, titleY2, min2, max2) => ({
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: {
                            color: tickColor,
                            usePointStyle: true,
                            pointStyle: 'circle',
                            boxWidth: 6,
                            padding: 12,
                            font: { size: 11 }
                        }
                    },
                    tooltip: {
                        backgroundColor: isDark ? 'rgba(28, 28, 30, 0.94)' : 'rgba(255, 255, 255, 0.96)',
                        titleColor: isDark ? '#FFFFFF' : '#18181B',
                        bodyColor: isDark ? '#E4E4E7' : '#3F3F46',
                        borderColor: isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)',
                        borderWidth: 1,
                        cornerRadius: 12,
                        padding: 10
                    }
                },
                scales: {
                    x: { grid: { display: false }, border: { display: false }, ticks: { color: tickColor, font: { size: 10 } } },
                    y: {
                        position: 'left',
                        grid: { color: gridColor },
                        border: { display: false },
                        ticks: { color: tickColor, font: { size: 10 } },
                        ...(min1 !== null && min1 !== undefined ? { suggestedMin: min1 } : {}),
                        ...(max1 !== null && max1 !== undefined ? { suggestedMax: max1 } : {}),
                        title: { display: true, text: titleY1, color: tickColor, font: { size: 10 } }
                    },
                    y1: {
                        position: 'right',
                        grid: { drawOnChartArea: false },
                        border: { display: false },
                        ticks: { color: tickColor, font: { size: 10 } },
                        ...(min2 !== null && min2 !== undefined ? { suggestedMin: min2 } : {}),
                        ...(max2 !== null && max2 !== undefined ? { suggestedMax: max2 } : {}),
                        title: { display: true, text: titleY2, color: tickColor, font: { size: 10 } }
                    }
                }
            });

            if (modoGraficoCruce === 'galpon') {
                document.getElementById('titulo-cruce-g1').textContent = '% Postura Real vs. Estándar y Horas Críticas';
                document.getElementById('desc-cruce-g1').textContent = 'Relación entre horas de estrés crítico acumulado y rendimiento por galpón';
                document.getElementById('titulo-cruce-g2').textContent = 'Temp. Promedio y Consumo de Agua (ml/ave)';
                document.getElementById('desc-cruce-g2').textContent = 'Relación térmica e hídrica por galpón';

                const labels = filasSemanaActual.map(f => f.galpon.replace('Galpón ', 'G'));

                chartCrucePosturaInst = new Chart(ctx1, {
                    type: 'line',
                    data: {
                        labels,
                        datasets: [
                            {
                                type: 'bar',
                                label: '% Postura Real',
                                data: filasSemanaActual.map(f => f.postSem !== null ? Number(f.postSem.toFixed(2)) : null),
                                borderColor: '#FF9F0A',
                                backgroundColor: '#FF9F0A',
                                borderWidth: 2.4,
                                tension: 0.3,
                                pointRadius: 3,
                                spanGaps: true,
                                yAxisID: 'y'
                            },
                            {
                                label: '% Postura Estándar',
                                data: filasSemanaActual.map(f => (f.avesActual > 0 && f.postStd !== null) ? Number(f.postStd.toFixed(2)) : null),
                                borderColor: '#30D158',
                                backgroundColor: '#30D158',
                                borderWidth: 1.8,
                                borderDash: [4, 4],
                                tension: 0.3,
                                pointRadius: 2,
                                spanGaps: true,
                                yAxisID: 'y'
                            },
                            {
                                type: 'line',
                                label: 'Hrs Calor Severo (≥28°C)',
                                data: filasSemanaActual.map(f => f.horasMonitoreadas > 0 ? f.horasCrit : null),
                                backgroundColor: 'rgba(255, 69, 58, 0.28)',
                                borderColor: '#FF453A',
                                borderWidth: 1,
                                borderRadius: 4,
                                yAxisID: 'y1'
                            }
                        ]
                    },
                    options: baseDualOptions('Postura (%)', 50, 100, 'Horas Críticas (h)', 0, null)
                });

                chartCruceAguaInst = new Chart(ctx2, {
                    type: 'line',
                    data: {
                        labels,
                        datasets: [
                            {
                                label: 'Consumo Agua (ml/ave)',
                                data: filasSemanaActual.map(f => f.aguaMl !== null ? Math.round(f.aguaMl) : null),
                                borderColor: '#0A84FF',
                                backgroundColor: '#0A84FF',
                                borderWidth: 2.4,
                                tension: 0.3,
                                pointRadius: 3,
                                spanGaps: true,
                                yAxisID: 'y'
                            },
                            {
                                label: 'Temp. Promedio (°C)',
                                data: filasSemanaActual.map(f => f.tempProm !== null ? Number(f.tempProm.toFixed(1)) : null),
                                borderColor: '#FF9F0A',
                                backgroundColor: '#FF9F0A',
                                borderWidth: 2,
                                tension: 0.3,
                                pointRadius: 2.5,
                                spanGaps: true,
                                yAxisID: 'y1'
                            },
                            {
                                label: 'Humedad Prom. (%)',
                                data: filasSemanaActual.map(f => f.humProm !== null ? Math.round(f.humProm) : null),
                                borderColor: '#BF5AF2',
                                backgroundColor: '#BF5AF2',
                                borderWidth: 1.6,
                                borderDash: [4, 4],
                                tension: 0.3,
                                pointRadius: 2,
                                spanGaps: true,
                                yAxisID: 'y1'
                            }
                        ]
                    },
                    options: baseDualOptions('Consumo Agua (ml/ave)', null, null, 'Temp (°C) / Hum (%)', 15, 95)
                });
                return;
            }

            document.getElementById('titulo-cruce-g1').textContent = 'Evolución Semanal: % Postura Real vs. Estándar';
            document.getElementById('desc-cruce-g1').textContent = 'Tendencia operativa Sábado → Viernes según semanas cargadas';
            document.getElementById('titulo-cruce-g2').textContent = 'Evolución Semanal: Temp. Promedio y Javas/día';
            document.getElementById('desc-cruce-g2').textContent = 'Comportamiento térmico frente a volumen diario de producción';

            const sems = PRODUCCION_DATA.semanas;
            const multiAnio = tieneMultiplesAniosProduccion(sems);
            const labelsSem = sems.map(s => `${formatearEtiquetaSemana(s, multiAnio)} (${formatearFechaDiaMes(s.inicio)}–${formatearFechaDiaMes(s.fin)})`);

            const seriePostReal = [], seriePostStd = [], serieTempSem = [], serieJavasSem = [], serieHrsCritSem = [];

            sems.forEach(s => {
                const claveS = obtenerClaveSem(s);
                const sub = filasTodasSemanas.filter(f => f.claveSem === claveS && f.avesActual > 0);
                let sPR = 0, sPS = 0, w = 0, jTot = 0;
                sub.forEach(f => {
                    if (f.postSem !== null) { sPR += f.postSem * f.avesActual; w += f.avesActual; }
                    if (f.postStd !== null) { sPS += f.postStd * f.avesActual; }
                    jTot += f.javasDiarias || 0;
                });
                seriePostReal.push(w > 0 ? Number((sPR / w).toFixed(2)) : null);
                seriePostStd.push(w > 0 ? Number((sPS / w).toFixed(2)) : null);
                serieJavasSem.push(jTot > 0 ? Math.round(jTot) : null);

                const subClima = filasTodasSemanas.filter(f => f.claveSem === claveS && f.tempProm !== null);
                serieTempSem.push(subClima.length
                    ? Number((subClima.reduce((a, b) => a + b.tempProm, 0) / subClima.length).toFixed(1))
                    : null);
                serieHrsCritSem.push(subClima.length
                    ? Number((subClima.reduce((a, b) => a + (b.horasCrit || 0), 0) / subClima.length).toFixed(1))
                    : null);
            });

            chartCrucePosturaInst = new Chart(ctx1, {
                type: 'line',
                data: {
                    labels: labelsSem,
                    datasets: [
                        {
                            type: 'bar',
                            label: '% Postura Real Ponderada',
                            data: seriePostReal,
                            borderColor: '#FF9F0A',
                            backgroundColor: '#FF9F0A',
                            borderWidth: 2.5,
                            tension: 0.3,
                            pointRadius: 4,
                            yAxisID: 'y'
                        },
                        {
                            label: '% Postura Estándar',
                            data: seriePostStd,
                            borderColor: '#30D158',
                            backgroundColor: '#30D158',
                            borderWidth: 2,
                            borderDash: [4, 4],
                            tension: 0.3,
                            pointRadius: 3,
                            yAxisID: 'y'
                        },
                        {
                            label: 'Temp. Interior Prom. (°C)',
                            data: serieTempSem,
                            borderColor: '#FF453A',
                            backgroundColor: '#FF453A',
                            borderWidth: 2,
                            tension: 0.3,
                            pointRadius: 3.5,
                            yAxisID: 'y1'
                        }
                    ]
                },
                options: baseDualOptions('Postura (%)', null, null, 'Temp. Prom (°C)', 18, 28)
            });

            chartCruceAguaInst = new Chart(ctx2, {
                type: 'line',
                data: {
                    labels: labelsSem,
                    datasets: [
                        {
                            label: 'Producción Diaria (Javas/día)',
                            data: serieJavasSem,
                            borderColor: '#0A84FF',
                            backgroundColor: '#0A84FF',
                            borderWidth: 2.5,
                            tension: 0.3,
                            pointRadius: 4,
                            yAxisID: 'y'
                        },
                        {
                            type: 'bar',
                            label: 'Hrs Críticas Prom. / Galpón',
                            data: serieHrsCritSem,
                            backgroundColor: 'rgba(255, 69, 58, 0.28)',
                            borderColor: '#FF453A',
                            borderWidth: 1,
                            borderRadius: 4,
                            yAxisID: 'y1'
                        }
                    ]
                },
                options: baseDualOptions('Javas / día', null, null, 'Hrs Críticas Prom. (h)', 0, null)
            });
        }

        // --- MODAL INDIVIDUAL ---
