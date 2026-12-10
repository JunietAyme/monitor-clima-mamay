const UMBRAL_TEMP_PREV = 26.5;
        const UMBRAL_TEMP_CRIT = 28.0;
        const UMBRAL_HUM_PREV = 72.0;
        const UMBRAL_HUM_CRIT = 80.0;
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
            detalleLotes: []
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
            return String(g || '').replace(/GalpÃ³n/g, 'Galpón');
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

        function obtenerRangoSemanaOperativa(numSem, anio = 2026) {
            const ene1 = new Date(Date.UTC(anio, 0, 1));
            const diaSem = ene1.getUTCDay();
            const offsetSab = (6 - diaSem + 7) % 7;
            const primerSabado = new Date(Date.UTC(anio, 0, 1 + offsetSab));
            const inicio = new Date(primerSabado.getTime() + (numSem - 1) * 7 * 86400000);
            const fin = new Date(inicio.getTime() + 6 * 86400000);

            const toIso = d => d.toISOString().slice(0, 10);
            const iniIso = toIso(inicio);
            const finIso = toIso(fin);
            return {
                numSem,
                etiqueta: `SEM ${String(numSem).padStart(2, '0')}`,
                inicio: iniIso,
                fin: finIso,
                textoRango: `Sáb ${formatearFechaDiaMes(iniIso)} – Vie ${formatearFechaDiaMes(finIso)}`
            };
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
