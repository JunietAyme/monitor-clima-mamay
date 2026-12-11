function cargarScriptChunk(ruta, claveChunk) {
            if (CHUNKS_CARGADOS.has(claveChunk)) return Promise.resolve();
            if (CHUNKS_EN_CURSO.has(claveChunk)) return CHUNKS_EN_CURSO.get(claveChunk);

            const promesa = new Promise((resolve) => {
                const s = document.createElement('script');
                s.src = `${ruta}?v=${encodeURIComponent(window.MAMAY_MANIFEST?.actualizado || Date.now())}`;
                s.onload = () => {
                    CHUNKS_CARGADOS.add(claveChunk);
                    CHUNKS_EN_CURSO.delete(claveChunk);
                    resolve(true);
                };
                s.onerror = () => {
                    CHUNKS_EN_CURSO.delete(claveChunk);
                    resolve(false);
                };
                document.body.appendChild(s);
            });

            CHUNKS_EN_CURSO.set(claveChunk, promesa);
            return promesa;
        }

        function fusionarRegistrosSinDuplicados(nuevos) {
            if (!Array.isArray(nuevos) || !nuevos.length) return;
            const mapa = new Map();
            (window.REGISTROS_GLOBALES || []).forEach(r => {
                mapa.set(`${r.fecha}|${r.hora}|${r.galpon}`, r);
            });
            nuevos.forEach(r => {
                const limpio = { ...r, galpon: limpiarNombreGalpon(r.galpon) };
                mapa.set(`${limpio.fecha}|${limpio.hora}|${limpio.galpon}`, limpio);
            });
            window.REGISTROS_GLOBALES = Array.from(mapa.values()).sort(
                (a, b) => a.fecha.localeCompare(b.fecha) || a.hora.localeCompare(b.hora) || obtenerNumGalpon(a.galpon) - obtenerNumGalpon(b.galpon)
            );
        }

        let CARGAS_HISTORICO_ACTIVAS = 0;
        let TXT_LBL_ORIGINAL = '';

        async function asegurarMesesDisponibles(mesesRequeridos) {
            const disponibles = window.MAMAY_MANIFEST?.meses || [];
            const pendientes = mesesRequeridos.filter(m => disponibles.includes(m) && !CHUNKS_CARGADOS.has(m));
            if (!pendientes.length) return;

            const lbl = document.getElementById('lbl-actualizado');
            if (CARGAS_HISTORICO_ACTIVAS === 0 && lbl) {
                TXT_LBL_ORIGINAL = lbl.innerText;
                lbl.innerText = 'Cargando histórico...';
            }
            CARGAS_HISTORICO_ACTIVAS++;

            try {
                await Promise.all(pendientes.map(async (mes) => {
                    await cargarScriptChunk(`${(window.location.protocol === 'file:' ? 'https://junietayme.github.io/monitor-clima-mamay/data' : 'data')}/historico/${mes}.js`, mes);
                    if (window.MAMAY_CHUNKS[mes]) {
                        fusionarRegistrosSinDuplicados(window.MAMAY_CHUNKS[mes]);
                    }
                }));
            } finally {
                CARGAS_HISTORICO_ACTIVAS = Math.max(0, CARGAS_HISTORICO_ACTIVAS - 1);
                if (CARGAS_HISTORICO_ACTIVAS === 0 && lbl) {
                    lbl.innerText = TXT_LBL_ORIGINAL;
                }
            }
        }

        // --- PARSER DE EXCEL DE PRODUCCIÓN (corregido.xlsx con SEM 45, 46, 47, 48...) ---
