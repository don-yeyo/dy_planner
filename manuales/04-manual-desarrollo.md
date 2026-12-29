# Manual de Usuario — Software y Consultoría (Desarrollo)

**Sistema:** DY Planner · Don Yeyo S.A.  
**Versión:** `v1.4.0`  
**Rol destinatario:** **Software y Consultoría** (nombre corto: **Desarrollo**)  
**Última actualización:** Diciembre 2026

---

## 1. Alcance del Rol Desarrollo

El equipo **Software y Consultoría** lidera la atención funcional, desarrollo de software, integraciones y proyectos digitales:

- Nuevos desarrollos web/móviles, APIs, automatizaciones (Power Automate) y mantenimiento de Appsheets.
- Relevamiento, planificación, diseño y despliegue de aplicaciones.
- Configuración, soporte, actualización y mantenimiento del ERP y software de terceros.
- Implementaciones, capacitaciones y soporte funcional de sistemas.

> [!NOTE]
> El rol **Software y Consultoría** es independiente de *Sysadmin*. **Solo** algunos integrantes designados de Desarrollo tienen activado el permiso adicional `sysadmin` (ver [Manual de Sysadmin](./06-manual-sysadmin.md)).

---

## 2. Dashboard y Seguimiento por Rango de Fechas

Al ingresar accedés al **Dashboard** del equipo **Software y Consultoría**:
- Selector de rango de fechas (`Último año` por defecto, semestre, trimestre, mes, semana o fechas específicas).
- Resumen del **Sprint Activo** con fechas legibles (`es-AR`).
- Gráfico de torta **Distribución por Estado** y métricas de carga operativa.

![Dashboard operativo del equipo de Desarrollo](./assets/09-sistemas-dashboard.png)

---

## 3. Jerarquía Ágil y Auto-Cierre de Épicas

DY Planner organiza el trabajo de Desarrollo en una jerarquía clara con cierre automático de épicas mediante triggers SQL en MySQL:

```mermaid
erDiagram
    OBJETIVO ||--o{ SOLICITUD : "vincula (N:M)"
    EPICA ||--o{ TAREA : "agrupa"
    TAREA ||--o{ SUBTAREA : "hija completa (padre_id)"
    SOLICITUD ||--o{ CHECKLIST : "pl_solicitud_checklist"
    SPRINT ||--o{ TAREA : "opcional"
    SOLICITUD ||--o{ NOVEDAD : "historial enriquecido"
    SOLICITUD ||--o{ ADJUNTO : "SharePoint / inline"
    SOLICITUD ||--o{ AUTORIZADOR : "firma email/portal"
```

- **Auto-cierre de Épicas:** cuando todas las tareas vinculadas a una épica pasan a un estado final (o se elimina la última tarea abierta), los triggers SQL cierran automáticamente la épica en **`RESUELTA`** dejando constancia en novedades y auditoría.
- **Checklist rápido vs. Subtareas completas:**
  - El **Checklist rápido** (`pl_solicitud_checklist`) almacena ítems breves de verificación dentro de cualquier Tarea o Subtarea y se resume como contador `☑ X/Y` en el Tablero.
  - Las **Subtareas** (`nivel_jerarquia = 'subtarea'` con `padre_id`) son **tareas completas hijas** con título, descripción enriquecida + capturas (`Ctrl+V`), persona asignada, prioridad, sprint opcional, checklist propio y novedades propias (se crean desde `+ Nueva Subtarea` en el panel de subtareas de la tarea padre, desde Backlog o al incorporar una solicitud).

---

## 4. Gestión de Solicitudes, Triaje y Reapertura

Desde **Solicitudes** ves los ingresos de *Software y Consultoría* y los que ingresan como **`sin_clasificar`**:

- **Edición rápida inline:** título, estado, prioridad Sistemas, responsable y equipo destino.
- **Derivación a Hardware:** si un caso corresponde a redes, equipos o infraestructura física, derivarlo limpia automáticamente el sprint de Desarrollo y deja registro.
- **Incorporar (Triaje):** transforma una solicitud en **Épica**, **Tarea** o **Subtarea** (bajo una tarea abierta), definiendo modalidad (*Soporte* o *Proyecto*), destino (**Backlog** o **Sprint**), prioridad y ejecutor.
- **Reabrir solicitud rechazada:** botón **Reabrir** visible en grilla, ficha y modal; permite elegir si vuelve a solicitar firma a los autorizadores (con nuevos enlaces firmados) o queda habilitada directamente para Desarrollo.

![Bandeja de Solicitudes con edición inline y botones de triaje](./assets/10-sistemas-solicitudes.png)

### Flujo de trabajo de incorporación y cierre

```mermaid
sequenceDiagram
    actor U as Usuario / Solicitante
    actor D as Desarrollo (Software)
    participant A as Autorizadores
    participant DB as MySQL (pl_*)

    U->>D: Solicitud nueva (con capturas Ctrl+V)
    opt Requiere autorización adicional
        D->>A: Asigna autorizadores (al menos uno / todos)
        A-->>D: Aprueba o rechaza vía /aprobar-email
    end
    D->>DB: Incorporar como Tarea en Sprint / Épica
    D->>DB: Mueve en Tablero y marca subtareas
    D->>DB: Cierra última tarea de la Épica
    DB->>DB: Trigger auto-cierra la Épica en RESUELTA
    D-->>U: Notificación Email + Teams + Push
```

