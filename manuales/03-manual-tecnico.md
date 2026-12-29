# Manual de Usuario — Hardware, Redes e Infraestructura (Técnico)

**Sistema:** DY Planner · Don Yeyo S.A.  
**Versión:** `v1.4.0`  
**Rol destinatario:** **Hardware, Redes e Infraestructura** (nombre corto: **Técnico**)  
**Última actualización:** Diciembre 2026

---

## 1. Alcance del Rol Técnico

El equipo **Hardware, Redes e Infraestructura** atiende solicitudes de soporte técnico y gestiona proyectos de infraestructura física y corporativa:

- Cableado estructurado, redes, Wi-Fi, VPN y enlaces.
- Máquinas virtuales, servidores, backups y monitoreo.
- Administración de Microsoft 365 y altas/bajas de usuarios Windows.
- Formateo, reparación y provisión de equipamiento informático e impresoras.
- Cámaras de vigilancia, control de acceso y periféricos de planta.

El equipo opera con **su propio Dashboard, Solicitudes, Tablero, Sprints, Backlog, Objetivos, Informes y Auditoría operativa**, independientes del equipo *Software y Consultoría*.

---

## 2. Dashboard Operativo

Al iniciar sesión ingresás al **Dashboard** de tu equipo. Incluye:
- **Filtro por rango de fechas:** `Último año` (por defecto), semestre, trimestre, mes, semana o fechas personalizadas.
- **Indicadores clave (KPIs):** solicitudes pendientes, en curso, sprint activo (fechas legibles `es-AR`) y objetivos vigentes.
- **Distribución por Estado (gráfico de torta):** lectura rápida de la carga operativa actual.

![Dashboard operativo de Sistemas con rango de fechas y gráfico de torta](./assets/09-sistemas-dashboard.png)

---

## 3. Ciclo de Vida de una Solicitud en Sistemas

```mermaid
flowchart LR
    A["Ingreso externo\n(sin_clasificar)"] --> B["Ambos equipos\nven el caso"]
    B --> C{"Clasificación /\nDerivación"}
    C -- "Hardware" --> D["Bandeja Técnico"]
    C -- "Software" --> E["Bandeja Desarrollo"]
    D --> F["Aprobar e incorporar\n(Tarea / Épica / Subtarea)"]
    F --> G["Backlog o Sprint"]
    G --> H["Tablero (Kanban)"]
    H --> I["Resuelta / Cerrada"]
    D -. "Rechazar" .-> R["Rechazada"]
    R -. "Reabrir solicitud\n(opcional: pedir nueva firma)" .-> D
```

---

## 4. Bandeja de Solicitudes y Triaje

Desde **Solicitudes** podés gestionar todos los ingresos asignados a tu equipo **más** los que ingresan como **`sin_clasificar`** (para que ningún pedido quede sin atender):

- **Edición inline:** tocá el **título**, **estado**, **prioridad Sistemas**, **persona asignada** o **equipo** para modificarlos sin salir de la grilla.
- **Clasificar / Derivar al otro equipo:** al derivar un caso a *Software y Consultoría*, el sistema **limpia automáticamente el Sprint** y el asignado si no pertenece al equipo destino, y deja constancia en el historial.
- **Aprobar e incorporar (Triaje):** cuando una solicitud está en estado `Nueva` o `Pend. Aprobación`, presioná **Incorporar** para transformarla en:
  - **Tarea** (puede vincularse a una Épica), **Épica** o **Subtarea** (bajo una tarea abierta).
  - Definir equipo (**Hardware** o **Software**), modalidad (**Soporte** o **Proyecto**), destino (**Backlog** o **Sprint**), **Prioridad Sistemas** y **Responsable**.
- **Reabrir solicitud rechazada:** si una solicitud está `Rechazada`, aparece el botón **Reabrir** (en la grilla, ficha o modal). Podés agregar un motivo opcional y elegir con un checkbox si **vuelve a pedir aprobación a los autorizadores** (regenerando tokens firmados por email) o si queda habilitada directamente para trabajar en Sistemas.

