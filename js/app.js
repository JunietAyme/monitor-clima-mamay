function recargarDatosEnVivo() {
            const icono = document.getElementById('icono-actualizar');
            if (icono) icono.classList.add('rotate-180');

            ['script-manifest', 'script-datos-vivo'].forEach(id => {
                const prev = document.getElementById(id);
                if (prev) prev.remove();
            });

            const t = Date.now();
            const sManifest = document.createElement('script');
            sManifest.id = 'script-manifest';
            sManifest.async = false;
            sManifest.src = `${(window.location.protocol === 'file:' ? 'https://junietayme.github.io/monitor-clima-mamay/data' : 'data')}/manifest.js?t=${t}`;

            const sReciente = document.createElement('script');
            sReciente.id = 'script-datos-vivo';
            sReciente.async = false;
            sReciente.src = `${(window.location.protocol === 'file:' ? 'https://junietayme.github.io/monitor-clima-mamay/data' : 'data')}/reciente.js?t=${t}`;
            sReciente.onload = sReciente.onerror = () => {
                cargarDatos();
                setTimeout(() => { if (icono) icono.classList.remove('rotate-180'); }, 350);
            };

            document.body.appendChild(sManifest);
            document.body.appendChild(sReciente);
        }

        function cambiarTipoGrafico(tipo) {
            tipoGraficoActual = tipo;
            ['lineas', 'banda', 'barras'].forEach(t => {
                const btn = document.getElementById(`btn-chart-${t}`);
                if (!btn) return;
                if (t === tipo) {
                    btn.classList.remove('text-apple-grayText', 'font-medium');
                    btn.classList.add('bg-white', 'dark:bg-[#3A3A3C]', 'text-zinc-900', 'dark:text-white', 'shadow-sm', 'font-semibold');
                } else {
                    btn.classList.remove('bg-white', 'dark:bg-[#3A3A3C]', 'text-zinc-900', 'dark:text-white', 'shadow-sm', 'font-semibold');
                    btn.classList.add('text-apple-grayText', 'font-medium');
                }
            });

            const textos = {
                lineas: {
                    sub: 'Curvas individuales por galpón + Exterior de referencia',
                    t: 'Evolución individual vs. Exterior (°C)',
                    h: 'Evolución individual por galpón (%)'
                },
                banda: {
                    sub: 'Promedio del grupo, rango Min/Max y referencia Exterior en el tiempo',
                    t: 'Grupo interior vs. Exterior promedio (°C)',
                    h: 'Promedio y rango Min/Max (%)'
                },
                barras: {
                    sub: 'Comparativa puntual de la última lectura por galpón',
                    t: 'Última lectura por galpón (°C)',
                    h: 'Última lectura por galpón (%)'
                }
            };

            document.getElementById('subtitulo-tipo-grafico').textContent = textos[tipo].sub;
            document.getElementById('desc-chart-temp').textContent = textos[tipo].t;
            document.getElementById('desc-chart-hum').textContent = textos[tipo].h;

            aplicarFiltros();
        }

        function actualizarEstadoBotonesPreset() {
            const activosArr = Array.from(galponesActivos);
            const numsActivos = activosArr.map(obtenerNumGalpon);

            const mapa = {
                todos: activosArr.length === CATALOGO_GALPONES.length,
                Arias: activosArr.length === 9 && numsActivos.every(n => n >= 1 && n <= 9),
                Castillo: activosArr.length === 9 && numsActivos.every(n => n >= 10 && n <= 18)
            };

            Object.keys(mapa).forEach(key => {
                const btn = document.getElementById(`btn-preset-${key}`);
                if (!btn) return;
                if (mapa[key]) {
                    btn.classList.remove('text-apple-grayText', 'font-medium');
                    btn.classList.add('bg-white', 'dark:bg-[#3A3A3C]', 'text-zinc-900', 'dark:text-white', 'shadow-sm', 'font-semibold');
                } else {
                    btn.classList.remove('bg-white', 'dark:bg-[#3A3A3C]', 'text-zinc-900', 'dark:text-white', 'shadow-sm', 'font-semibold');
                    btn.classList.add('text-apple-grayText', 'font-medium');
                }
            });
        }

        function aplicarPreset(tipo) {
            galponesActivos.clear();
            if (tipo === 'todos') {
                CATALOGO_GALPONES.forEach(g => galponesActivos.add(g));
            } else if (tipo === 'Arias') {
                CATALOGO_GALPONES.forEach(g => {
                    const n = obtenerNumGalpon(g);
                    if (n >= 1 && n <= 9) galponesActivos.add(g);
                });
            } else if (tipo === 'Castillo') {
                CATALOGO_GALPONES.forEach(g => {
                    const n = obtenerNumGalpon(g);
                    if (n >= 10 && n <= 18) galponesActivos.add(g);
                });
            }
            renderPills();
            aplicarFiltros();
        }

        function poblarSelectorDias(mesSeleccionado, seleccionarUltimoDia = false) {
            if (!window.REGISTROS_GLOBALES) return;
            const selectDia = document.getElementById('filtro-dia');
            const diaPrevio = selectDia.value;

            const diasSet = new Set();
            window.REGISTROS_GLOBALES.forEach(r => {
                if (!r.fecha) return;
                if (mesSeleccionado === 'todos' || r.fecha.startsWith(mesSeleccionado)) {
                    diasSet.add(r.fecha);
                }
            });

            const diasOrdenados = Array.from(diasSet).sort().reverse();
            selectDia.innerHTML = '<option value="todos">Todos los días</option>';
            diasOrdenados.forEach((d, idx) => {
                const opt = document.createElement('option');
                opt.value = d;
                opt.textContent = idx === 0 ? `${formatearFechaCorta(d)} (Último)` : formatearFechaCorta(d);
                selectDia.appendChild(opt);
            });

            if (seleccionarUltimoDia && diasOrdenados.length > 0) {
                selectDia.value = diasOrdenados[0];
            } else if (diasSet.has(diaPrevio)) {
                selectDia.value = diaPrevio;
            }
        }

        async function alCambiarMes() {
            const mes = document.getElementById('filtro-mes').value;
            document.getElementById('filtro-semana').value = 'todas';
            actualizarEtiquetaRangoActivo();

            if (mes === 'todos') {
                await asegurarMesesDisponibles(window.MAMAY_MANIFEST?.meses || []);
            } else {
                await asegurarMesesDisponibles([mes]);
            }

            poblarSelectorDias(mes, false);
            if (typeof poblarSelectorSemanasPorMes === 'function') poblarSelectorSemanasPorMes(mes);
            aplicarFiltros();
        }

        async function cargarConfigGranja() {
            try {
                const resp = await fetch(`${window.MAMAY_DATA_BASE || (window.location.protocol === 'file:' ? 'https://junietayme.github.io/monitor-clima-mamay/' : '')}data/config_granja.json?v=${Date.now()}`, { cache: 'no-store' });
                if (!resp.ok) return;
                const cfg = await resp.json();
                const d = cfg?.umbrales?.dashboard;
                if (!d) return;
                if (typeof d.sensacion_prev === 'number') UMBRAL_TEMP_PREV = d.sensacion_prev;
                if (typeof d.sensacion_crit === 'number') UMBRAL_TEMP_CRIT = d.sensacion_crit;
                if (typeof d.hum_prev === 'number') UMBRAL_HUM_PREV = d.hum_prev;
                if (typeof d.hum_crit === 'number') UMBRAL_HUM_CRIT = d.hum_crit;
            } catch (e) {
                console.warn('Usando umbrales por defecto:', e);
            }
        }

        async function cargarDatos() {
            await cargarConfigGranja();
            const fuente = window.DATOS_MAMAY_RECIENTE || window.DATOS_MAMAY_AUTO;
            if (!fuente) {
                document.getElementById('lbl-actualizado').innerText = "Sin datos";
                return;
            }

            const actualizadoStr = window.MAMAY_MANIFEST?.actualizado || fuente.actualizado;

            fusionarRegistrosSinDuplicados(fuente.registros || []);
            const registros = window.REGISTROS_GLOBALES || [];

            let ultimaMarca = '';
            registros.forEach(r => {
                if (!r || !r.fecha || !r.hora) return;
                const hhmm = String(r.hora).slice(0, 5);
                if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(hhmm)) return;
                const marca = `${r.fecha} ${hhmm}`;
                if (!ultimaMarca || marca > ultimaMarca) {
                    ultimaMarca = marca;
                }
            });

            const horaUltimaLectura = ultimaMarca ? ultimaMarca.split(' ').pop() : '';
            const horaManifest = actualizadoStr ? String(actualizadoStr).split(' ').pop().slice(0, 5) : '';
            const horaAct = horaUltimaLectura || horaManifest || 'En línea';
            document.getElementById('lbl-actualizado').innerText = horaAct;

            const mesesSet = new Set(window.MAMAY_MANIFEST?.meses || []);
            galponesConDatos = new Set();
            galponesEnLinea = new Set();

            const numeroValido = valor =>
                valor !== null && valor !== undefined && valor !== '' && Number.isFinite(Number(valor));
            const tieneMetricaClimatica = r =>
                numeroValido(sensTemp(r)) || numeroValido(r.temp) || numeroValido(r.hum);

            registros.forEach(r => {
                if (r.fecha) mesesSet.add(r.fecha.substring(0, 7));
                if (r.galpon) galponesConDatos.add(r.galpon);
                if (!r.galpon || !r.fecha || !r.hora || !ultimaMarca) return;

                const hhmm = String(r.hora).slice(0, 5);
                if (`${r.fecha} ${hhmm}` === ultimaMarca && tieneMetricaClimatica(r)) {
                    galponesEnLinea.add(r.galpon);
                }
            });

            const partesMarca = ultimaMarca ? ultimaMarca.split(' ') : [];
            const marcaMs = partesMarca.length === 2
                ? new Date(`${partesMarca[0]}T${partesMarca[1]}:00-05:00`).getTime()
                : NaN;
            const minutosDesdeCaptura = Number.isFinite(marcaMs)
                ? Math.max(0, Math.floor((Date.now() - marcaMs) / 60000))
                : null;
            const desactualizada = minutosDesdeCaptura === null || minutosDesdeCaptura > 90;

            const totalBaseOperativo = Math.min(15, TOTAL_GALPONES_GRANJA);
            const galponesOperativos = CATALOGO_GALPONES.filter(g =>
                obtenerNumGalpon(g) <= totalBaseOperativo || galponesConDatos.has(g) || galponesEnLinea.has(g)
            );
            const galponesOperativosSet = new Set(galponesOperativos);
            const lecturasOperativas = Array.from(galponesEnLinea)
                .filter(g => galponesOperativosSet.has(g)).length;
            const nombresSinLectura = galponesOperativos
                .filter(g => !galponesEnLinea.has(g))
                .map(g => g.replace('Galp\u00f3n ', 'G'));
            const nombresPendientes = CATALOGO_GALPONES
                .filter(g => !galponesOperativosSet.has(g))
                .map(g => g.replace('Galp\u00f3n ', 'G'));
            const faltantesTexto = [
                nombresSinLectura.length ? `Sin lectura (operativos): ${nombresSinLectura.join(', ')}` : '',
                nombresPendientes.length ? `En conexi\u00f3n/instalaci\u00f3n: ${nombresPendientes.join(', ')}` : ''
            ].filter(Boolean).join(' \u00b7 ') || 'Cobertura completa';
            const fechaCapturaTexto = partesMarca.length === 2
                ? `${partesMarca[0].slice(8, 10)}/${partesMarca[0].slice(5, 7)} ${partesMarca[1]}`
                : 'Sin capturas disponibles';
            const estadoCapturaTexto = desactualizada
                ? (minutosDesdeCaptura === null ? 'sin datos' : `desactualizada hace ${minutosDesdeCaptura} min`)
                : `actualizada hace ${minutosDesdeCaptura} min`;

            document.getElementById('lbl-subtitulo-header').textContent =
                `Telemetr\u00eda \u00b7 ${lecturasOperativas}/${galponesOperativos.length} operativos con lectura en la \u00faltima captura`;
            document.getElementById('kpi-cobertura').textContent =
                `${lecturasOperativas} / ${galponesOperativos.length}`;

            const detalleCobertura = document.getElementById('kpi-cobertura-detalle');
            detalleCobertura.textContent =
                `${fechaCapturaTexto} \u00b7 ${estadoCapturaTexto} \u00b7 ${faltantesTexto}`;
            detalleCobertura.title = detalleCobertura.textContent;

            const puntoCobertura = document.getElementById('kpi-cobertura-punto');
            puntoCobertura.className = `w-2 h-2 rounded-full ${
                desactualizada
                    ? 'bg-apple-red'
                    : (lecturasOperativas < galponesOperativos.length ? 'bg-apple-orange' : 'bg-apple-green')
            }`;

            const selectMes = document.getElementById('filtro-mes');
            const mesPrevio = selectMes.value;
            selectMes.innerHTML = '<option value="todos">Todos los meses</option>';
            Array.from(mesesSet).sort().reverse().forEach(m => {
                const opt = document.createElement('option');
                opt.value = m;
                opt.textContent = m;
                selectMes.appendChild(opt);
            });
            if (mesesSet.has(mesPrevio)) selectMes.value = mesPrevio;

            if (!inicializado) {
                inicializado = true;
                CATALOGO_GALPONES.forEach(g => galponesActivos.add(g));
                poblarSelectorDias(selectMes.value, true);
                restaurarProduccionDesdeStorage();

                const params = new URLSearchParams(window.location.search);
                const vistaParam = (params.get('vista') || '').toLowerCase();
                const zonaParam = (params.get('zona') || '').toLowerCase();
                const galponParam = params.get('galpon');

                if (vistaParam === 'cruce' && typeof cambiarVistaPrincipal === 'function') {
                    cambiarVistaPrincipal('cruce');
                }

                if (zonaParam === 'arias') aplicarPreset('Arias');
                else if (zonaParam === 'castillo') aplicarPreset('Castillo');

                if (galponParam) {
                    const numObj = obtenerNumGalpon(galponParam);
                    const encontrado = CATALOGO_GALPONES.find(g => obtenerNumGalpon(g) === numObj);
                    if (encontrado) {
                        setTimeout(() => abrirModalGalpon(encontrado), 180);
                    }
                }
            } else {
                poblarSelectorDias(selectMes.value, false);
                if (typeof sincronizarSemanasConClima === 'function') {
                    sincronizarSemanasConClima();
                    actualizarUIProduccionCargada();
                }
            }

            renderPills();
            cambiarTipoGrafico(tipoGraficoActual);
            if (galponModalActual) renderizarContenidoModal(galponModalActual);
        }

        function renderPills() {
            const container = document.getElementById('selector-galpones');
            container.innerHTML = '';

            CATALOGO_GALPONES.forEach(g => {
                const activo = galponesActivos.has(g);
                const enLinea = galponesEnLinea.has(g);
                const tieneHistorico = galponesConDatos.has(g);
                const num = obtenerNumGalpon(g);
                const numCorto = g.replace('Galpón ', 'G');
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.onclick = () => toggleGalpon(g);

                if (!enLinea) {
                    btn.className = activo
                        ? 'py-1.5 rounded-xl text-xs font-medium transition-all duration-150 border border-dashed border-zinc-400/50 dark:border-white/20 bg-black/[0.02] dark:bg-white/[0.02] text-zinc-400 dark:text-zinc-500 active:scale-95'
                        : 'py-1.5 rounded-xl text-xs font-medium transition-all duration-150 border border-dashed border-black/[0.05] dark:border-white/[0.06] text-zinc-400/60 dark:text-zinc-600 active:scale-95';
                    btn.title = tieneHistorico ? `${g} (Sin telemetría en vivo · solo histórico)` : `${g} (Pendiente de conexión BFN)`;
                } else {
                    btn.className = activo
                        ? 'py-1.5 rounded-xl text-xs font-semibold transition-all duration-150 border border-apple-orange/50 bg-apple-orangeLight/15 dark:bg-apple-orange/20 text-apple-orangeLight dark:text-apple-orange active:scale-95'
                        : 'py-1.5 rounded-xl text-xs font-medium transition-all duration-150 border border-black/[0.05] dark:border-white/[0.06] bg-black/[0.03] dark:bg-white/[0.04] text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200 active:scale-95';
                    btn.title = num === 2 ? `${g} (En limpieza)` : g;
                }
                btn.textContent = numCorto;
                container.appendChild(btn);
            });

            const activosEnLinea = Array.from(galponesActivos).filter(g => galponesEnLinea.has(g)).length;
            document.getElementById('hint-modo').textContent = `${activosEnLinea} con lectura en última captura`;
            actualizarEstadoBotonesPreset();
        }

        function toggleGalpon(g) {
            if (galponesActivos.has(g)) galponesActivos.delete(g);
            else galponesActivos.add(g);
            renderPills();
            aplicarFiltros();
        }

        function obtenerRegistrosClimaFiltrados(usarRangoSemana = false) {
            if (!window.REGISTROS_GLOBALES) return [];
            const registros = window.REGISTROS_GLOBALES;
            const semFiltro = document.getElementById('filtro-semana').value;
            const mesFiltro = document.getElementById('filtro-mes').value;
            const diaFiltro = document.getElementById('filtro-dia').value;
            const seleccionadosConectados = CATALOGO_GALPONES.filter(g => galponesActivos.has(g) && galponesConDatos.has(g));

            const objSem = semFiltro !== 'todas'
                ? PRODUCCION_DATA.semanas.find(s => s.claveSem === semFiltro)
                : null;

            return registros.filter(r => {
                if (!seleccionadosConectados.includes(r.galpon)) return false;
                if (usarRangoSemana) {
                    if (objSem) return r.fecha >= objSem.inicio && r.fecha <= objSem.fin;
                    if (PRODUCCION_DATA.semanas.length) {
                        const minF = PRODUCCION_DATA.semanas[0].inicio;
                        const maxF = PRODUCCION_DATA.semanas[PRODUCCION_DATA.semanas.length - 1].fin;
                        return r.fecha >= minF && r.fecha <= maxF;
                    }
                    return true;
                }
                if (objSem && diaFiltro === 'todos' && mesFiltro === 'todos') {
                    return r.fecha >= objSem.inicio && r.fecha <= objSem.fin;
                }
                const coincideMes = (mesFiltro === 'todos' || (r.fecha && r.fecha.startsWith(mesFiltro)));
                const coincideDia = (diaFiltro === 'todos' || r.fecha === diaFiltro);
                return coincideMes && coincideDia;
            });
        }

        function aplicarFiltros() {
            if (!window.REGISTROS_GLOBALES) return;
            const mesFiltro = document.getElementById('filtro-mes').value;
            const diaFiltro = document.getElementById('filtro-dia').value;
            const semFiltro = document.getElementById('filtro-semana').value;

            const seleccionadosTodos = CATALOGO_GALPONES.filter(g => galponesActivos.has(g));
            const seleccionadosConectados = seleccionadosTodos.filter(g => galponesConDatos.has(g));
            const filtrados = obtenerRegistrosClimaFiltrados(false);

            const objSem = semFiltro !== 'todas'
                ? PRODUCCION_DATA.semanas.find(s => s.claveSem === semFiltro)
                : null;

            const etiquetaPeriodo = diaFiltro !== 'todos'
                ? `Jornada ${formatearFechaCorta(diaFiltro)}`
                : (objSem ? `${formatearEtiquetaSemana(objSem)} (${objSem.textoRango})` : (mesFiltro !== 'todos' ? `Mes ${mesFiltro}` : 'Todo el historial'));

            document.getElementById('subtitulo-grid-galpones').textContent =
                `${etiquetaPeriodo} · Toca un galpón activo para ver su perfil completo`;

            actualizarKPIsYTabla(filtrados, seleccionadosConectados);
            renderizarResumenGalpones(filtrados, seleccionadosTodos);
            renderizarMapaCalorHorario(filtrados, seleccionadosTodos);
            renderizarGraficos(filtrados, seleccionadosConectados);

            if (vistaPrincipalActual === 'cruce') {
                renderizarVistaCruce();
            }
        }

        function renderizarMapaCalorHorario(filtrados, seleccionadosTodos) {
            const cont = document.getElementById('heatmap-galpones-horas');
            if (!cont) return;

            const diaFiltro = document.getElementById('filtro-dia').value;
            let fechaObj = diaFiltro !== 'todos' ? diaFiltro : null;

            if (!fechaObj) {
                const fuenteFechas = filtrados.length ? filtrados : (window.REGISTROS_GLOBALES || []);
                fuenteFechas.forEach(r => {
                    if (r.fecha && (!fechaObj || r.fecha > fechaObj)) fechaObj = r.fecha;
                });
            }

            const sub = document.getElementById('subtitulo-heatmap');
            if (!fechaObj) {
                cont.innerHTML = '<div class="text-xs text-apple-grayText py-4 text-center">Sin lecturas horarias disponibles para el filtro actual.</div>';
                return;
            }
            if (sub) {
                sub.textContent = `Jornada ${formatearFechaCorta(fechaObj)} (00h–23h) · Toca una fila para abrir detalle`;
            }

            const celdas = new Map();
            (window.REGISTROS_GLOBALES || []).forEach(r => {
                if (r.fecha !== fechaObj || !r.galpon || !r.hora) return;
                const hh = String(r.hora).split(':')[0].padStart(2, '0');
                const key = `${r.galpon}|${hh}`;
                const tEfectiva = (r.exp !== null && r.exp !== undefined) ? r.exp : r.temp;
                const nivel = (tEfectiva === null || tEfectiva === undefined) ? 'sin_dato'
                    : (tEfectiva >= UMBRAL_TEMP_CRIT ? 'critico'
                    : (tEfectiva >= UMBRAL_TEMP_PREV ? 'preventivo' : 'normal'));
                const prev = celdas.get(key);
                if (!prev) {
                    celdas.set(key, {
                        nivel,
                        maxSens: tEfectiva,
                        maxTemp: r.temp,
                        maxHum: r.hum
                    });
                } else {
                    const prioridad = { critico: 3, preventivo: 2, normal: 1, sin_dato: 0 };
                    if ((prioridad[nivel] || 0) > (prioridad[prev.nivel] || 0)) {
                        prev.nivel = nivel;
                    }
                    if (tEfectiva !== null && (prev.maxSens === null || tEfectiva > prev.maxSens)) prev.maxSens = tEfectiva;
                    if (r.temp !== null && (prev.maxTemp === null || r.temp > prev.maxTemp)) prev.maxTemp = r.temp;
                    if (r.hum !== null && (prev.maxHum === null || r.hum > prev.maxHum)) prev.maxHum = r.hum;
                }
            });

            const horas = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
            let html = '<div class="grid gap-1 items-center" style="grid-template-columns: 96px repeat(24, minmax(0, 1fr));">';
            html += '<div class="text-[10px] font-semibold uppercase tracking-wider text-apple-grayText pr-2">Galpón</div>';
            horas.forEach(h => {
                html += `<div class="text-center font-mono text-[9px] text-apple-grayText">${h}</div>`;
            });

            seleccionadosTodos.forEach(g => {
                const num = obtenerNumGalpon(g);
                const numCorto = g.replace('Galpón ', 'G');
                const zona = num <= 9 ? 'Arias' : 'Castillo';

                html += `<button type="button" onclick="abrirModalGalpon('${g}')" class="text-left pr-2 py-0.5 text-[11px] font-semibold hover:text-apple-orange transition truncate">${numCorto} <span class="text-[9px] font-normal text-apple-grayText">${zona}</span></button>`;

                horas.forEach(h => {
                    const info = celdas.get(`${g}|${h}`);
                    const nivel = info ? info.nivel : 'sin_dato';
                    let colorCls = 'bg-black/[0.04] dark:bg-white/[0.05]';
                    if (nivel === 'critico') colorCls = 'bg-apple-red/85 hover:bg-apple-red';
                    else if (nivel === 'preventivo') colorCls = 'bg-apple-orange/80 hover:bg-apple-orange';
                    else if (nivel === 'normal') colorCls = 'bg-apple-green/65 hover:bg-apple-green';

                    const sensTxt = info && info.maxSens !== null ? `${info.maxSens.toFixed(1)}°C` : '—';
                    const tempTxt = info && info.maxTemp !== null ? `${info.maxTemp.toFixed(1)}°C` : '—';
                    const humTxt = info && info.maxHum !== null ? `${info.maxHum}% HR` : '—';
                    const tip = `${g} · ${h}:00h · Sens: ${sensTxt} · Int: ${tempTxt} · Hum: ${humTxt}`;

                    html += `<button type="button" onclick="abrirModalGalpon('${g}', '${h}', '${fechaObj}')" title="${escapeHtml(tip)}" class="h-5 rounded-[5px] ${colorCls} transition-transform hover:scale-110 focus:outline-none"></button>`;
                });
            });

            html += '</div>';
            cont.innerHTML = html;
        }

        function renderizarResumenGalpones(filtrados, seleccionadosTodos) {
            const grid = document.getElementById('grid-resumen-galpones');
            grid.innerHTML = '';

            const conDatosFiltro = new Set(
                filtrados
                    .filter(r => sensTemp(r) !== null || r.temp !== null || r.hum !== null)
                    .map(r => r.galpon)
            );

            seleccionadosTodos.forEach(g => {
                const enLinea = galponesEnLinea.has(g) || conDatosFiltro.has(g);
                const tieneHistorico = galponesConDatos.has(g);
                const num = obtenerNumGalpon(g);
                const numCorto = g.replace('Galpón ', 'G');
                const zona = num <= 9 ? 'Arias' : 'Castillo';

                if (!enLinea) {
                    const estadosSinLectura = {
                        8: ['Sin lectura \u00b7 posible limpieza/desconexi\u00f3n', 'Confirmar condici\u00f3n operativa'],
                        10: ['Sin lectura \u00b7 posible limpieza/desconexi\u00f3n', 'Confirmar condici\u00f3n operativa'],
                        16: ['Pendiente de conexi\u00f3n', 'Controlador a\u00fan sin enlace BFN'],
                        17: ['Pendiente de conexi\u00f3n', 'Controlador a\u00fan sin enlace BFN'],
                        18: ['En instalaci\u00f3n', 'Implementaci\u00f3n en proceso'],
                    };
                    const estado = estadosSinLectura[num] || (tieneHistorico
                        ? ['Sin lectura reciente', 'Hay registros anteriores; revisar se\u00f1al']
                        : ['Sin historial de telemetr\u00eda', 'No hay lecturas guardadas']);

                    const card = document.createElement('div');
                    card.className = 'rounded-2xl border border-dashed border-black/[0.08] dark:border-white/[0.1] bg-black/[0.01] dark:bg-white/[0.015] p-3 flex flex-col justify-between opacity-80';
                    card.innerHTML = `
                        <div class="flex items-center justify-between w-full">
                            <span class="text-xs font-bold tracking-tight text-zinc-500">${numCorto} \u00b7 <span class="font-normal text-[10px]">${zona}</span></span>
                            <span class="w-2 h-2 rounded-full bg-zinc-500"></span>
                        </div>
                        <div class="mt-2.5">
                            <div class="text-xs font-medium text-apple-grayText">${estado[0]}</div>
                            <div class="text-[10px] text-zinc-500 mt-0.5">${estado[1]}</div>
                        </div>
                    `;
                    grid.appendChild(card);
                    return;
                }

                const regsGalpon = filtrados.filter(r => r.galpon === g);
                const ultimo = regsGalpon.length ? regsGalpon[regsGalpon.length - 1] : null;

                const tempVal = ultimo && ultimo.temp !== null ? ultimo.temp : null;
                const expVal = ultimo && ultimo.exp !== null ? ultimo.exp : null;
                const humVal = ultimo && ultimo.hum !== null ? ultimo.hum : null;
                const sensPrincipal = typeof sensTemp === 'function'
                    ? sensTemp(ultimo)
                    : (expVal !== null ? expVal : tempVal);
                const nivel = (sensPrincipal === null || sensPrincipal === undefined)
                    ? 'sin_dato'
                    : (sensPrincipal >= UMBRAL_TEMP_CRIT
                        ? 'critico'
                        : (sensPrincipal >= UMBRAL_TEMP_PREV ? 'preventivo' : 'normal'));

                const dotClass = nivel === 'critico'
                    ? 'bg-apple-red'
                    : (nivel === 'preventivo'
                        ? 'bg-apple-orange'
                        : (nivel === 'sin_dato' ? 'bg-zinc-500' : 'bg-apple-green'));
                const borderCard = nivel === 'critico'
                    ? 'border-apple-red/40 bg-apple-red/[0.04]'
                    : (nivel === 'preventivo'
                        ? 'border-apple-orange/35 bg-apple-orange/[0.03]'
                        : (nivel === 'sin_dato'
                            ? 'border-dashed border-black/[0.08] dark:border-white/[0.1] bg-black/[0.01] dark:bg-white/[0.015] opacity-75'
                            : 'border-black/[0.05] dark:border-white/[0.07] bg-black/[0.02] dark:bg-white/[0.03]'));
                const tempColor = sensPrincipal !== null && sensPrincipal >= UMBRAL_TEMP_CRIT
                    ? 'text-apple-red'
                    : (sensPrincipal !== null && sensPrincipal > UMBRAL_TEMP_PREV ? 'text-apple-orange' : '');

                const card = document.createElement('button');
                card.type = 'button';
                card.onclick = () => abrirModalGalpon(g);
                card.className = `text-left rounded-2xl border ${borderCard} hover:bg-black/[0.05] dark:hover:bg-white/[0.07] p-3 transition active:scale-95 flex flex-col justify-between`;

                card.innerHTML = `
                    <div class="flex items-center justify-between w-full">
                        <span class="text-xs font-bold tracking-tight">${numCorto} <span class="font-normal text-[10px] text-apple-grayText">${zona}</span></span>
                        <span class="w-2 h-2 rounded-full ${dotClass}"></span>
                    </div>
                    <div class="mt-2">
                        <div class="flex items-baseline justify-between gap-1">
                            <span class="text-base font-semibold font-mono tabular-nums ${tempColor}" title="Sensación térmica (prioridad #1)">
                                ${sensPrincipal !== null ? sensPrincipal.toFixed(1) + '°' : '—'}
                            </span>
                            <span class="text-[11px] font-mono text-apple-blue tabular-nums">
                                ${humVal !== null ? humVal + '%' : '—'}
                            </span>
                        </div>
                        <div class="text-[10px] font-mono text-apple-grayText tabular-nums mt-0.5">
                            ${nivel === 'sin_dato' ? (tieneHistorico ? 'En limpieza / sin dato' : 'Desconectado / sin dato') : 'Int. ' + (tempVal !== null ? tempVal.toFixed(1) + '°' : '—')}
                        </div>
                    </div>
                `;
                grid.appendChild(card);
            });
        }

        function actualizarKPIsYTabla(filtrados, seleccionadosConectados) {
            const galponesConLecturaEnFiltro = new Set(
                filtrados
                    .filter(r => sensTemp(r) !== null || r.temp !== null || r.hum !== null)
                    .map(r => r.galpon)
            );
            const evalGalpones = seleccionadosConectados.filter(
                g => galponesEnLinea.has(g) || galponesConLecturaEnFiltro.has(g)
            );

            let opt = 0, prev = 0, crit = 0, sinDato = 0;
            evalGalpones.forEach(g => {
                const regs = filtrados.filter(r => r.galpon === g && (sensTemp(r) !== null || r.temp !== null));
                if (!regs.length) {
                    sinDato++;
                    return;
                }
                const ult = regs[regs.length - 1];
                const nivel = nivelPorSensacion(sensTemp(ult));
                if (nivel === 'sin_dato') { sinDato++; return; }
                if (nivel === 'critico') crit++;
                else if (nivel === 'preventivo') prev++;
                else opt++;
            });

            const activosConLectura = evalGalpones.length - sinDato;
            document.getElementById('kpi-estado-resumen').textContent = `${opt} Óptimos`;
            const partesEstado = [];
            if (crit > 0) partesEstado.push(`${crit} crítico${crit > 1 ? 's' : ''}`);
            if (prev > 0) partesEstado.push(`${prev} preventivo${prev > 1 ? 's' : ''}`);
            if (sinDato > 0) partesEstado.push(`${sinDato} sin lectura`);
            document.getElementById('kpi-estado-detalle').textContent =
                partesEstado.length ? partesEstado.join(' · ') : `De ${activosConLectura} galpones con lectura`;

            const filtradosOperativos = filtrados.filter(r => galponesConLecturaEnFiltro.has(r.galpon));

            let sumaSens = 0, countSens = 0, maxSensObj = null, maxSensVal = -999;
            let sumaTemp = 0, countTemp = 0;
            let sumaExt = 0, countExt = 0;
            let sumaHum = 0, countHum = 0, maxHumObj = null;

            filtradosOperativos.forEach(r => {
                if (r.temp !== null) {
                    sumaTemp += r.temp;
                    countTemp++;
                }
                const sVal = sensTemp(r);
                if (sVal !== null) {
                    sumaSens += sVal;
                    countSens++;
                    if (!maxSensObj || sVal > maxSensVal) {
                        maxSensObj = r;
                        maxSensVal = sVal;
                    }
                }
                if (r.ext !== null) {
                    sumaExt += r.ext;
                    countExt++;
                }
                if (r.hum !== null) {
                    sumaHum += r.hum;
                    countHum++;
                    if (!maxHumObj || r.hum > maxHumObj.hum) maxHumObj = r;
                }
            });

            const promS = countSens > 0 ? (sumaSens / countSens) : null;
            const promT = countTemp > 0 ? (sumaTemp / countTemp) : null;
            const promE = countExt > 0 ? (sumaExt / countExt) : null;

            document.getElementById('kpi-temp-prom').textContent = promS !== null ? promS.toFixed(1) + "°" : "—";
            document.getElementById('kpi-temp-pico').textContent = maxSensObj
                ? `Pico: ${maxSensVal.toFixed(1)}°C (${maxSensObj.galpon.replace('Galpón ', 'G')} · ${maxSensObj.hora.slice(0, 5)})`
                : 'Sin registros';

            document.getElementById('kpi-ext-prom').textContent = promT !== null ? promT.toFixed(1) + "°" : "—";
            if (promT !== null && promE !== null) {
                const diff = promT - promE;
                const signo = diff >= 0 ? '+' : '';
                document.getElementById('kpi-delta-termico').textContent = `Ext. ${promE.toFixed(1)}°C · ΔT ${signo}${diff.toFixed(1)}°C`;
            } else if (promE !== null) {
                document.getElementById('kpi-delta-termico').textContent = `Exterior: ${promE.toFixed(1)}°C`;
            } else {
                document.getElementById('kpi-delta-termico').textContent = 'Control interior vs. exterior';
            }

            document.getElementById('kpi-hum-prom').textContent = countHum > 0 ? Math.round(sumaHum / countHum) + "%" : "—";
            document.getElementById('kpi-hum-pico').textContent = maxHumObj
                ? `Pico: ${maxHumObj.hum}% (${maxHumObj.galpon.replace('Galpón ', 'G')} · ${maxHumObj.hora.slice(0, 5)})`
                : 'Sin registros';

            document.getElementById('subtitulo-tabla').textContent =
                `Mostrando últimas ${Math.min(60, filtrados.length)} de ${filtrados.length.toLocaleString()} lecturas · Toca una fila para detalle`;

            const tbody = document.getElementById('tabla-datos');
            tbody.innerHTML = '';

            filtrados.slice(-60).reverse().forEach(r => {
                const tr = document.createElement('tr');
                tr.onclick = () => abrirModalGalpon(r.galpon);
                tr.className = "cursor-pointer hover:bg-black/[0.03] dark:hover:bg-white/[0.05] transition-colors";

                const sFila = sensTemp(r);
                const claseT = sFila !== null && sFila >= UMBRAL_TEMP_CRIT
                    ? 'text-apple-red font-bold'
                    : (sFila !== null && sFila >= UMBRAL_TEMP_PREV ? 'text-apple-orange font-semibold' : '');
                const claseH = r.hum !== null && r.hum > UMBRAL_HUM_CRIT
                    ? 'text-apple-red font-bold'
                    : (r.hum !== null && r.hum > UMBRAL_HUM_PREV ? 'text-apple-orange font-semibold' : '');

                tr.innerHTML = `
                    <td class="py-3 px-4 sm:px-6 font-mono text-[11px] text-apple-grayText">${escapeHtml(r.fecha)} · ${escapeHtml(r.hora.slice(0, 5))}</td>
                    <td class="py-3 px-3 sm:px-4 text-zinc-600 dark:text-zinc-400">${escapeHtml(r.encargado)}</td>
                    <td class="py-3 px-3 sm:px-4 font-semibold">${escapeHtml(r.galpon)}</td>
                    <td class="py-3 px-3 sm:px-4 text-right font-mono font-medium tabular-nums ${claseT}">${r.temp !== null ? r.temp.toFixed(1) + '°C' : '—'}</td>
                    <td class="py-3 px-3 sm:px-4 text-right font-mono text-apple-grayText tabular-nums">${r.ext !== null ? r.ext.toFixed(1) + '°C' : '—'}</td>
                    <td class="py-3 px-3 sm:px-4 text-right font-mono font-medium tabular-nums ${claseH}">${r.hum !== null ? r.hum + '%' : '—'}</td>
                    <td class="py-3 px-4 sm:px-6 text-right font-mono text-apple-grayText tabular-nums">${r.exp !== null ? r.exp.toFixed(1) + '°C' : '—'}</td>
                `;
                tbody.appendChild(tr);
            });
        }