---

## 5. Ficha Detallada y Comunicación con Externos

- **Capturas pegadas en línea (`Ctrl+V`)** con vista ampliada (`lightbox`).
- **Asociar / Desasociar Épica** desde la ficha de una tarea o de una épica.
- **Novedades con editor enriquecido, capturas (`Ctrl+V`) y bordes por autor:** disponible tanto en la ficha (`/solicitudes/:id`), en el modal del Tablero como en los listados (ámbar para nota privada interna; gris neutro para avisos automáticos).
- **Relaciones y bloqueos visibles para externos:** las relaciones establecidas se muestran también a **Solicitantes**, **Responsables** y **Gerencia** (enlace clicable cuando tienen acceso al destino o referencia informativa de código + título + estado cuando no).
- **Destinatarios externos en novedades:** enviá actualizaciones a proveedores o terceros y recibí sus respuestas directamente en el hilo cuando responden al correo conservando `[DY-XXXX]`.
- **Edición de comentarios propios:** disponible durante **6 horas** con el mismo editor enriquecido y pegado de capturas (auditada y etiquetada como `(editado)`).

![Ficha detallada de tarea o solicitud en Desarrollo](./assets/11-sistemas-ficha-detalle.png)

---

## 6. Tablero (Kanban)

- Muestra **Tareas y Subtareas** por defecto **estén o no en un Sprint** (el selector permite elegir **`Todos (con y sin sprint)`**, **`Sin sprint (Backlog)`** o un sprint específico).
- **Switch `Mostrar épicas`:** desactivado por defecto; al activarlo muestra las Épicas en el Tablero con **borde izquierdo violeta**.
- Cada tarjeta incluye badge de **Épica**, badge **`Padre: DY-XXXX`** (en subtareas), chip **`Sin sprint`** (cuando no pertenece a ningún sprint), avatar de asignado, prioridad unificada y contador de **Checklist rápido (`☑ X/Y`)**.
- Drag & Drop vertical (reordenamiento `orden_kanban`) y horizontal entre estados, con zona punteada de destino, auto-scroll y **flechas laterales sticky**.
- El botón de avance rápido de estado vive al pie de la tarjeta para evitar desbordes.
- Si un desarrollador necesita probar cambios sin restricción de flujo de estados, el entorno permite parametrizar `WORKFLOW_ENFORCE_TRANSITIONS=false` (valor por defecto).

![Tablero Kanban interactivo de Desarrollo](./assets/12-sistemas-tablero.png)

---

## 7. Sprints y Backlog (con enlace directo)

- Enlace directo para crear ítems ya posicionados en Backlog: **`/backlog?new=backlog`** (también admite `?new=<sprint_id>` o `?new=sprint-<id>`).
- **Épicas ocultas por defecto**; activá el switch **Mostrar épicas** para visualizarlas con color destacado.
- **Asignación de Épica inline** desde la fila de cada tarea.
- **Borrado seguro:**
  - Épicas con tareas bloqueadas (`409`).
  - Tareas con subtareas requieren checkbox de confirmación irreversible y advierten sobre vínculos con Objetivos.

![Vista de Sprints apilados y Backlog](./assets/13-sistemas-backlog-sprints.png)

---

## 8. Objetivos Continuos

- Gestioná objetivos de evolución de software sin límite mensual: fecha de inicio, múltiples propietarios, log cronológico de novedades, estados configurables (`OBJETIVOS_ESTADOS`) y fecha de finalización.
- Creá Épicas o Tareas directamente desde el objetivo para que queden vinculadas automáticamente.

![Gestión de Objetivos continuos](./assets/14-sistemas-objetivos.png)

---

## 9. Informes y Auditoría Operativa

- En **Informes**, exportá avances en **CSV**, imprimí en **PDF** o enviá resúmenes por email y Teams.
- En **Auditoría**, visualizás el historial operativo (`solicitudes`, `novedades`, `sprints`, `objetivos`) de **Software y Consultoría**. Si además tenés el modificador **Sysadmin**, accedés a la Auditoría global completa y a **Configuraciones**.

![Informes y métricas operativas](./assets/15-sistemas-informes.png)

---

## 10. Tabla de Doble Entrada: Dónde se Gestiona cada Nivel Ágil

| Nivel Ágil | Visible en Solicitudes | Visible en Backlog / Sprints | Visible en Tablero (Kanban) | Permite crear desde Nueva Solicitud |
| :--- | :---: | :---: | :---: | :---: |
| **Solicitud** | ✅ | ❌ *(hasta incorporar)* | ❌ *(hasta incorporar)* | ✅ |
| **Épica** | ✅ | Con switch *Mostrar épicas* | Con switch *Mostrar épicas* (y como badge en Tareas) | Al incorporar |
| **Tarea** | ✅ | ✅ | ✅ *(con o sin sprint)* | Al incorporar / Backlog |
| **Subtarea** | ✅ | ✅ *(bajo tarea abierta)* | ✅ *(tarjeta con badge `Padre: DY-XXXX`)* | Desde Tarea padre / Backlog |
| **Checklist rápido** | ❌ | ❌ | Contador `☑ X/Y` (editable en modal) | Dentro de Tarea / Subtarea |