![Grilla de Solicitudes de Sistemas con edición inline e incorporación](./assets/10-sistemas-solicitudes.png)

---

## 5. Ficha Detallada, Autorizadores y Respuestas a Externos

En `/solicitudes/:id` tenés el control completo del caso:

- **Descripción enriquecida y capturas inline:** podés ver y ampliar (`lightbox`) las capturas pegadas por el usuario desde `Ctrl+V`.
- **Autorizadores múltiples:** agregá uno o más responsables/autorizadores (incluso **alta rápida de usuarios externos**) y elegí modo *Al menos uno debe aprobar* o *Todos deben aprobar*. Se envían correos con enlaces firmados de un solo uso.
- **Línea de tiempo de novedades con editor enriquecido y capturas (`Ctrl+V`):** tanto en la ficha completa (`/solicitudes/:id`), en el modal del Tablero como en el compositor inline de listados, podés dar formato enriquecido y **pegar capturas de pantalla directamente desde el portapapeles** (al crear o al editar una novedad). Los bordes izquierdos se colorean por participante (ámbar para **Nota privada IT**, gris para avisos automáticos).
- **Relaciones y bloqueos:** los vínculos creados aquí (*Bloquea a*, *Bloqueada por*, *Relacionada con*, etc.) también se muestran a **Solicitantes**, **Responsables** y **Gerencia** (como enlace si tienen acceso al destino o como referencia informativa si no).
- **Destinatarios externos en novedades:** al enviar una novedad podés incluir correos externos; estos pueden responder directamente al correo conservando `[DY-XXXX]` en el asunto y su respuesta queda encadenada automáticamente en el historial vía webhook de Power Automate.
- **Edición de comentarios:** solo tus propios comentarios no automáticos, hasta **6 horas** después de enviados (con soporte de editor enriquecido y pegado de capturas).

![Ficha detallada de una solicitud con gestión, autorizadores y novedades](./assets/11-sistemas-ficha-detalle.png)

---

## 6. Tablero (Kanban de Tareas y Subtareas)

El **Tablero** muestra **Tareas y Subtareas** por defecto **estén o no asignadas a un Sprint** (no hace falta crear un sprint para trabajar en el Tablero):

- **Filtro de Sprint ampliado:** el selector incluye **`Todos (con y sin sprint)`** y **`Sin sprint (Backlog)`** para enfocar rápidamente tareas sueltas o de un sprint puntual.
- **Switch `Mostrar épicas`:** desactivado por defecto para mantener limpia la vista; al activarlo, las Épicas aparecen en el Tablero identificadas con **borde izquierdo violeta**.
- **Chips y badges claros:** cada tarjeta muestra su **badge de Épica**, el badge **`Padre: DY-XXXX`** si es una Subtarea, el chip **`Sin sprint`** cuando no pertenece a ningún sprint y el contador de **Checklist rápido (`☑ X/Y`)**.
- **Drag & Drop con scroll automático:** al arrastrar cerca de los bordes la pantalla se desplaza sola, y muestra una zona punteada donde caerá la tarjeta.
- **Flechas laterales sticky:** botones flotantes izquierda/derecha para navegar columnas sin bajar hasta la barra horizontal.
- **Modal de detalle completo:** al hacer clic en una tarjeta podés gestionar su **Checklist rápido**, ver o crear **Subtareas completas (`+ Nueva Subtarea`)** y registrar novedades enriquecidas con capturas (`Ctrl+V`) sin abandonar el Tablero.
- **Reordenamiento persistente:** arrastrá tarjetas arriba/abajo dentro de una columna para priorizar el orden.

![Tablero Kanban interactivo con filtros, badge de épica, sin sprint y checklist](./assets/12-sistemas-tablero.png)

### Diferencia entre Checklist rápido y Subtareas completas

