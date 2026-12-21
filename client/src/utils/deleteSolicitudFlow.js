import { plannerApi } from '../services/api';

/**
 * Ejecuta el flujo unificado de eliminación de Épica, Tarea o Subtarea
 * respetando constraints, advertencia irreversible, objetivos vinculados y checkbox de subtareas.
 * Retorna `true` si el ítem fue eliminado, `false` si se canceló o fue bloqueado.
 */
export async function confirmAndDeleteSolicitud({ id, showAlert, showConfirm }) {
  let info;
  try {
    info = await plannerApi.getSolicitudDeleteInfo(id);
  } catch (err) {
    await showAlert({
      title: 'Error',
      message: err?.response?.data?.error || 'No se pudo verificar el estado del ítem antes de eliminar.',
      variant: 'error'
    });
    return false;
  }

  if (info.nivel_jerarquia === 'epica' && info.tareas_count > 0) {
    await showAlert({
      title: `No se puede eliminar ${info.codigo}`,
      message: `La épica "${info.titulo}" tiene ${info.tareas_count} tarea(s) asociada(s). Para eliminarla, primero debés desvincular o eliminar esas tareas.`,
      variant: 'warning'
    });
    return false;
  }

  const labelTipo =
    info.nivel_jerarquia === 'epica'
      ? 'la épica'
      : info.nivel_jerarquia === 'subtarea'
        ? 'la subtarea'
        : 'la tarea';

  let message = `¿Seguro que deseás eliminar ${labelTipo} ${info.codigo} · "${info.titulo}"?`;
  const notes = [];

  if (info.nivel_jerarquia !== 'subtarea') {
    notes.push('Esta acción NO se puede deshacer. Eliminar es distinto a cerrar o dar por terminada una tarea.');
  }

  if (Array.isArray(info.objetivos) && info.objetivos.length > 0) {
    const titulos = info.objetivos.map((o) => `• ${o.titulo}`).join('\n');
    notes.push(`Atención: este ítem está vinculado a ${info.objetivos.length} objetivo(s):\n${titulos}\nSi lo eliminás, quedará registrado en la auditoría.`);
  }

  const hasSubtareas = info.nivel_jerarquia === 'tarea' && Number(info.subtareas_count) > 0;
  const checkboxLabel = hasSubtareas
    ? `Confirmo eliminar también las ${info.subtareas_count} subtarea(s) asociada(s) en cascada.`
    : '';

  const ok = await showConfirm({
    title: `Eliminar ${info.codigo}`,
    message,
    warningNote: notes.join('\n\n'),
    checkboxLabel,
    variant: 'danger',
    confirmText: 'Eliminar definitivamente'
  });

  if (!ok) return false;

  try {
    await plannerApi.deleteSolicitud(info.id, { confirm_subtareas: hasSubtareas });
    return true;
  } catch (err) {
    await showAlert({
      title: 'No se pudo eliminar',
      message: err?.response?.data?.error || err.message,
      variant: 'warning'
    });
    return false;
  }
}
