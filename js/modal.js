let horaModalActual = null;
        let fechaModalActual = null;

        async function abrirModalGalpon(galpon, horaObjetivo = null, fechaObjetivo = null) {
            if (!galponesEnLinea.has(galpon) && !galponesConDatos.has(galpon)) return;
            if (fechaObjetivo && typeof asegurarMesesDisponibles === 'function') {
                await asegurarMesesDisponibles([fechaObjetivo.slice(0, 7)]);
            }
            galponModalActual = galpon;
            horaModalActual = horaObjetivo;
            fechaModalActual = fechaObjetivo;
            renderizarContenidoModal(galpon, horaObjetivo, fechaObjetivo);
            const modal = document.getElementById('modal-galpon');
            modal.classList.remove('hidden');
            modal.classList.add('flex');
            document.body.style.overflow = 'hidden';
        }

        function cerrarModal() {
            const modal = document.getElementById('modal-galpon');
            modal.classList.add('hidden');
            modal.classList.remove('flex');
            document.body.style.overflow = '';
            galponModalActual = null;
            horaModalActual = null;
            fechaModalActual = null;
        }

        function cerrarModalSiFondo(e) {
            if (e.target.id === 'modal-galpon') cerrarModal();
        }

        function navegarModal(delta) {
            const disponibles = CATALOGO_GALPONES.filter(g => galponesEnLinea.has(g) || galponesConDatos.has(g));
            const filtrados = galponesActivos && galponesActivos.size
                ? disponibles.filter(g => galponesActivos.has(g))
                : disponibles;
            const lista = filtrados.length ? filtrados : disponibles;
            if (!galponModalActual || !lista.length) return;
            const idx = lista.indexOf(galponModalActual);
            const baseIdx = idx === -1 ? 0 : idx;
            const nuevoIdx = (baseIdx + delta + lista.length) % lista.length;
            abrirModalGalpon(lista[nuevoIdx], horaModalActual, fechaModalActual);
        }

        function renderizarContenidoModal(galpon, horaObjetivo = null, fechaObjetivo = null) {
            if (!window.REGISTROS_GLOBALES) return;
            const regs = obtenerRegistrosClimaFiltrados(vistaPrincipalActual === 'cruce').filter(r => r.galpon === galpon);

            let ultimo = regs.length ? regs[regs.length - 1] : null;
            let esHoraPuntual = false;
            if (horaObjetivo) {
                const regsHora = regs.filter(r =>
                    (!fechaObjetivo || r.fecha === fechaObjetivo) &&
                    r.hora && String(r.hora).split(':')[0].padStart(2, '0') === horaObjetivo
                );
                ultimo = regsHora.length ? regsHora[regsHora.length - 1] : null;
                esHoraPuntual = true;
            }
            const num = obtenerNumGalpon(galpon);
            const zona = ultimo ? ultimo.encargado : (num <= 9 ? 'Arias' : 'Castillo');

            document.getElementById('modal-titulo').textContent = galpon;
            document.getElementById('modal-zona-badge').textContent = zona;
            document.getElementById('modal-subtitulo').textContent = ultimo
                ? (esHoraPuntual
                    ? `Lectura (${horaObjetivo}:00h): ${ultimo.fecha} · ${ultimo.hora.slice(0, 5)}`
                    : `Última lectura: ${ultimo.fecha} · ${ultimo.hora.slice(0, 5)}`)
                : (horaObjetivo
                    ? `Sin lectura para ${fechaObjetivo || ''} · ${horaObjetivo}:00h`
                    : 'Sin lecturas en el período seleccionado');

            document.getElementById('modal-kpi-temp').textContent = ultimo && ultimo.temp !== null ? `${ultimo.temp.toFixed(1)}°C` : '—';
            const sensUltimo = ultimo ? sensTemp(ultimo) : null;
            document.getElementById('modal-kpi-exp').textContent = sensUltimo !== null ? `${sensUltimo.toFixed(1)}°C` : '—';
            document.getElementById('modal-kpi-ext').textContent = ultimo && ultimo.ext !== null ? `${ultimo.ext.toFixed(1)}°C` : '—';
            document.getElementById('modal-kpi-hum').textContent = ultimo && ultimo.hum !== null ? `${ultimo.hum}%` : '—';

            const bloqueProd = document.getElementById('modal-bloque-prod');
            if (PRODUCCION_DATA.semanas.length) {
                const semFiltro = document.getElementById('filtro-semana').value;
                const semObj = semFiltro === 'todas'
                    ? PRODUCCION_DATA.semanas[PRODUCCION_DATA.semanas.length - 1]
                    : PRODUCCION_DATA.semanas.find(s => s.claveSem === semFiltro);
                const claveObjetivo = obtenerClaveSem(semObj);
                const prodG = claveObjetivo
                    ? PRODUCCION_DATA.consolidado.find(p => obtenerClaveSem(p) === claveObjetivo && p.numGalpon === num)
                    : null;

                if (prodG) {
                    const etqModal = formatearEtiquetaSemana(semObj);
                    bloqueProd.classList.remove('hidden');
                    document.getElementById('modal-prod-titulo').textContent = `${etqModal} (${prodG.textoRango}) · ${prodG.etiquetaEstado}`;
                    document.getElementById('modal-prod-linea').textContent = `${prodG.linea} · ${prodG.fase}`;
                    document.getElementById('modal-prod-aves').textContent = prodG.avesActual > 0 ? prodG.avesActual.toLocaleString('es-PE') : '0';
                    document.getElementById('modal-prod-post').textContent = prodG.postSem !== null ? `${prodG.postSem.toFixed(1)}%` : '—';
                    document.getElementById('modal-prod-javas').textContent = prodG.javasDiarias > 0 ? Math.round(prodG.javasDiarias).toLocaleString('es-PE') : '—';
                    document.getElementById('modal-prod-agua').textContent = prodG.aguaMl !== null ? `${Math.round(prodG.aguaMl)} ml` : '—';
                } else {
                    bloqueProd.classList.add('hidden');
                }
            } else {
                bloqueProd.classList.add('hidden');
            }

            const tbody = document.getElementById('modal-tabla-body');
            tbody.innerHTML = '';
            regs.slice(-10).reverse().forEach(r => {
                const tr = document.createElement('tr');
                const esFilaSeleccionada = ultimo && r.fecha === ultimo.fecha && r.hora === ultimo.hora;
                if (esFilaSeleccionada) {
                    tr.className = 'bg-apple-orange/10';
                }
                const claseT = sensTemp(r) !== null && sensTemp(r) >= UMBRAL_TEMP_CRIT
                    ? 'text-apple-red font-bold'
                    : (sensTemp(r) !== null && sensTemp(r) >= UMBRAL_TEMP_PREV ? 'text-apple-orange font-semibold' : '');
                const claseH = r.hum !== null && r.hum > UMBRAL_HUM_CRIT
                    ? 'text-apple-red font-bold'
                    : (r.hum !== null && r.hum > UMBRAL_HUM_PREV ? 'text-apple-orange font-semibold' : '');

                tr.innerHTML = `
                    <td class="py-2 px-3 text-apple-grayText">${r.fecha.slice(5)} ${r.hora.slice(0, 5)}</td>
                    <td class="py-2 px-3 text-right font-semibold ${claseT}">${r.temp !== null ? r.temp.toFixed(1) + '°' : '—'}</td>
                    <td class="py-2 px-3 text-right text-apple-blue">${r.exp !== null ? r.exp.toFixed(1) + '°' : '—'}</td>
                    <td class="py-2 px-3 text-right text-apple-grayText">${r.ext !== null ? r.ext.toFixed(1) + '°' : '—'}</td>
                    <td class="py-2 px-3 text-right ${claseH}">${r.hum !== null ? r.hum + '%' : '—'}</td>
                `;
                tbody.appendChild(tr);
            });

            const rawLabels = regs.map(r => `${r.fecha} ${r.hora.slice(0, 5)}`);
            const labels = formatearEjeTiempo(rawLabels);
            const ctx = document.getElementById('chartModalDetalle').getContext('2d');
            if (chartModalInstance) chartModalInstance.destroy();

            chartModalInstance = new Chart(ctx, {
                type: 'line',
                data: {
                    labels,
                    datasets: [
                        {
                            label: 'Interior',
                            data: regs.map(r => r.temp),
                            borderColor: '#FF9F0A',
                            backgroundColor: 'rgba(255, 159, 10, 0.14)',
                            fill: true,
                            borderWidth: 2.5,
                            tension: 0.35,
                            pointRadius: 0,
                            pointHoverRadius: 5,
                            spanGaps: true
                        },
                        {
                            label: 'Sensación',
                            data: regs.map(r => sensTemp(r)),
                            borderColor: '#0A84FF',
                            backgroundColor: '#0A84FF',
                            borderWidth: 2,
                            tension: 0.35,
                            pointRadius: 0,
                            pointHoverRadius: 5,
                            spanGaps: true
                        },
                        {
                            label: 'Exterior',
                            data: regs.map(r => r.ext),
                            borderColor: '#8E8E93',
                            backgroundColor: '#8E8E93',
                            borderWidth: 1.5,
                            borderDash: [4, 4],
                            tension: 0.35,
                            pointRadius: 0,
                            pointHoverRadius: 4,
                            spanGaps: true
                        }
                    ]
                },
                options: getChartBaseOptions(18, 34, rawLabels, true),
                plugins: [crearPluginUmbrales(UMBRAL_TEMP_PREV, UMBRAL_TEMP_CRIT)]
            });
        }

        // --- EXPORTACIÓN EXCEL (RESÚMENES SEPARADOS + LÍNEAS + SEGÚN FILTRO) ---