| Característica | Checklist rápido (`pl_solicitud_checklist`) | Subtarea completa (`nivel_jerarquia = 'subtarea'`) |
| :--- | :--- | :--- |
| **Propósito** | Lista ágil de verificación dentro de una Tarea o Subtarea | Ítem hijo con entidad propia y seguimiento independiente |
| **Campos propios** | Texto y tilde completado/pendiente | Título, descripción enriquecida + capturas, asignado, prioridad, sprint opcional, checklist propio y novedades propias |
| **Visible en Tablero (Kanban)** | Como contador `☑ X/Y` en la tarjeta | Como tarjeta independiente con badge `Padre: DY-XXXX` |
| **Dónde se crea / edita** | Dentro de la ficha o modal de la Tarea/Subtarea | Botón `+ Nueva Subtarea` en la ficha/modal de la Tarea padre, Backlog o al incorporar una solicitud |

---

## 7. Sprints y Backlog

- **Secciones separadas:** arriba se muestran los **Sprints apilados** ocupando todo el ancho; debajo el **Backlog**.
- **Épicas ocultas por defecto:** activá el switch **Mostrar épicas** para visualizarlas con título resaltado en color distintivo.
- **Creación directa en Backlog:** enlace rápido `/backlog?new=backlog`.
- **Reasignar o quitar Épica inline:** clic sobre el badge de épica o su crucecita (`×`).
- **Eliminación controlada:**
  - Una **Épica** con tareas asociadas no puede eliminarse (`409`).
  - Una **Tarea** con subtareas exige marcar un checkbox confirmando el borrado en cascada (y advierte si está vinculada a un Objetivo). Todo queda auditado.

![Sección Sprints y Backlog con switch de épicas](./assets/13-sistemas-backlog-sprints.png)

---

## 8. Objetivos Continuos

Los **Objetivos** no se limitan a un mes calendario:
- Podés editar título, **fecha de inicio**, **estado** (configurable por `OBJETIVOS_ESTADOS`), **múltiples propietarios** (distintos del ejecutor de cada tarea) y **finalizarlos** estableciendo una fecha de fin.
- Cuentan con su propio **log de novedades** (con bordes por autor).
- Podés vincular épicas/tareas existentes o usar el botón de creación directa para que ya nazcan asociadas al objetivo.

![Vista de Objetivos continuos con propietarios y log de novedades](./assets/14-sistemas-objetivos.png)

---

## 9. Informes y Auditoría Operativa

### Informes y exportación
Generá reportes de avances por rango de fechas, área, solicitud o técnico asignado; exportá a **CSV**, imprimí en **PDF** o enviá por correo y Microsoft Teams.

![Pantalla de Informes y tablero gerencial](./assets/15-sistemas-informes.png)

### Auditoría de tu equipo
Como **Técnico**, en **Auditoría** ves únicamente los registros operativos (`solicitudes`, `novedades`, `sprints`, `objetivos`) pertenecientes a tu equipo **Hardware, Redes e Infraestructura**. No tenés acceso a Configuraciones ni a la Auditoría global de sistema.

![Vista de Auditoría operativa con filtros por tabla y operación](./assets/16-sistemas-auditoria.png)

---

## 10. Tabla de Doble Entrada: Acciones sobre Solicitudes e Ítems Ágiles

| Acción | Solicitud `sin_clasificar` | Solicitud `hardware` | Solicitud `software` | Tarea / Subtarea | Épica |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Ver / Comentar | ✅ | ✅ | ✅ *(etiqueta otro equipo)* | ✅ | ✅ |
| Clasificar / Derivar | ✅ | ✅ | Solo si la creó / derivación | ✅ | ✅ |
| Incorporar (Triaje) | ✅ *(obliga elegir equipo)* | ✅ | Solo equipo Software | N/A | N/A |
| Reabrir si está rechazada | ✅ | ✅ | Solo equipo Software | — | — |
| Eliminar (con confirm.) | — | — | — | ✅ *(checkbox si tiene subtareas)* | ✅ *(si no tiene tareas)* |
