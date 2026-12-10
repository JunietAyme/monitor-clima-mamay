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

        async function asegurarMesesDisponibles(mesesRequeridos) {
            const disponibles = window.MAMAY_MANIFEST?.meses || [];
            const pendientes = mesesRequeridos.filter(m => disponibles.includes(m) && !CHUNKS_CARGADOS.has(m));
            if (!pendientes.length) return;

            const lbl = document.getElementById('lbl-actualizado');
            const txtPrev = lbl ? lbl.innerText : '';
            if (lbl) lbl.innerText = 'Cargando histórico...';

            await Promise.all(pendientes.map(async (mes) => {
                await cargarScriptChunk(`${(window.location.protocol === 'file:' ? 'https://junietayme.github.io/monitor-clima-mamay/data' : 'data')}/historico/${mes}.js`, mes);
                if (window.MAMAY_CHUNKS[mes]) {
                    fusionarRegistrosSinDuplicados(window.MAMAY_CHUNKS[mes]);
                }
            }));

            if (lbl) lbl.innerText = txtPrev;
        }

        // --- PARSER DE EXCEL DE PRODUCCIÓN (corregido.xlsx con SEM 45, 46, 47, 48...) ---
