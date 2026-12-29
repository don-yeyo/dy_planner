# Manual de Usuario — Solicitante

**Sistema:** DY Planner · Don Yeyo S.A.  
**Versión:** `v1.4.0`  
**Rol destinatario:** **Solicitante** (colaboradores externos a Sistemas y usuarios externos autorizados)  
**Última actualización:** Diciembre 2026

---

## 1. Introducción

Como **Solicitante**, DY Planner te ofrece un portal limpio y directo para **cargar necesidades** (soporte técnico, ERP, equipamiento, mejoras o nuevos proyectos), **pegar capturas de pantalla** directamente desde el portapapeles y **seguir la conversación** con el equipo responsable sin pantallas técnicas innecesarias.

> [!NOTE]
> Cuando ingresás al sistema por primera vez con tu cuenta corporativa de Microsoft 365, se te asigna automáticamente el rol **Solicitante**. Si aún no tenés un Responsable de área asignado, el equipo de Sistemas puede asignarlo o clasificar tu solicitud.

---

## 2. Acceso al Sistema

1. Abrí el navegador en la dirección del portal corporativo (`https://dy-planner.netlify.app`).
2. Para ir directamente al formulario de carga podés usar: `https://dy-planner.netlify.app/nueva-solicitud`.
3. Hacé clic en **Iniciar sesión con Microsoft 365** e ingresá tus credenciales de Don Yeyo S.A.
4. El sistema recuerda el enlace original y te redirige automáticamente al terminar el inicio de sesión.

![Pantalla de inicio de sesión corporativa de DY Planner](./assets/01-login.png)

---

## 3. Flujo de una Solicitud

El siguiente diagrama muestra el recorrido completo de un pedido desde que lo creás hasta su resolución:

```mermaid
flowchart TD
    A["Solicitante ingresa a /nueva-solicitud"] --> B["Completa Título, Prioridad,\nDescripción (texto + capturas Ctrl+V) y Adjuntos"]
    B --> C["Envía solicitud (modal de progreso bloqueante)"]
    C --> D{"¿Requiere aprobación\nde Responsable?"}
    D -- "Sí" --> E["Estado: Pend. Aprobación\n(se notifica al Responsable)"]
    D -- "No" --> F["Estado: Nueva\n(sin clasificar para Sistemas)"]
    E --> G{"Decisión del\nResponsable"}
    G -- "Aprueba" --> F
    G -- "Rechaza" --> H["Estado: Rechazada\n(notificación con motivo)"]
    F --> I["Sistemas clasifica equipo,\nincorpora a Backlog/Sprint y resuelve"]
    I --> J["Estado: Resuelta / Cerrada\n(notificación Email + Teams + Push)"]
    H -. "Si corresponde" .-> K["Solo Sistemas puede\nreabrir la solicitud"]
    K --> F
```

---

## 4. Tu Portal de Solicitudes (Vista Principal)

Al iniciar sesión, como **Solicitante** ingresás directamente a tu lista de solicitudes (sin Dashboard ni menú lateral), ordenadas de la más nueva a la más vieja:

- **Header superior:** muestra el título configurable (por defecto **Solicitudes Sistemas**), el botón de **modo claro / oscuro** y tu **avatar circular** (al tocarlo ves tu nombre y la opción **Cerrar sesión**).
- **Buscador instantáneo:** filtra tus solicitudes mientras vas escribiendo (por código, título, descripción, estado o asignado).
- **Prioridad dual en columnas separadas:** ves tanto la **Prioridad Solicitante** (la que indicaste al crearla) como la **Prioridad Sistemas** (la asignada por el equipo operativo).
- **Relaciones y bloqueos visibles:** si tu solicitud está relacionada con otra tarea, épica o pedido (*Bloquea a*, *Bloqueada por*, *Relacionada con*, etc.), ves chips informativos compactos en la fila.
- **Últimas 2 novedades visibles:** cada fila despliega automáticamente sus últimos 2 comentarios indentados debajo del título, con botón **Ver novedades anteriores** si hay más historial.
- **Botón Nueva Solicitud:** acceso directo para cargar un nuevo pedido.

![Portal simplificado del Solicitante](./assets/02-solicitante-portal.png)

---

## 5. Cómo Crear una Nueva Solicitud

El formulario del Solicitante es simple, limpio y en un solo paso:

1. Hacé clic en **Nueva Solicitud**.
2. Completá el **Título** resumido y seleccioná tu **Prioridad solicitante** (`Baja`, `Media`, `Alta` o `Crítica`).
3. En **Descripción**, explicá el detalle usando el editor enriquecido (titulares, negrita, subrayado, colores seguros, listas y tablas).
4. **Pegar capturas de pantalla (`Ctrl+V`):** podés sacar una captura (`Win + Shift + S` en Windows o desde el celular) y pegarla directamente en la descripción. El sistema la comprime automáticamente en tu navegador y la sube de forma segura a SharePoint cuando presionás **Enviar Solicitud**.
5. Si necesitás sumar archivos (PDF, Excel, Word, imágenes, ZIP — máx. **10 MB**), tocá **Adjuntar archivos**.
6. Presioná **Enviar Solicitud**: aparecerá una **pantalla de progreso con spinner** (*"Enviando solicitud..."*, *"Subiendo capturas de pantalla..."*, *"Subiendo archivos adjuntos..."*). **Aguardá sin cerrar la pestaña** hasta ver la confirmación con el número de código `DY-XXXX`.

