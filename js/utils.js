let UMBRAL_TEMP_PREV = 26.5;
        let UMBRAL_TEMP_CRIT = 28.0;
        let UMBRAL_HUM_PREV = 72.0;
        let UMBRAL_HUM_CRIT = 80.0;
        const TOTAL_GALPONES_GRANJA = 18;
        const STORAGE_KEY_PROD = 'mamay_produccion_semanal_v1';

        const CATALOGO_GALPONES = Array.from({ length: TOTAL_GALPONES_GRANJA }, (_, i) => {
            const num = i + 1;
            return `Galpón ${String(num).padStart(2, '0')}`;
        });

        let chartTempInstance = null;
        let chartHumInstance = null;
        let chartModalInstance = null;
        let chartCrucePosturaInst = null;
        let chartCruceAguaInst = null;
        let chartHuevosAveInst = null;
        let chartMasaHuevoInst = null;

        let galponesConDatos = new Set();
        let galponesEnLinea = new Set();
        let excluirGalponesLimpieza = true;
        let galponesActivos = new Set();
        let tipoGraficoActual = 'lineas';
        let vistaPrincipalActual = 'clima';
        let modoGraficoCruce = 'galpon';
        let galponModalActual = null;
        let inicializado = false;

        let PRODUCCION_DATA = {
            semanas: [],
            consolidado: [],
            detalleLotes: [],
            generadoEn: null
        };

        const applePalette = [
            '#FF9F0A', '#0A84FF', '#30D158', '#BF5AF2', '#FF375F',
            '#64D2FF', '#FFD60A', '#5E5CE6', '#FF6482', '#32ADE6',
            '#AC8E68', '#34C759', '#AF52DE', '#FF2D55', '#5AC8FA',
            '#FF9500', '#30B0C7', '#A2845E'
        ];

        function escapeHtml(str) {
            return String(str ?? '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
        }

        function limpiarNombreGalpon(g) {
            return String(g || '').replace(/Galp\u00c3\u00b3n/g, 'Galpón');
        }

        function obtenerNumGalpon(g) {
            return parseInt(String(g || '').replace(/\D/g, ''), 10) || 0;
        }

        function tempEfectivaRegistro(r) {
            if (!r) return null;
            if (r.exp !== null && r.exp !== undefined) return r.exp;
            if (r.temp !== null && r.temp !== undefined) return r.temp;
            return null;
        }

        function sensTemp(r) {
            if (!r) return null;
            if (r.exp !== null && r.exp !== undefined) return r.exp;
            if (r.temp !== null && r.temp !== undefined) return r.temp;
            return null;
        }

        function nivelPorSensacion(val) {
            if (val === null || val === undefined) return 'sin_dato';
            if (val >= UMBRAL_TEMP_CRIT) return 'critico';
            if (val >= UMBRAL_TEMP_PREV) return 'preventivo';
            return 'normal';
        }

        function clasificarNivel(temp, hum) {
            if (temp === null && hum === null) return 'sin_dato';
            const critico = (temp !== null && temp >= UMBRAL_TEMP_CRIT) || (hum !== null && hum > UMBRAL_HUM_CRIT);
            if (critico) return 'critico';
            const preventivo = (temp !== null && temp > UMBRAL_TEMP_PREV) || (hum !== null && hum > UMBRAL_HUM_PREV);
            if (preventivo) return 'preventivo';
            return 'normal';
        }

        function formatearFechaCorta(fechaIso) {
            if (!fechaIso) return '';
            const p = fechaIso.split('-');
            return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : fechaIso;
        }

        function formatearFechaDiaMes(fechaIso) {
            if (!fechaIso) return '';
            const p = fechaIso.split('-');
            return p.length === 3 ? `${p[2]}/${p[1]}` : fechaIso;
        }

        function obtenerRangoSemanaOperativa(numSem, anio) {
            const sem = Number(numSem);
            const yr = Number(anio);
            if (!Number.isInteger(sem) || sem < 1 || sem > 53) {
                throw new Error(`N\u00famero de semana operativa inv\u00e1lido: ${numSem}`);
            }
            if (!Number.isInteger(yr) || yr < 2020 || yr > 2099) {
                throw new Error(`A\u00f1o operativo expl\u00edcito requerido e inv\u00e1lido: ${anio}`);
            }
            const ene1 = new Date(Date.UTC(yr, 0, 1));
            const diaSem = ene1.getUTCDay();
            const offsetSab = (6 - diaSem + 7) % 7;
            const primerSabado = new Date(Date.UTC(yr, 0, 1 + offsetSab));
            const inicio = new Date(primerSabado.getTime() + (sem - 1) * 7 * 86400000);
            const fin = new Date(inicio.getTime() + 6 * 86400000);

            const toIso = d => d.toISOString().slice(0, 10);
            const iniIso = toIso(inicio);
            const finIso = toIso(fin);
            const claveSem = `${yr}-S${String(sem).padStart(2, '0')}`;
            return {
                anio: yr,
                numSem: sem,
                claveSem,
                etiqueta: `SEM ${String(sem).padStart(2, '0')}`,
                inicio: iniIso,
                fin: finIso,
                textoRango: `S\u00e1b ${formatearFechaDiaMes(iniIso)} \u2013 Vie ${formatearFechaDiaMes(finIso)}`
            };
        }

        function _esFechaIsoReal(fechaIso) {
            if (typeof fechaIso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(fechaIso)) return false;
            const [y, m, d] = fechaIso.split('-').map(Number);
            const fecha = new Date(Date.UTC(y, m - 1, d));
            return fecha.getUTCFullYear() === y &&
                fecha.getUTCMonth() === m - 1 &&
                fecha.getUTCDate() === d;
        }

        function calcularSemanaOperativaDesdeFecha(fechaIso) {
            if (!_esFechaIsoReal(fechaIso)) {
                throw new Error(`Fecha ISO inv\u00e1lida para semana operativa: ${fechaIso}`);
            }
            const [y, m, d] = fechaIso.split('-').map(Number);
            const fechaUtc = Date.UTC(y, m - 1, d);
            const primerSabadoDe = yr => {
                const ene1 = new Date(Date.UTC(yr, 0, 1));
                const offsetSab = (6 - ene1.getUTCDay() + 7) % 7;
                return Date.UTC(yr, 0, 1 + offsetSab);
            };
            const pSabActual = primerSabadoDe(y);
            const anioOp = fechaUtc < pSabActual ? y - 1 : y;
            const pSabOp = fechaUtc < pSabActual ? primerSabadoDe(anioOp) : pSabActual;
            const numSem = Math.floor((fechaUtc - pSabOp) / 86400000 / 7) + 1;
            return obtenerRangoSemanaOperativa(numSem, anioOp);
        }

        function resolverAnioDesdeFechaOperativa(numSem, fechaIso) {
            const sem = Number(numSem);
            if (!Number.isInteger(sem) || sem < 1 || sem > 53) return null;
            if (!_esFechaIsoReal(fechaIso)) return null;
            const [y, m, d] = fechaIso.split('-').map(Number);
            const fechaUtc = Date.UTC(y, m - 1, d);
            for (const anioCand of [y - 1, y, y + 1]) {
                if (anioCand < 2020 || anioCand > 2099) continue;
                const rango = obtenerRangoSemanaOperativa(sem, anioCand);
                const [iy, im, id] = rango.inicio.split('-').map(Number);
                const [fy, fm, fd] = rango.fin.split('-').map(Number);
                const iniUtc = Date.UTC(iy, im - 1, id);
                const finTolUtc = Date.UTC(fy, fm - 1, fd) + 2 * 86400000;
                if (fechaUtc >= iniUtc && fechaUtc <= finTolUtc) {
                    return anioCand;
                }
            }
            return null;
        }

        function obtenerClaveSem(item) {
            if (!item || typeof item !== 'object') return null;
            if (typeof item.claveSem === 'string' && /^\d{4}-S\d{2}$/.test(item.claveSem)) {
                const yr = Number(item.claveSem.slice(0, 4));
                const sem = Number(item.claveSem.slice(6, 8));
                if (Number.isInteger(yr) && yr >= 2020 && yr <= 2099 && Number.isInteger(sem) && sem >= 1 && sem <= 53) {
                    return item.claveSem;
                }
                return null;
            }
            const sem = Number(item.numSem);
            if (!Number.isInteger(sem) || sem < 1 || sem > 53) {
                return null;
            }
            if (item.anio !== undefined && item.anio !== null && item.anio !== '') {
                const yr = Number(item.anio);
                if (Number.isInteger(yr) && yr >= 2020 && yr <= 2099) {
                    return `${yr}-S${String(sem).padStart(2, '0')}`;
                }
                return null;
            }
            let iniIso = item.inicio || item.inicioSem || null;
            const finIso = item.fin || item.finSem || null;
            if ((!iniIso || !/^\d{4}-\d{2}-\d{2}$/.test(iniIso)) && finIso && /^\d{4}-\d{2}-\d{2}$/.test(finIso)) {
                const [fy, fm, fd] = finIso.split('-').map(Number);
                const sabUtc = new Date(Date.UTC(fy, fm - 1, fd) - 6 * 86400000);
                iniIso = sabUtc.toISOString().slice(0, 10);
            }
            if (!iniIso || !/^\d{4}-\d{2}-\d{2}$/.test(iniIso)) {
                return null;
            }
            const [iy, im, id] = iniIso.split('-').map(Number);
            const sabDate = new Date(Date.UTC(iy, im - 1, id));
            if (sabDate.getUTCDay() !== 6) {
                return null;
            }
            const anioSab = sabDate.getUTCFullYear();
            if (anioSab < 2020 || anioSab > 2099) {
                return null;
            }
            try {
                const esperado = obtenerRangoSemanaOperativa(sem, anioSab);
                if (esperado.inicio !== iniIso) return null;
                return esperado.claveSem;
            } catch (_) {
                return null;
            }
        }

        function tieneMultiplesAniosProduccion(semanas = PRODUCCION_DATA.semanas) {
            const anios = new Set();
            (semanas || []).forEach(s => {
                const clave = obtenerClaveSem(s);
                if (clave) anios.add(clave.slice(0, 4));
            });
            return anios.size > 1;
        }

        function formatearEtiquetaSemana(sem, multiAnio = null) {
            if (!sem) return '';
            const clave = obtenerClaveSem(sem);
            const base = sem.etiqueta || (clave ? `SEM ${clave.slice(6, 8)}` : (sem.numSem ? `SEM ${String(sem.numSem).padStart(2, '0')}` : 'SEM'));
            const esMulti = multiAnio === null ? tieneMultiplesAniosProduccion() : Boolean(multiAnio);
            return (esMulti && clave) ? `${base} (${clave.slice(0, 4)})` : base;
        }

        function generarHuellaProduccion(semanas, detalleLotes) {
            const serializarOrdenado = item => {
                const ordenado = {};
                Object.keys(item || {}).sort().forEach(k => {
                    ordenado[k] = item[k];
                });
                return JSON.stringify(ordenado);
            };

            const semsNorm = (semanas || []).map(serializarOrdenado).sort().join(';');
            const lotesNorm = (detalleLotes || []).map(serializarOrdenado).sort().join(';');
            return `${semsNorm}#${lotesNorm}`;
        }

        function formatearEjeTiempo(labels) {
            if (!labels.length) return [];
            const fechasUnicas = new Set(labels.map(l => l.split(' ')[0]));
            return labels.map(l => {
                const [fecha, hora] = l.split(' ');
                const horaCorta = hora ? hora.slice(0, 5) : '';
                if (fechasUnicas.size === 1) return horaCorta;
                const partes = fecha.split('-');
                return partes.length === 3 ? `${partes[2]}/${partes[1]} ${horaCorta}` : l;
            });
        }

        function toggleTheme() {
            document.documentElement.classList.toggle('dark');
            aplicarFiltros();
            if (galponModalActual) renderizarContenidoModal(galponModalActual);
        }

        function cambiarVistaPrincipal(vista) {
            vistaPrincipalActual = vista;
            const tabClima = document.getElementById('tab-vista-clima');
            const tabCruce = document.getElementById('tab-vista-cruce');
            const divClima = document.getElementById('vista-clima');
            const divCruce = document.getElementById('vista-cruce');
            const controlesTiempoClima = document.getElementById('controles-tiempo-clima');
            const selectorComparador = document.getElementById('selector-comparador-semanas');
            if (selectorComparador) {
                selectorComparador.classList.toggle('hidden', vista !== 'cruce');
            }

            if (vista === 'clima') {
                tabClima.className = 'py-2 px-3.5 rounded-xl text-xs font-semibold transition-all text-center bg-white dark:bg-[#3A3A3C] text-zinc-900 dark:text-white shadow-sm';
                tabCruce.className = 'py-2 px-3.5 rounded-xl text-xs font-medium transition-all text-center text-apple-grayText flex items-center justify-center gap-1.5';
                divClima.classList.remove('hidden');
                divCruce.classList.add('hidden');
                controlesTiempoClima.classList.remove('hidden');
            } else {
                tabCruce.className = 'py-2 px-3.5 rounded-xl text-xs font-semibold transition-all text-center bg-white dark:bg-[#3A3A3C] text-zinc-900 dark:text-white shadow-sm flex items-center justify-center gap-1.5';
                tabClima.className = 'py-2 px-3.5 rounded-xl text-xs font-medium transition-all text-center text-apple-grayText';
                divCruce.classList.remove('hidden');
                divClima.classList.add('hidden');
                controlesTiempoClima.classList.add('hidden');
            }
            aplicarFiltros();
        }

        function cambiarModoGraficoCruce(modo) {
            modoGraficoCruce = modo;
            const bGalp = document.getElementById('btn-cruce-galpon');
            const bSem = document.getElementById('btn-cruce-semanal');
            if (modo === 'galpon') {
                bGalp.className = 'py-1.5 px-3 rounded-[9px] text-xs font-semibold transition-all text-center bg-white dark:bg-[#3A3A3C] text-zinc-900 dark:text-white shadow-sm';
                bSem.className = 'py-1.5 px-3 rounded-[9px] text-xs font-medium transition-all text-center text-apple-grayText';
            } else {
                bSem.className = 'py-1.5 px-3 rounded-[9px] text-xs font-semibold transition-all text-center bg-white dark:bg-[#3A3A3C] text-zinc-900 dark:text-white shadow-sm';
                bGalp.className = 'py-1.5 px-3 rounded-[9px] text-xs font-medium transition-all text-center text-apple-grayText';
            }
            renderizarVistaCruce();
        }

        // --- GESTOR DE PARTICIONES HISTÓRICAS (LAZY LOADING) ---
        const CHUNKS_CARGADOS = new Set(['reciente']);
        const CHUNKS_EN_CURSO = new Map();
        window.MAMAY_CHUNKS = window.MAMAY_CHUNKS || {};
