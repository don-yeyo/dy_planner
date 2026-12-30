# DY Planner (`dy_planner`)

Sistema corporativo integral de **Don Yeyo S.A.** para la gestión de solicitudes de servicio, mesa de ayuda y planificación ágil de proyectos para cualquier área operativa (backlog, sprints, épicas, tareas, subtareas, tablero y objetivos con seguimiento continuo).

### Acceso para usuarios corporativos
- **Crear una nueva solicitud directo:** [`https://dy-planner.netlify.app/nueva-solicitud`](https://dy-planner.netlify.app/nueva-solicitud) *(si el colaborador aún no inició sesión, el portal preserva el enlace y lo redirige automáticamente al formulario tras autenticarse con Microsoft 365).*
- **Seguimiento directo de una solicitud (tracking):** [`https://dy-planner.netlify.app/tracking/<id>`](https://dy-planner.netlify.app/tracking/1) *(muestra únicamente los datos de la solicitud y debajo el historial de comentarios tipo chat).*
- **Crear ítem directo en Backlog:** [`https://dy-planner.netlify.app/backlog?new=backlog`](https://dy-planner.netlify.app/backlog?new=backlog) *(abre Backlog con el modal "Crear Épica, Tarea o Subtarea" ya preseleccionado en `Backlog`; también soporta `?new=<id>` o `?new=sprint-<id>`).*
- **Portal de seguimiento y solicitudes:** [`https://dy-planner.netlify.app`](https://dy-planner.netlify.app) *(para colaboradores externos a los equipos de Sistemas, abre directamente sus solicitudes sin Dashboard ni Drawer).*

---

## Características Principales

- **Autenticación Corporativa Microsoft 365 (Entra ID)**: SSO mediante `@azure/msal-react` en frontend y validación criptográfica JWKS RS256 en backend usando `@don-yeyo/security-kit`. Incluye **renovación proactiva del `idToken`** cuando falta menos de `VITE_TOKEN_REFRESH_MARGIN_SECONDS` (default 5 min), chequeo silencioso al volver a la pestaña (`visibilitychange`) y **reintento automático 1 vez ante `401`** con `forceRefresh: true` sin perder los borradores en pantalla.
- **Roles Exclusivos y Equipos Independientes**: Cada usuario posee un único rol base (`solicitante`, `responsable`, `hardware`, `software`, `gerencia`). El permiso `sysadmin` solo puede activarse como modificador sobre `software` (`Software y Consultoría`). Los dos equipos de Sistemas operan con tableros, sprints activos, backlog, objetivos, informes y auditoría independientes:
  - **Software y Consultoría** (nombre corto: *Desarrollo*)
  - **Hardware, Redes e Infraestructura** (nombre corto: *Técnico*)
  - **Gerencia**: rol externo con acceso de solo lectura a todos los equipos (selector de equipo), Dashboard, Solicitudes, Kanban, Backlog/Sprints, Objetivos e Informes; puede crear solicitudes, comentar y aprobar/rechazar pendientes de cualquier área, sin acceso a Configuraciones ni Auditoría.
  - **Derivación entre equipos**: los equipos de Sistemas pueden derivar una solicitud al otro equipo (se limpia el sprint y el asignado si no pertenece al equipo destino, y se deja registro automático). Si un técnico o desarrollador crea una solicitud dirigida al otro equipo, la ve marcada con su etiqueta diferenciada.
- **Notificadores, Reglas de Aprobación y Doble Instancia (Área → Sistemas)**:
  - Todo colaborador nuevo que ingresa por primera vez se crea automáticamente con **Sin área**, rol **`solicitante`** y sin responsable asignado.
  - **Opción A (Área):** solo el rol **`solicitante`** genera solicitudes en estado `Pend. Aprobación` (resoluble por su `responsable`, `gerencia` o Sistemas). Si un `sysadmin` promueve al usuario a `responsable` (o rol superior), sus solicitudes pendientes pasan automáticamente a estado **`Nueva`** (pendientes de aprobación por Sistemas).
  - **Triaje / Incorporación por Sistemas:** las solicitudes ingresadas por colaboradores externos nacen como `sin_clasificar` (visibles como *Solicitud sin clasificar* para ambos equipos de Sistemas, Gerencia y los Responsables/autorizadores asignados hasta ser aprobadas o rechazadas). Desde el listado o la ficha completa, el equipo de Sistemas cuenta con los botones **Aprobar** y **Rechazar** (con texto claro e idéntica lógica de acciones): el modal **Aprobar** permite elegir en qué se transforma (**Tarea**, **Épica** o **Subtarea** bajo una tarea abierta), destino (**Backlog** o **Sprint**), Prioridad Sistemas, Responsable y un comentario opcional **siempre visible para quien ingresó la solicitud**; el modal **Rechazar** (botón rojo **Rechazar**) exige un motivo también visible para el solicitante. Hasta ese momento, las solicitudes no aparecen en Backlog/Sprints ni en Kanban.
- **Alta, Edición y Eliminación de Usuarios**: Desde **Configuraciones → Usuarios y Rol**, los `sysadmin` pueden dar de alta usuarios manualmente (*Nombre y Apellido*, *Email corporativo* validado contra `ALLOWED_EMAIL_DOMAIN`, *Área* opcional y *Rol* exclusivo + *Sysadmin* si `software`), editarlos, desactivarlos/reactivarlos o eliminarlos (bloqueado con `409 Conflict` si tienen historial asociado).
- **Formulario Simplificado para Solicitantes y Gestión Avanzada**:
  - **Usuarios solicitantes:** wizard guiado en 2 pasos: primero selección obligatoria (sin valores preseleccionados) de equipo (*Software y Consultoría* vs *Hardware, Redes e Infraestructura*) y necesidad (*Proyecto nuevo* vs *Soporte / Ayuda*), y luego formulario limpio limitado a Área solicitante (lookup predictivo con creación automática de áreas nuevas), Prioridad, Título, Descripción y Adjuntos.
  - **Panel de gestión (Sistemas):** excluye *Nivel Ágil* (definido al aprobar) y el tipo *Subtarea* (las subtareas se gestionan como checklist o desde *Backlog y Sprints* sobre tareas abiertas); ordena los campos como Datos generales (*Fecha límite estimada*, *Prioridad solicitante* con badges de color unificados) → Título → Descripción → Solución propuesta → campos adicionales opcionales del tipo (textos largos a ancho completo) → Adjuntos.
- **Adjuntos Seguros, Subida por Bloques (Chunked) y Capturas desde Portapapeles (`Ctrl+V`)**: Carga múltiple secuencial (un archivo por vez) con compresión automática de imágenes en cliente, **subida por bloques (`POST /api/solicitudes/:id/adjuntos/chunk` y `/complete`, tabla `pl_upload_chunks`)** cuando un archivo supera `VITE_UPLOAD_CHUNK_THRESHOLD_MB` (evitando errores `413 Content Too Large` por el límite de payload de Netlify Functions y soportando hasta `UPLOAD_MAX_SIZE_MB`), manejo resiliente si falla un adjunto tras crear la solicitud, lista blanca/negra de extensiones (bloqueo estricto de `.exe`, scripts y dobles extensiones), verificación de firmas binarias ejecutables (`MZ`/`ELF`) y almacenamiento en SharePoint vía Power Automate (`STORAGE_DRIVER=sharepoint`), `db` o `local`. Además, permite **pegar capturas de pantalla directamente desde el portapapeles** en el editor de Descripción (con preview local inmediato, compresión WebP/JPEG en cliente, subida al enviar con `es_inline=1`, renderizado autenticado `<InlineAttachmentImage>` con Lightbox y acceso acotado por token en `/aprobar-email`) y en el compositor de comentarios.
- **Reapertura de Solicitudes Rechazadas y Aviso a Externos**: Cualquier integrante de los equipos de Sistemas puede **reabrir una solicitud rechazada** (`POST /api/solicitudes/:id/reabrir`), eligiendo opcionalmente si vuelve a solicitar aprobación a los autorizadores (generando nuevos enlaces firmados) o si queda habilitada directamente en Sistemas. Si un responsable o autorizador externo intenta cambiar una decisión ya registrada (en la app o mediante enlace de correo), el sistema informa (`409` y banner en pantalla) que ya determinó un estado y que puede comunicarse con el equipo de Sistemas para reabrir el caso.
- **Prioridad Dual**: El solicitante indica la prioridad solicitante y el equipo operativo define la prioridad definitiva en función de los objetivos de la empresa.
- **Portal Simplificado para Solicitantes y Seguimiento Tipo Chat**:
  - Los usuarios que **no pertenecen** a los equipos de Sistemas ingresan directamente a sus solicitudes (sin Dashboard ni Drawer), ordenadas de la más nueva a la más vieja, con header parametrizado (`VITE_PORTAL_HEADER_TITLE`, por defecto `Solicitudes Sistemas`), avatar circular limpio (con badge numérico verde estilo WhatsApp si hay aprobaciones pendientes) y únicamente búsqueda instantánea al teclear + botón **Nueva Solicitud**.
  - **2 columnas separadas de prioridad** (`Prioridad Solicitante` y `Prioridad Sistemas`), fechas/horas legibles en español (`es-AR`), y las **últimas 2 novedades visibles directamente** e indentadas bajo la columna *Solicitud / Título* con botón **Ver novedades anteriores**.
  - **Compositor tipo chat inline**: permite enviar comentarios con **negrita** (`**...**` / `Ctrl+B`), **subrayado** (`__...__` / `Ctrl+U`) y **archivos adjuntos** en cada solicitud.
  - **Enlace directo de tracking (`/tracking/:id`)**: vista enfocada con los datos de la solicitud y su hilo de conversación debajo.
  - **Notificaciones automáticas Email + Teams**: al registrar un comentario público por parte del equipo de Sistemas o al asignar **Prioridad Sistemas** o **Responsable**, el sistema notifica por email y Microsoft Teams al solicitante y al responsable de área.
- **Prioridades Unificadas, Dashboard con Rango de Fechas y Rendimiento**: Selector desplegable custom `PrioritySelect` y `PriorityBadge` con alto contraste en modo claro y oscuro (`Crítica`, `Alta`, `Media`, `Baja`). El Dashboard filtra por rango de fechas (`Último año` por defecto, semestre, trimestre, mes, semana o fechas específicas) y muestra la **Distribución por Estado** en gráfico de torta. Las notificaciones Email/Teams/Push se despachan en segundo plano en servidor standalone y los catálogos se cachean en servidor y cliente para respuestas rápidas.
- **Edición de Comentarios (sin eliminación)**: El autor puede editar cualquier comentario propio (no automático de sistema) hasta por `COMMENT_EDIT_WINDOW_HOURS` horas (por defecto `6`), quedando registrado en auditoría (`trg_pl_novedades_after_update`) y marcado como `(editado)`.
- **Gestión Ágil (Sprints, Backlog y Kanban Interactivo)**:
  - **Kanban**: Muestra **Tareas y Subtareas** estén o no en un Sprint por defecto; agrega filtro **`Sin sprint (Backlog)`** y switch **`Mostrar épicas`** para ver u ocultar Épicas en el Tablero. Cada card exhibe el **badge de Épica** (o de tarea padre si es Subtarea), chip `Sin sprint` cuando corresponde y el contador de **Checklist** (`☑ X/Y`). Zona punteada al arrastrar, reordenamiento (`orden_kanban`), auto-scroll, clic para abrir modal con **Checklist rápido editable** y **listado/creación de Subtareas completas**, avatar y filtro por persona asignada.
  - **Checklist vs. Subtareas completas**: el **Checklist** (`pl_solicitud_checklist`) es una lista de verificación rápida independiente dentro de cada Tarea o Subtarea. Las **Subtareas** (`nivel_jerarquia = 'subtarea'` con `padre_id`) son tareas completas hijas con título, descripción enriquecida y capturas, responsable asignado, prioridad, sprint opcional y novedades propias.
  - **Editor enriquecido en novedades y comentarios**: tanto en el compositor inline de listados/tracking (`CommentThread`), en la ficha completa (`SolicitudDetailPage`) como en el modal (`SolicitudDetailModal`), se permite formato enriquecido y **pegado directo de capturas de pantalla (`Ctrl+V`)** tanto al crear como al editar comentarios (`<= 6 hs`). Cuando un integrante de los equipos de Sistemas envía una novedad visible para el usuario (`respuesta_sistemas` o `avance`), el sistema muestra un **modal de confirmación** para evitar enviar notas internas por accidente; además, recuerda en el dispositivo (`localStorage`) el último tipo de novedad seleccionado.
- **Toggle de Notificaciones Web Push**: desde el menú del avatar, el botón alterna dinámicamente entre **Activar Notificaciones Push** y **Desactivar Notificaciones Push** según el estado real del dispositivo (`POST /api/notifications/subscribe` y `POST /api/notifications/unsubscribe`).
- **Ayuda y Manuales PDF por Rol**: al lado del avatar se ubica el botón de ayuda con ícono de salvavidas (`LifeBuoy`), que despliega el acceso directo para abrir o descargar el **manual en PDF** correspondiente al rol del usuario (servidos desde `VITE_MANUALS_BASE_URL`, default `/manuales`, copiados automáticamente al compilar PDFs con `node scripts/build-manuals-pdf.mjs`).
  - **Relaciones y bloqueos visibles para externos**: las relaciones (`Bloquea a`, `Bloqueada por`, `Relacionada con`, etc.) se visualizan también en las vistas de **Solicitantes**, **Responsables** y **Gerencia** (en `/tracking/:id` y como chips compactos en el portal), mostrando enlace clicable cuando el usuario tiene acceso al ítem destino o solo referencia informativa (código + título + estado) cuando no tiene permiso.
  - **Sprints y Backlog**: Fechas legibles (`es-AR`), secciones separadas (**Sprints** apilados arriba y **Backlog** debajo), **épicas ocultas por defecto** con switch **Mostrar épicas** (con título resaltado en color distintivo al mostrarlas), creación de **Subtareas** solo bajo tareas **abiertas**, reordenamiento persistente (`orden_backlog`), deep-link `/backlog?new=backlog` y **eliminación con confirmación estricta** (constraint `409` en épicas con tareas; advertencia irreversible en tareas, aviso de objetivos vinculados y checkbox obligatorio para eliminar subtareas en cascada; todo auditado).
  - **Auto-cierre de Épicas por Trigger SQL**: Cuando todas las tareas de una épica se cierran (o se elimina la última tarea abierta), triggers MySQL (`trg_pl_solicitudes_epica_autoclose_upd` / `_del` + cola `pl_epica_cierre_pendiente`) cierran automáticamente la épica en estado `RESUELTA` dejando registro en novedades y auditoría.
- **Configuración de Catálogos y Listas Desplegables con Protección FK**: En **Configuraciones → Catálogos y Listas**, los administradores pueden crear, editar y eliminar Áreas Corporativas, Tipos de Solicitud y las opciones de listas desplegables dinámicas (`Sistema / Aplicación afectada`, `Cantidad de usuarios impactados`, etc.). El backend bloquea con `409 Conflict` cualquier eliminación de un registro u opción que ya esté asignado en solicitudes, usuarios, reglas de aprobación o notificaciones, y al renombrar una opción actualiza automáticamente las solicitudes asociadas.
- **Zona de Peligro (`Danger Area`, solo `sysadmin`)**: Pestaña dedicada en **Configuraciones → Zona de Peligro** (`GET /api/configuraciones/reset-summary` y `POST /api/configuraciones/reset-operativo`) para vaciar de forma selectiva datos operativos (Solicitudes, Tareas/Épicas/Subtareas, Sprints, Objetivos e Historial de informes/notificaciones) conservando siempre maestros, usuarios, roles, listas desplegables, configuraciones y **Auditoría**. Objetivos e historial de informes/notificaciones solo se habilitan cuando se selecciona también **Tareas, Épicas y Subtareas** para respetar restricciones referenciales. Exige escribir exactamente **`vaciar`** y registra la operación en `pl_auditoria` (`sistema_mantenimiento` / `reset_operativo`).
- **Manuales de Usuario por Rol (`v1.4.0`)**: En [`manuales/`](./manuales/README.md) se incluyen manuales completos en **`.md` y `.pdf`** para **Solicitante**, **Responsable**, **Técnico** (*Hardware, Redes e Infraestructura*), **Desarrollo** (*Software y Consultoría*), **Gerencia** y **Sysadmin**, con capturas generadas vía Playwright, diagramas Mermaid y tablas de doble entrada (regenerables con `node scripts/capture-manual-screenshots.mjs` y `node scripts/build-manuals-pdf.mjs`).
- **Bypass de Simulación de Usuarios (Solo Dev en `localhost`)**: Con `NODE_ENV=development` y `ALLOW_DEV_MOCK_AUTH=true` en `server/.env` (y `APP_SECRET` configurado), únicamente desde loopback (`localhost` / `127.0.0.1`) se habilitan `GET /api/dev/users` y `POST /api/dev/impersonate` (tokens firmados HMAC-SHA256) para probar la app como cualquier usuario activo desde el Login o el menú del Header (`DEV SIM`). En producción ambos endpoints devuelven `404`.
- **Objetivos Continuos**: Seguimiento con fecha de inicio editable, finalización con fecha de fin configurable (por defecto la fecha actual), filtro por objetivos no finalizados al mes/año seleccionado, múltiples propietarios, log cronológico de novedades, estados configurables por variable de entorno (`OBJETIVOS_ESTADOS`), diferenciación visual respecto al ejecutor de cada tarea asociada y creación directa de Épicas/Tareas ya vinculadas.
- **Informes y Gerencia**: Reporte de avances por rango de fechas basado en novedades, tablero gerencial, exportación CSV, impresión PDF y envío por email/Teams a destinatarios configurados.
- **Auditoría por Triggers SQL**: Trazabilidad de inserciones, actualizaciones y eliminaciones en la tabla `auditoria`. `Sysadmin` visualiza el historial completo; los equipos `software` y `hardware` acceden únicamente a tablas operativas (`solicitudes`, `novedades`, `sprints`, `objetivos`) de su propio equipo; `gerencia` y roles externos no tienen acceso.
- **UX Corporativa + Desktop 80% + Mobile Compacto + Modal de Progreso + PWA**: Modo claro/oscuro persistido (`dy_theme`), escala proporcional optimizada al 80% en desktop, header compacto en mobile (sin texto ni badge de versión para liberar espacio), modal bloqueante global con spinner y mensaje contextual durante envíos de formularios y operaciones de escritura al servidor (sin parpadeo en flujos multi-paso y configurable mediante `VITE_LOADING_MODAL_DELAY_MS`), grillas convertibles en tarjetas en mobile (`<= 768px`) y PWA instalable.

---

## Requisitos y Stack

- **Node.js** `>= 20` y `npm >= 10`
- **MySQL 8.0+** (para persistencia productiva; incluye driver `DB_DRIVER=memory` para pruebas rápidas sin BD)
- **Backend**: Express 5, `@don-yeyo/security-kit`, `mysql2/promise`, `zod`, `multer`, `nodemailer`, `web-push`, `serverless-http`
- **Frontend**: React 19, Vite 6, `vite-plugin-pwa`, `lucide-react`, `@azure/msal-react`, Vanilla CSS con tokens corporativos Don Yeyo

---

## Instalación y Desarrollo Local

1. Instalar dependencias del monorepo (`root`, `server` y `client`):
   ```bash
   npm run install-all
   ```
2. Copiar las plantillas de entorno:
   - `server/.env.template` -> `server/.env`
   - `client/.env.template` -> `client/.env`
   - `.env.template` -> `.env` (solo si usás Docker Compose)
3. (Opcional si usás MySQL) Inicializá tablas con prefijo (`DB_TABLE_PREFIX`, default `pl_`) y maestras:
   ```bash
   npm run db:init
   # Opcional: poblar con datos realistas para visualizar pantallas
   npm run db:seed-demo
   # Para vaciar solicitudes ficticias conservando tablas maestras:
   npm run db:reset-demo
   ```
   Alternativamente podés ejecutar `schema.sql` directo en MySQL 8.0+. Para probar sin MySQL, configurá `DB_DRIVER=memory` en `server/.env`.
4. Iniciar frontend y backend simultáneamente con hot-reload:
   ```bash
   npm run dev
   ```
   - Frontend: `http://localhost:5173`
   - Backend API: `http://localhost:5000/api`

---

## Variables de Entorno

### Backend (`server/.env`)

| Variable | Descripción | Ejemplo / Default |
| :--- | :--- | :--- |
| `NODE_ENV` | Entorno de ejecución (`development` \| `production` \| `test`) | `development` |
| `PORT` | Puerto HTTP del servidor Express | `5000` |
| `DB_DRIVER` | Driver de repositorio (`mysql` \| `memory`) | `mysql` |
| `DB_TABLE_PREFIX` | Prefijo de tablas MySQL (validado alfanumérico/`_`) | `pl_` |
| `DB_HOST` | Host de MySQL | `localhost` |
| `DB_PORT` | Puerto de MySQL | `3306` |
| `DB_USER` | Usuario de MySQL | `dy_planner_user` |
| `DB_PASS` | Contraseña de MySQL | *(secreto)* |
| `DB_NAME` | Base de datos MySQL | `dy_planner_db` |
| `DB_SSL_REJECT_UNAUTHORIZED` | Validación TLS de BD (si `DB_USE_SSL=true`) | `true` |
| `AZURE_AD_TENANT_ID` | Tenant ID de Microsoft Entra ID | UUID del tenant |
| `AZURE_AD_CLIENT_ID` | Client ID de la App registrada en Entra ID | UUID de la app |
| `ALLOWED_EMAIL_DOMAIN` | Dominio corporativo permitido | `donyeyo.com.ar` |
| `AUTHORIZED_EMAILS` | Lista blanca CSV opcional de emails | *(vacío)* |
| `CORS_ALLOWED_ORIGINS` | Orígenes permitidos separados por coma (sin `*`) | `http://localhost:5173` |
| `APP_SECRET` | Secreto de firma interna (mínimo 32 caracteres) | *(secreto)* |
| `ALLOW_DEV_MOCK_AUTH` | Bypass local y simulación de usuarios únicamente en `development`/`test` sobre `localhost` | `false` |
| `DEV_MOCK_USER_EMAIL` | Email simulado en dev mock | `gabriel@donyeyo.com.ar` |
| `DEV_MOCK_USER_NAME` | Nombre simulado en dev mock | `Gabriel Tonelli` |
| `DEV_MOCK_USER_ROLES` | Roles CSV simulados en dev mock | `software,sysadmin` |
| `STORAGE_DRIVER` | Almacenamiento de adjuntos (`sharepoint` \| `db` \| `local`) | `sharepoint` |
| `ENABLE_SHAREPOINT_UPLOAD` | Habilita subida a SharePoint vía Power Automate | `true` |
| `SHAREPOINT_FQDN` | Sitio base de SharePoint corporativo | `https://donyeyosa416-my.sharepoint.com` |
| `SHAREPOINT_SITE_PATH` | Ruta relativa del sitio en SharePoint | `sites/Administracin` |
| `SHAREPOINT_FOLDER_PATH` | Carpeta destino dentro de Documentos compartidos | `Planner` |
| `POWERAUTOMATE_UPLOAD_URL` | Flow Power Automate de subida de adjuntos | *(URL HTTPS)* |
| `POWERAUTOMATE_DOWNLOAD_URL` | Flow Power Automate de descarga de adjuntos | *(URL HTTPS)* |
| `POWERAUTOMATE_DOWNLOAD_METHOD` | Método del flow de descarga (`POST` \| `GET`) | `POST` |
| `SHAREPOINT_TLS_REJECT_UNAUTHORIZED` | Validación TLS en dev (forzado `true` en prod) | `true` |
| `UPLOAD_DIR` | Carpeta local de adjuntos si `STORAGE_DRIVER=local` | `./uploads` |
| `UPLOAD_MAX_SIZE_MB` | Tamaño máximo por archivo adjunto en MB | `10` |
| `ALERTA_SMTP_HOST` | Host SMTP para envío de notificaciones e informes | `smtp-mail.outlook.com` |
| `ALERTA_SMTP_PORT` | Puerto SMTP (`587` STARTTLS / `465` SSL) | `587` |
| `ALERTA_SMTP_USER` | Usuario SMTP | `notificaciones@donyeyo.com.ar` |
| `ALERTA_SMTP_PASSWORD` | Contraseña SMTP | *(secreto)* |
| `ALERTA_SMTP_NAME` | Nombre del remitente | `DY Planner - Sistemas Don Yeyo` |
| `ALERTA_SMTP_SUBJECT` | Prefijo de asunto para correos del sistema | `ℹ️ Soporte y Proyectos de Sistemas` |
| `ALERTA_EMAIL_REMITENTE` | Email remitente | `notificaciones@donyeyo.com.ar` |
| `ALERTA_EMAIL_DESTINO` | Email destino fallback | `gerencia@donyeyo.com.ar` |
| `ALERTA_SMTP_TLS_MIN_VERSION` | Versión mínima TLS SMTP | `TLSv1.2` |
| `ALERTA_SMTP_TIMEOUT_MS` | Timeout de conexión SMTP (ms) | `20000` |
| `SMTP_TLS_REJECT_UNAUTHORIZED` | Validación TLS SMTP en dev (forzado `true` en prod) | `true` |
| `TEAMS_ENABLED` | Habilitar envío de Adaptive Cards a Microsoft Teams | `false` |
| `TEAMS_WEBHOOK_URL` | URL HTTPS oficial del Incoming Webhook de Teams | *(vacío)* |
| `VAPID_SUBJECT` | Identificador VAPID para Web Push | `mailto:sistemas@donyeyo.com.ar` |
| `VAPID_PUBLIC_KEY` | Clave pública VAPID | *(opcional)* |
| `VAPID_PRIVATE_KEY` | Clave privada VAPID | *(secreto)* |
| `APP_PUBLIC_URL` | URL pública del portal para enlaces en emails/Teams | `http://localhost:5173` |
| `OBJETIVOS_ESTADOS` | Estados posibles para Objetivos separados por comas | `Pendiente, En Progreso, Standby, Bloqueado, En Pruebas, Completado, Descartado` |
| `WORKFLOW_ENFORCE_TRANSITIONS` | Si es `true`, valida `workflow_transiciones` al cambiar estados (default `false` = libre) | `false` |
| `COMMENT_EDIT_WINDOW_HOURS` | Ventana en horas para editar comentarios propios | `6` |
| `APPROVAL_TOKEN_TTL_DAYS` | Vigencia en días de los enlaces firmados de aprobación/rechazo por email | `7` |
| `EMAIL_REPLY_TO_ADDRESS` | Casilla monitoreada de Sistemas para `Reply-To` en novedades con destinatarios externos | *(opcional)* |
| `EMAIL_INBOUND_WEBHOOK_SECRET` | Secreto de la cabecera `X-Webhook-Secret` para `POST /api/webhooks/email-reply` | *(secreto)* |
| `ALLOW_SYSADMIN_IMPERSONATION` | Habilita simulación autenticada temporal en producción (requiere JWT real M365) | `false` |
| `IMPERSONATION_ALLOWED_EMAILS` | Lista blanca CSV de emails autorizados a simular (vacío = solo rol `sysadmin`) | *(opcional)* |
| `DEV_SIM_TTL_HOURS` | Duración en horas del token firmado de simulación dev local | `12` |
| `IMP_SIM_TTL_HOURS` | Duración en horas del token firmado de simulación en producción | `4` |

### Frontend (`client/.env` — Solo variables públicas `VITE_*`)

| Variable | Descripción | Ejemplo / Default |
| :--- | :--- | :--- |
| `VITE_API_URL` | URL base del backend API | `http://localhost:5000/api` |
| `VITE_COMPANY_NAME` | Nombre de la empresa en UI | `Don Yeyo S.A.` |
| `VITE_APP_TITLE` | Título del sistema en Header y Drawer (equipo Sistemas) | `DY Planner` |
| `VITE_PORTAL_HEADER_TITLE` | Título del Header para solicitantes externos a Sistemas | `Solicitudes Sistemas` |
| `VITE_AZURE_CLIENT_ID` | Client ID público de Entra ID | UUID de la app |
| `VITE_AZURE_TENANT_ID` | Tenant ID público de Entra ID | UUID del tenant |
| `VITE_AZURE_REDIRECT_URI` | URI de retorno MSAL | `http://localhost:5173` |
| `VITE_ENABLE_VERSION_CHECK` | Habilitar chequeo periódico de versión | `true` |
| `VITE_VERSION_CHECK_INTERVAL` | Intervalo de chequeo en ms | `300000` |
| `VITE_LOADING_MODAL_DELAY_MS` | Retardo en ms antes de mostrar el modal bloqueante global en peticiones cortas (`0` = inmediato) | `150` |
| `VITE_MOCK_AUTH` | Modo mock exclusivo en desarrollo Vite | `false` |
| `VITE_ENABLE_USER_IMPERSONATION` | Muestra el selector "Simular usuario" en producción para cuentas autorizadas por el backend | `false` |
| `VITE_VAPID_PUBLIC_KEY` | Clave pública VAPID para suscripción push | *(opcional)* |
| `VITE_MANUALS_BASE_URL` | Ruta base pública desde donde se sirven los manuales PDF por rol | `/manuales` |
| `VITE_UPLOAD_MAX_SIZE_MB` | Tamaño máximo por archivo adjunto en el selector del cliente (MB) | `10` |
| `VITE_UPLOAD_CHUNK_THRESHOLD_MB` | Umbral (MB) a partir del cual se activa la subida por bloques | `3` |
| `VITE_UPLOAD_CHUNK_SIZE_MB` | Tamaño de cada bloque (MB) en subidas grandes (para Netlify Functions) | `2.5` |
| `VITE_MSAL_CACHE_LOCATION` | Caché de sesión MSAL en el navegador (`sessionStorage` \| `localStorage`) | `sessionStorage` |
| `VITE_TOKEN_REFRESH_MARGIN_SECONDS` | Margen en segundos antes del vencimiento del `idToken` para refrescarlo silenciosamente | `300` |

---

## Scripts de Calidad, Pruebas y Seguridad

```bash
npm run check:secrets   # Verifica que no existan archivos .env, llaves ni secretos en Git
npm run lint            # ESLint 9 sobre el frontend (prohíbe alert/confirm/prompt)
npm run test:unit       # Tests unitarios del backend con node --test y MemoryRepository
npm run test:e2e        # Pruebas E2E Playwright (Desktop Chrome + Mobile Pixel 5)
npm run build           # Build de producción Vite + Service Worker PWA
npm run test:ci         # Pipeline completo de validación
```

---

## Despliegue

### Repositorio GitHub y Continuous Deployment en Netlify
- **Repositorio**: `https://github.com/don-yeyo/dy_planner` (privado, rama principal **`main`**).
- **Netlify (`https://dy-planner.netlify.app`)**: El archivo `netlify.toml` publica `client/dist`, compila con Node 20 y enruta `/api/*` hacia `netlify/functions/api.js` (usando `serverless-http` y bundler `esbuild`). Con Continuous Deployment conectado a `don-yeyo/dy_planner` (rama `main`), cada `push` o `merge` a `main` dispara automáticamente el build y despliegue en producción.
- Para adjuntos en entorno serverless se recomienda `STORAGE_DRIVER=sharepoint` (vía Power Automate) o `db`.

### Integración de Respuestas por Email (Power Automate)
- Las novedades enviadas por Sistemas admiten **destinatarios externos** con `[DY-XXXX]` en el asunto y `Reply-To` configurable (`EMAIL_REPLY_TO_ADDRESS`).
- Ver guía paso a paso y esquema JSON del flujo en [docs/power_automate_email_inbound.md](docs/power_automate_email_inbound.md).

### Docker / Express Standalone
```bash
# Levantar API + MySQL local parametrizados
docker compose --profile local-db up -d --build
```
