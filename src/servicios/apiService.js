import { _supabase } from './supabase.js';

export const apiService = {
    async obtenerMetricasDashboard() {
        const { count: camiones, error: errC } = await _supabase
            .from('vehiculos')
            .select('*', { count: 'exact', head: true });

        const { count: reportes, error: errR } = await _supabase
            .from('reportes_ciudadanos')
            .select('*', { count: 'exact', head: true })
            .eq('estado', 'Pendiente');

        const { count: choferes, error: errCh } = await _supabase
            .from('choferes')
            .select('*', { count: 'exact', head: true });

        if (errC || errR || errCh) {
            throw new Error('Error al sincronizar las métricas con el servidor.');
        }

        return {
            camiones: camiones || 0,
            reportes: reportes || 0,
            choferes: choferes || 0
        };
    },

    // VEHÍCULOS
    async obtenerVehiculos() {
        const { data, error } = await _supabase
            .from('vehiculos')
            .select('*')
            .order('id_vehiculo', { ascending: true });

        if (error) throw new Error('Error al obtener los vehículos: ' + error.message);
        return data || [];
    },

    escucharVehiculos(callback) {
        return _supabase
            .channel('admin-vehiculos')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'vehiculos' }, callback)
            .subscribe();
    },

    async crearVehiculo({ placa, estado = 'Disponible', latitud = 21.3510, longitud = -98.2285 }) {
        const { error } = await _supabase
            .from('vehiculos')
            .insert({ placa, estado, latitud, longitud });

        if (error) throw new Error('Error al registrar el vehículo: ' + error.message);
    },

    async actualizarVehiculo(idVehiculo, cambios) {
        const { error } = await _supabase
            .from('vehiculos')
            .update(cambios)
            .eq('id_vehiculo', idVehiculo);

        if (error) throw new Error('Error al actualizar el vehículo: ' + error.message);
    },

    async eliminarVehiculo(idVehiculo) {
        const { error } = await _supabase
            .from('vehiculos')
            .delete()
            .eq('id_vehiculo', idVehiculo);

        if (error) throw new Error('Error al eliminar el vehículo: ' + error.message);
    },

    // CHOFERES
    async obtenerChoferes() {
        const { data, error } = await _supabase
            .from('choferes')
            .select(`
                id_chofer,
                id_usuario,
                nombre,
                horario,
                sector_asignado,
                id_vehiculo,
                vehiculos ( placa, estado )
            `)
            .order('id_chofer', { ascending: true });

        if (error) throw new Error('Error al obtener los choferes: ' + error.message);
        return data || [];
    },

    async crearChofer({ usuario, contrasenaHash, nombre, idVehiculo, horario, sectorAsignado }) {
        const { data: usuarioCreado, error: errUsuario } = await _supabase
            .from('usuarios')
            .insert({ usuario, contrasena: contrasenaHash, rol: 'chofer' })
            .select('id_usuario')
            .single();

        if (errUsuario) throw new Error('Error al crear usuario: ' + errUsuario.message);

        const { error: errChofer } = await _supabase
            .from('choferes')
            .insert({
                id_usuario: usuarioCreado.id_usuario,
                nombre,
                id_vehiculo: idVehiculo || null,
                horario: horario || null,
                sector_asignado: sectorAsignado || null
            });

        if (errChofer) {
            await _supabase.from('usuarios').delete().eq('id_usuario', usuarioCreado.id_usuario);
            throw new Error('Error al registrar chofer: ' + errChofer.message);
        }
    },

    async actualizarChofer(idUsuario, cambios) {
        const { error } = await _supabase
            .from('choferes')
            .update(cambios)
            .eq('id_usuario', idUsuario);

        if (error) throw new Error('Error al actualizar el chofer: ' + error.message);
    },

    async eliminarChofer(idUsuario) {
        const { error } = await _supabase
            .from('usuarios')
            .delete()
            .eq('id_usuario', idUsuario);

        if (error) throw new Error('Error al eliminar el chofer: ' + error.message);
    },

    // REPORTES CIUDADANOS
    async obtenerReportes() {
        const { data, error } = await _supabase
            .from('reportes_ciudadanos')
            .select(`
                id_reporte,
                descripcion,
                latitud,
                longitud,
                evidencia_foto,
                fecha,
                estado,
                id_usuario,
                choferes ( nombre )
            `)
            .order('fecha', { ascending: false });

        if (error) throw new Error('Error al obtener los reportes: ' + error.message);

        const reportes = data || [];
        const idsUsuarios = [...new Set(reportes.map((r) => r.id_usuario).filter(Boolean))];
        if (idsUsuarios.length === 0) return reportes;

        const { data: ciudadanosData, error: errCiudadanos } = await _supabase
            .from('ciudadanos')
            .select('id_usuario, nombre')
            .in('id_usuario', idsUsuarios);

        if (errCiudadanos) throw new Error('Error al obtener los ciudadanos: ' + errCiudadanos.message);

        const mapaCiudadanos = new Map((ciudadanosData || []).map((c) => [c.id_usuario, c]));
        return reportes.map((r) => ({
            ...r,
            ciudadanos: mapaCiudadanos.get(r.id_usuario) || null
        }));
    },

    async marcarReporteAtendido(idReporte) {
        const { error } = await _supabase
            .from('reportes_ciudadanos')
            .update({ estado: 'Atendido' })
            .eq('id_reporte', idReporte);

        if (error) throw new Error('Error al actualizar el reporte: ' + error.message);
    },

    // INCIDENCIAS
    async obtenerIncidencias() {
        const { data, error } = await _supabase
            .from('incidencias')
            .select(`
                id_incidencia,
                descripcion,
                fecha_hora,
                activa,
                id_vehiculo,
                vehiculos ( placa, estado )
            `)
            .order('fecha_hora', { ascending: false })
            .limit(50);

        if (error) throw new Error('Error al obtener las incidencias: ' + error.message);
        return data || [];
    },

    escucharIncidencias(callback) {
        return _supabase
            .channel('admin-incidencias')
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'incidencias' }, callback)
            .subscribe();
    },

    async cambiarEstadoIncidencia(idIncidencia, activa) {
        const { error } = await _supabase
            .from('incidencias')
            .update({ activa })
            .eq('id_incidencia', idIncidencia);

        if (error) throw new Error('Error al actualizar incidencia: ' + error.message);
    },

    // HISTORIAL Y RECORRIDOS
    async obtenerHistorialVehiculo(idVehiculo, fecha) {
        const inicio = new Date(`${fecha}T00:00:00`);
        const fin = new Date(`${fecha}T23:59:59.999`);

        const { data, error } = await _supabase
            .from('historial_ubicaciones')
            .select('latitud, longitud, fecha_hora')
            .eq('id_vehiculo', idVehiculo)
            .gte('fecha_hora', inicio.toISOString())
            .lte('fecha_hora', fin.toISOString())
            .order('fecha_hora', { ascending: true });

        if (error) throw new Error('Error al obtener el historial: ' + error.message);
        return data || [];
    },

    // INSPECCIONES
    async obtenerInspecciones() {
        try {
            const { data, error } = await _supabase
                .from('inspecciones_vehiculos')
                .select(`
                    id_inspeccion,
                    tipo_registro,
                    kilometraje,
                    nivel_combustible,
                    estado_mecanico,
                    observaciones,
                    foto_tablero,
                    fecha_hora,
                    vehiculos ( placa ),
                    choferes ( nombre )
                `)
                .order('fecha_hora', { ascending: false });

            if (error) throw error;
            return data || [];
        } catch (error) {
            console.error('Error al obtener el historial de inspecciones:', error.message);
            return [];
        }
    },
};