# Manual de Usuario — Gerencia

**Sistema:** DY Planner · Don Yeyo S.A.  
**Versión:** `v1.4.0`  
**Rol destinatario:** **Gerencia** (visión ejecutiva multi-equipo)  
**Última actualización:** Diciembre 2026

---

## 1. Propósito del Rol Gerencia

El rol **Gerencia** ofrece una vista **ejecutiva y transversal de ambos equipos de Sistemas** (*Software y Consultoría* y *Hardware, Redes e Infraestructura*) sin riesgo de modificar accidentalmente la planificación técnica ni la configuración del sistema:

- **Visualización total:** Dashboard, Solicitudes, Tablero, Backlog/Sprints, Objetivos e Informes de **todos** los equipos (con selector de alcance).
- **Aprobación / Rechazo transversal:** facultad para aprobar o rechazar solicitudes pendientes de **cualquier área**.
- **Participación directa:** puede crear solicitudes nuevas y comentar en el seguimiento de cualquier caso usando el **editor enriquecido con pegado de capturas (`Ctrl+V`)**.
- **Relaciones y bloqueos visibles:** en las solicitudes (`/tracking/:id` y chips compactos en el portal) visualiza los vínculos registrados por Sistemas (*Bloquea a*, *Bloqueada por*, *Relacionada con*, etc.), con enlace directo cuando corresponde o referencia informativa de código + título + estado.
- **Protección de operación:** Tablero, Backlog, Sprints y Objetivos se muestran en **modo solo lectura**, y no tiene acceso a **Configuraciones** ni **Auditoría**.

---

## 2. Dashboard Ejecutivo Multi-Equipo

En el **Dashboard**, usá el **selector de equipo** en la parte superior para alternar entre:
- **Todos los equipos** (vista consolidada de Don Yeyo S.A.).
- **Software y Consultoría (Desarrollo)**.
- **Hardware, Redes e Infraestructura (Técnico)**.

También podés filtrar el período de análisis (`Último año` por defecto, semestre, trimestre, mes, semana o fechas exactas) y revisar el gráfico de torta **Distribución por Estado**.

![Dashboard ejecutivo de Gerencia con selector de equipo](./assets/17-gerencia-dashboard.png)

---

## 3. Aprobaciones Gerenciales y Regla de Reapertura

Como Gerencia, cuando una solicitud está en estado **Pend. Aprobación**, podés **Aprobarla** o **Rechazarla** (con motivo obligatorio) desde la grilla de Solicitudes o desde su vista de detalle.

> [!IMPORTANT]
> Al igual que para los Responsables externos, una vez que se determina un estado (**Aprobada** o **Rechazada**) sobre una solicitud, el sistema bloquea cambios posteriores directos y te indica que te comuniques con el equipo de **Sistemas** si necesitás **reabrir** el caso.

```mermaid
flowchart TD
    G["Gerencia"] --> D["Dashboard multi-equipo\n(Todos / Software / Hardware)"]
    G --> S["Solicitudes\n(ver todas + aprobar/rechazar pendientes)"]
    G --> K["Tablero Kanban\n(Solo lectura)"]
    G --> B["Backlog y Sprints\n(Solo lectura)"]
    G --> O["Objetivos continuos\n(Solo lectura)"]
    G --> I["Informes y Gerencia\n(CSV / PDF / Email / Teams)"]
    G -. "Bloqueado" .- X1["Configuraciones / Usuarios / Danger Area"]
    G -. "Bloqueado" .- X2["Auditoría del sistema"]
```

---

## 4. Tablero en Modo Solo Lectura

Al ingresar al **Tablero**, se muestra la etiqueta **Solo lectura · Gerencia**. Podés:
- Filtrar por persona asignada, texto o Sprint (incluyendo **`Todos (con y sin sprint)`** y **`Sin sprint (Backlog)`**).
- Activar o desactivar el switch **`Mostrar épicas`** para inspeccionar épicas en el Tablero (borde violeta).
- Desplazarte entre columnas con las flechas sticky.
- Hacer clic en cualquier tarjeta (Tarea, Subtarea o Épica) para abrir el **modal de detalle**, leer su descripción enriquecida, ver capturas ampliadas (`lightbox`), consultar el **checklist rápido** y **subtareas completas**, ver relaciones y dejar un comentario enriquecido con capturas (`Ctrl+V`).
- No podés arrastrar tarjetas ni cambiar estados/prioridades técnicas.

![Tablero Kanban en modo solo lectura para Gerencia](./assets/18-gerencia-tablero-readonly.png)

---

## 5. Informes Ejecutivos y Exportación

En **Informes y Gerencia** podés:
- Consultar avances consolidados por rango de fechas, área, equipo o persona asignada.
- Exportar la tabla completa en **CSV** para análisis en Excel/Power BI.
- Imprimir el resumen ejecutivo o disparar el envío por **Email** y **Microsoft Teams** a los destinatarios configurados.

![Tablero de Informes y Gerencia](./assets/15-sistemas-informes.png)

---

## 6. Matriz de Acceso del Rol Gerencia

| Módulo | Ver | Comentar / Aprobar pendientes | Crear / Editar / Reordenar | Eliminar |
| :--- | :---: | :---: | :---: | :---: |
| **Dashboard** | ✅ Todos | — | ❌ | ❌ |
| **Solicitudes** | ✅ Todas | ✅ | Solo crear nuevas | ❌ |
| **Tablero (Kanban)** | ✅ Solo lectura | ✅ Comentar en modal | ❌ | ❌ |
| **Backlog y Sprints** | ✅ Solo lectura | — | ❌ | ❌ |
| **Objetivos** | ✅ Solo lectura | — | ❌ | ❌ |
| **Informes y Gerencia** | ✅ Todos | ✅ Exportar CSV / Enviar | ❌ | ❌ |
| **Auditoría** | ❌ | ❌ | ❌ | ❌ |
| **Configuraciones / Zona de Peligro** | ❌ | ❌ | ❌ | ❌ |
