import { _supabase } from './supabase.js';

export const apiService = {
    async obtenerMetricasDashboard() {
        // Hacemos consultas optimizadas por separado usando conteo exacto de filas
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

    /// Obtiene todos los vehículos registrados
    async obtenerVehiculos() {
        const { data, error } = await _supabase
            .from('vehiculos')
            .select('*')
            .order('id_vehiculo', { ascending: true });

        if (error) throw new Error('Error al obtener los vehículos: ' + error.message);
        return data || [];
    },

    /// Escucha cambios en tiempo real de los vehículos (posición/estado)
    escucharVehiculos(callback) {
        return _supabase
            .channel('admin-vehiculos')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'vehiculos' }, callback)
            .subscribe();
    },

    /// Registra un nuevo vehículo
    async crearVehiculo({ placa, estado = 'Disponible', latitud = 21.3510, longitud = -98.2285 }) {
        const { error } = await _supabase
            .from('vehiculos')
            .insert({ placa, estado, latitud, longitud });

        if (error) throw new Error('Error al registrar el vehículo: ' + error.message);
    },

    /// Actualiza un vehículo existente (placa y/o estado)
    async actualizarVehiculo(idVehiculo, cambios) {
        const { error } = await _supabase
            .from('vehiculos')
            .update(cambios)
            .eq('id_vehiculo', idVehiculo);

        if (error) throw new Error('Error al actualizar el vehículo: ' + error.message);
    },

    /// Elimina un vehículo (los choferes asignados quedan con id_vehiculo = NULL por ON DELETE SET NULL)
    async eliminarVehiculo(idVehiculo) {
        const { error } = await _supabase
            .from('vehiculos')
            .delete()
            .eq('id_vehiculo', idVehiculo);

        if (error) throw new Error('Error al eliminar el vehículo: ' + error.message);
    },

    // CHOFERES

    /// Obtiene los choferes junto con el nombre/placa del vehículo asignado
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

    /// Crea un nuevo chofer: inserta en 'usuarios' y luego en 'choferes'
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

    /// Actualiza los datos de un chofer existente
    async actualizarChofer(idUsuario, cambios) {
        const { error } = await _supabase
            .from('choferes')
            .update(cambios)
            .eq('id_usuario', idUsuario);

        if (error) throw new Error('Error al actualizar el chofer: ' + error.message);
    },

    /// Elimina un chofer (también elimina su usuario por ON DELETE CASCADE)
    async eliminarChofer(idUsuario) {
        const { error } = await _supabase
            .from('usuarios')
            .delete()
            .eq('id_usuario', idUsuario);

        if (error) throw new Error('Error al eliminar el chofer: ' + error.message);
    },

    // REPORTES CIUDADANOS

    /// Obtiene los reportes ciudadanos junto con el nombre del ciudadano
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

    /// Marca un reporte como atendido
    async marcarReporteAtendido(idReporte) {
        const { error } = await _supabase
            .from('reportes_ciudadanos')
            .update({ estado: 'Atendido' })
            .eq('id_reporte', idReporte);

        if (error) throw new Error('Error al actualizar el reporte: ' + error.message);
    },

    async obtenerIncidencias() {
        const { data, error } = await _supabase
            .from('incidencias')
            .select(`
            id_incidencia,
            descripcion,
            fecha_hora,
            id_vehiculo,
            vehiculos ( placa, estado )
        `)
            .order('fecha_hora', { ascending: false })
            .limit(50);

        if (error) throw new Error('Error al obtener las incidencias: ' + error.message);
        return data || [];
    },

    async cambiarEstadoIncidencia(idIncidencia, activa) {
        const { error } = await _supabase
            .from('incidencias')
            .update({ activa })
            .eq('id_incidencia', idIncidencia);

        if (error) throw new Error('Error al actualizar incidencia: ' + error.message);
    },

    /// Escucha incidencias nuevas en tiempo real
    escucharIncidencias(callback) {
        return _supabase
            .channel('admin-incidencias')
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'incidencias' }, callback)
            .subscribe();
    },

    /// Obtiene los puntos de recorrido de un vehículo en una fecha dada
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

    /// Actualiza datos de un chofer
    async actualizarChofer(idUsuario, cambios) {
        const { error } = await _supabase
            .from('choferes')
            .update(cambios)
            .eq('id_usuario', idUsuario);

        if (error) throw new Error('Error al actualizar el chofer: ' + error.message);
    },

    async obtenerInspecciones() {
        try {
            // Hacemos un select anidado para traer el nombre del chofer y la placa del vehículo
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

            if (error) {
                throw error;
            }
            return data;
        } catch (error) {
            console.error('Error al obtener el historial de inspecciones:', error.message);
            return [];
        }
    },
};