![Formulario simplificado de Nueva Solicitud en Desktop](./assets/03-solicitante-nueva-solicitud.png)

### Carga desde dispositivos móviles (PWA)

El formulario y el botón **Adjuntar archivos** están adaptados a pantallas pequeñas para evitar desbordes horizontales. También podés instalar la app desde el navegador (*"Agregar a la pantalla de inicio"*).

![Formulario de Nueva Solicitud en vista móvil](./assets/05-solicitante-mobile.png)

> [!TIP]
> Para evitar adjuntar archivos ejecutables peligrosos, el sistema bloquea automáticamente extensiones como `.exe`, `.bat`, `.ps1`, `.js`, `.cmd` y dobles extensiones.

---

## 6. Prioridades y Significado

| Prioridad | Color visual | Cuándo elegirla |
| :--- | :--- | :--- |
| **Crítica** | Rojo intenso | Operación completamente detenida sin alternativa manual (afecta facturación, planta o acceso global). |
| **Alta** | Naranja | Impacto importante en tu trabajo o sector con plazo urgente. |
| **Media** | Azul / Ámbar | Necesidad habitual que no impide continuar operando con una alternativa temporal. |
| **Baja** | Gris / Verde | Mejora deseable, consulta o ajuste sin urgencia inmediata. |

---

## 7. Seguimiento Directo (`/tracking/:id`), Relaciones y Comentarios tipo Chat

Cada solicitud tiene un enlace único para compartir o guardar en favoritos: `https://dy-planner.netlify.app/tracking/<ID>`.

- **Relaciones y bloqueos visibles:** tanto en `/tracking/:id` (lista detallada) como en el portal (chips compactos), podés ver con qué otros ítems se relaciona tu solicitud (*Bloquea a*, *Bloqueada por*, *Relacionada con*, etc.).
  - Si tenés permiso para ver el ítem destino, aparece como **enlace clicable** hacia `/tracking/<ID>`.
  - Si pertenece a otro usuario o equipo sin acceso directo, se muestra como **referencia solo informativa** (código, título y estado), sin generar errores de acceso.
- **Borde de color por participante:** cada persona en la conversación tiene un color distinto en el borde izquierdo de sus comentarios para seguir fácilmente quién dijo qué (los avisos automáticos del sistema aparecen en gris neutro).
- **Compositor enriquecido tipo chat (compacto):** disponible tanto en el portal inline como en `/tracking/:id`. Escribí tu mensaje con formato enriquecido:
  - **Negrita:** `Ctrl + B` (o botón de barra).
  - **Subrayado:** `Ctrl + U` (o botón de barra).
  - **Listas y estilos seguros:** soporte de formato enriquecido sanitizado en el servidor.
  - **Adjuntar archivos o pegar captura (`Ctrl + V`):** directamente dentro del cuadro de texto (se comprime y sube a SharePoint al enviar o guardar).
  - **Enviar rápido:** `Ctrl + Enter`.
- **Editar un comentario propio:** podés corregirlo con el mismo **editor enriquecido y pegado de capturas (`Ctrl + V`)** hasta **6 horas** después de enviarlo (quedará marcado como `(editado)`). No es posible eliminar comentarios.
- **Ampliar capturas:** hacé clic sobre cualquier captura embebida en la descripción o en un comentario para abrirla en pantalla completa (**lightbox**) o descargarla.

![Vista de seguimiento directo /tracking/:id](./assets/04-solicitante-tracking.png)

---

## 8. Notificaciones Automáticas

```mermaid
sequenceDiagram
    actor U as Solicitante
    participant P as DY Planner
    participant S as Equipo de Sistemas
    participant N as Email / Teams / Push

    U->>P: Envía nueva solicitud (con capturas y adjuntos)
    P->>N: Notifica creación (y pedido de aprobación si aplica)
    S->>P: Asigna Prioridad Sistemas / Responsable
    P->>N: Avisa al Solicitante y Responsable de área
    S->>P: Responde en el hilo de comentarios
    P->>N: Envía correo con enlace a /tracking/:id + alerta Push
    U->>P: Responde en el chat (o pega nueva captura)
```

| Evento | Email | Teams | Web Push |
| :--- | :---: | :---: | :---: |
| Creación de solicitud | ✅ | Según config. | ✅ |
| Aprobación / Rechazo | ✅ | — | ✅ |
| Respuesta pública de Sistemas | ✅ | ✅ | ✅ |
| Asignación de Prioridad Sistemas o Responsable | ✅ | ✅ | ✅ |
| Reapertura por Sistemas | ✅ | ✅ | ✅ |

---

## 9. Preguntas Frecuentes

- **¿Puedo elegir el equipo de Sistemas (Software o Hardware) al crear una solicitud?** No hace falta: todas las solicitudes externas ingresan como *Sin clasificar* para que el equipo de Sistemas las derive correctamente al área técnica indicada.
- **¿Por qué no puedo cancelar o aprobar mi propia solicitud?** Las aprobaciones corresponden a tu **Responsable de área**, **Gerencia** o **Sistemas**. Si cometiste un error al cargar, dejá un comentario en el hilo avisando al equipo.
- **¿Qué pasa si pego una captura y después cierro la página sin enviar?** Nada queda guardado ni huérfano en SharePoint: las capturas se suben recién al presionar **Enviar Solicitud**.
