# Manual de Usuario — Responsable

**Sistema:** DY Planner · Don Yeyo S.A.  
**Versión:** `v1.4.0`  
**Rol destinatario:** **Responsable** (líder de área / autorizador interno o externo designado)  
**Última actualización:** Diciembre 2026

---

## 1. Introducción

El rol **Responsable** está diseñado para jefaturas, coordinadores de área y autorizadores designados (incluso usuarios externos a la compañía cuando Sistemas los designa para autorizar un caso).

Tus principales funciones son:
- **Aprobar o desaprobar** solicitudes enviadas por colaboradores de tu equipo o en las que fuiste asignado como autorizador.
- **Hacer seguimiento** de las solicitudes de tu área y participar en la conversación tipo chat.
- **Cargar tus propias solicitudes** (estas **no requieren aprobación de área**: pasan directamente a estado **Nueva**, listas para ser clasificadas por Sistemas).

---

## 2. Acceso y Badge de Pendientes

Ingresás con Microsoft 365 (usuarios internos) o mediante **enlace firmado por correo** (si fuiste designado autorizador puntual).

- En el **portal**, cuando tenés solicitudes pendientes de tu decisión, aparece un **círculo numérico verde** junto a tu avatar (similar a mensajes pendientes).
- Al hacer clic en tu avatar o en el filtro rápido, podés acceder directamente a los casos pendientes de firma.

![Portal del Responsable con solicitudes del área e indicador de pendientes](./assets/06-responsable-portal.png)

---

## 3. Reglas de Aprobación Múltiple

Cuando Sistemas asigna uno o varios autorizadores a una solicitud, define uno de estos dos modos:

| Modo de aprobación | Cuándo queda **Aprobada** | Qué pasa si **1 solo autorizador rechaza** |
| :--- | :--- | :--- |
| **Al menos uno debe aprobar** (`cualquiera`) | Apenas **1** autorizador aprueba | Queda **Rechazada** de inmediato |
| **Todos deben aprobar** (`todos`) | Cuando **el 100%** de los autorizadores aprueba | Queda **Rechazada** de inmediato |

```mermaid
flowchart TD
    A["Solicitud asignada a\nAutorizador(es)"] --> B{"Decisión registrada"}
    B -- "Rechaza\n(motivo obligatorio)" --> R["Solicitud RECHAZADA\n(aplica en ambos modos)"]
    B -- "Aprueba" --> M{"¿Modo de aprobación?"}
    M -- "Al menos uno" --> OK["Solicitud APROBADA\n→ Pasa a Sistemas (Nueva)"]
    M -- "Todos" --> C{"¿Aprobaron todos\nlos asignados?"}
    C -- "Sí" --> OK
    C -- "No" --> W["Sigue Pendiente\nesperando firmas restantes"]
```

---

## 4. Aprobar o Desaprobar desde el Enlace por Correo (`/aprobar-email`)

Cuando sos designado como autorizador, recibís un correo electrónico con el detalle de la solicitud y dos enlaces firmados (**Aprobar** / **Desaprobar**):

1. Al abrir el enlace, ves una pantalla de confirmación segura (el enlace de solo lectura **no ejecuta la acción** hasta que presiones **Confirmar**).
2. Podés revisar el título, solicitante, prioridad, modo de aprobación, descripción enriquecida e incluso **capturas de pantalla embebidas** (con vista ampliada al hacer clic).
3. Si elegís **Aprobar**, el comentario es opcional.
4. Si elegís **Desaprobar**, **el motivo es obligatorio** (mínimo 3 caracteres).
5. Al confirmar aparece el modal de progreso bloqueante mientras se registra tu decisión y se notifica al solicitante y a Sistemas.

![Pantalla segura de aprobación/desaprobación por correo](./assets/07-responsable-aprobar-email.png)

> [!IMPORTANT]
> Los enlaces de correo tienen una vigencia limitada (por defecto **7 días**) y son de **un solo uso**. No los reenvíes a terceros.

---

## 5. Secuencia de Autorización y Notificaciones

```mermaid
sequenceDiagram
    actor Sol as Solicitante
    actor Resp as Responsable / Autorizador
    participant P as DY Planner
    participant Sis as Equipo de Sistemas

    Sol->>P: Crea solicitud
    P-->>Resp: Envía email con enlace firmado + alerta Push
    Resp->>P: Abre enlace /aprobar-email (solo lectura)
    Resp->>P: Confirma Aprobación o Rechazo (con motivo)
    P-->>Sol: Notifica resultado de la decisión
    P-->>Sis: Habilita caso en bandeja "Nueva" (si fue aprobada)
```

---

## 6. ¿Qué pasa si ya decidiste y cambiás de opinión?

Por integridad del flujo y trazabilidad, una vez que un Responsable o Autorizador externo registra **Aprobada** o **Rechazada** sobre una solicitud, **no puede revertir ese estado por su cuenta**.

- Si volvés a abrir el enlace de correo, verás un aviso claro indicando el estado que ya determinaste.
- Dentro de la app (en el portal o en `/tracking/:id`), al intentar modificar la decisión (botón **Cambiar estado**), se te mostrará el aviso:  
  *«Ya determinaste un estado (Aprobada / Rechazada) para esta solicitud. Si necesitás cambiar tu decisión, comunicate con el equipo de Sistemas para reabrir el caso.»*

![Aviso cuando un enlace ya fue utilizado o el estado ya fue determinado](./assets/08-responsable-ya-decidido.png)

---

## 7. Tabla de Doble Entrada: Estado vs. Acciones del Responsable

| Estado de la solicitud | Comentar / Adjuntar | Aprobar | Rechazar | Reabrir | Clasificar / Asignar Sistemas |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Pend. Aprobación** (área o asignado) | ✅ | ✅ | ✅ *(motivo obligatorio)* | ❌ | ❌ |
| **Nueva** (ya aprobada o propia) | ✅ | ❌ *(aviso contactar Sistemas)* | ❌ *(aviso contactar Sistemas)* | ❌ | ❌ |
| **En Análisis / En Progreso** | ✅ | ❌ | ❌ | ❌ | ❌ |
| **Rechazada** | ✅ | ❌ *(aviso contactar Sistemas)* | ❌ *(aviso contactar Sistemas)* | ❌ *(pedir a Sistemas)* | ❌ |
| **Resuelta / Cerrada** | ✅ | ❌ | ❌ | ❌ | ❌ |

---

## 8. Seguimiento, Relaciones y Carga de Solicitudes Propias

- Para seguir cualquier caso de tu área, ingresá desde el portal o por el enlace directo `/tracking/<ID>`.
- **Relaciones y bloqueos visibles:** en el portal (chips compactos) y en `/tracking/:id` (lista detallada) ves los vínculos registrados por Sistemas (*Bloquea a*, *Bloqueada por*, *Relacionada con*, etc.). Si tenés acceso al ítem destino, podés abrirlo con un clic; de lo contrario, se muestra como referencia informativa (código, título y estado).
- **Comentarios enriquecidos con capturas (`Ctrl+V`):** tanto al responder en el portal inline como en `/tracking/:id` (y al editar un comentario propio dentro de las **6 horas**), disponés de editor enriquecido, `Ctrl+Enter` para enviar y pegado directo de capturas desde el portapapeles.
- Los comentarios muestran un **borde izquierdo de color distinto por autor** para distinguir fácilmente tus mensajes, los del solicitante y las respuestas de Sistemas.
- Al cargar tus propias solicitudes desde `/nueva-solicitud`, podés **pegar capturas (`Ctrl+V`)** y adjuntar archivos normalmente; al ser Responsable, no requieren tu propia aprobación.
