# Manual de Usuario — Sysadmin

**Sistema:** DY Planner · Don Yeyo S.A.  
**Versión:** `v1.4.0`  
**Rol destinatario:** **Sysadmin** (modificador de administración exclusivo sobre *Software y Consultoría*)  
**Última actualización:** Diciembre 2026

---

## 1. Arquitectura General y Alcance de Sysadmin

El permiso **Sysadmin** **no es un rol base aislado**: solo puede habilitarse sobre usuarios que pertenezcan a **Software y Consultoría (`software`)**. Otorga acceso total sin restricciones a:

- **Configuraciones del sistema** (parámetros, SMTP, Teams, Push, adjuntos, informes periódicos).
- **Gestión completa de Usuarios, Roles y usuarios externos.**
- **Notificadores y Reglas de Aprobación.**
- **Catálogos y Listas Desplegables con protección FK.**
- **Auditoría global completa** (incluyendo cambios en usuarios, catálogos y mantenimientos).
- **Zona de Peligro (Danger Area)** para reinicio operativo selectivo.

```mermaid
flowchart TB
    subgraph Frontend ["Frontend React + Vite + PWA (Netlify)"]
        UI["DY Planner SPA v1.4.0\n(@azure/msal-react)"]
    end
    subgraph Auth ["Seguridad e Identidad"]
        AAD["Microsoft Entra ID\n(JWKS RS256)"]
    end
    subgraph Backend ["API Express / Netlify Functions"]
        API["@don-yeyo/security-kit\nRBAC + Validación Zod"]
    end
    subgraph Integraciones ["Servicios Corporativos"]
        SP["SharePoint\n(Power Automate Upload/Download)"]
        INB["Email Inbound Webhook\n(Power Automate)"]
        NOT["SMTP Outlook · Teams Workflows\nWeb Push VAPID"]
    end
    subgraph Data ["Persistencia"]
        DB["MySQL 8 (pl_*)\n27 tablas + Triggers Auditoría"]
    end

    UI <--> AAD
    UI <--> API
    API <--> DB
    API <--> SP
    INB --> API
    API --> NOT
```

---

## 2. Configuraciones Generales, Informes, Teams y Adjuntos

Desde **Configuraciones → General, Informes, Teams y Adjuntos** administrás:
- **Emails para informes periódicos y gerenciales** (lista separada por coma).
- **Política de adjuntos:** tamaño máximo (MB), extensiones permitidas y extensiones bloqueadas (`.exe`, scripts, etc.).
- **Activación de canales:** Email al responder, Teams al crear, Teams al responder.
- **Botones de prueba:** disparo directo de correo SMTP de prueba, tarjeta Teams de prueba y Web Push.

![Configuraciones generales, notificaciones y adjuntos](./assets/19-sysadmin-config-general.png)

---

## 3. Gestión de Usuarios, Roles Exclusivos y Usuarios Externos

En **Configuraciones → Usuarios y Rol**:
- **Alta manual** sin esperar a que el usuario ingrese por primera vez (*Nombre y Apellido*, *Email*, *Área* opcional, *Rol* exclusivo y checkbox **Otorgar permisos de Sysadmin** solo si `software`).
- **Promoción automática de pendientes:** si promovés a un `solicitante` a `responsable` (o rol superior), sus solicitudes pendientes pasan automáticamente a estado `Nueva`.
- **Usuarios externos** (dominio distinto a `ALLOWED_EMAIL_DOMAIN`): el backend y la UI **restringen sus roles únicamente a `solicitante` o `responsable`**, impidiendo asignar `hardware`, `software`, `gerencia` o `sysadmin`.
- **Integridad al eliminar:** no se puede eliminar al propio usuario en sesión (`400`) ni a usuarios con historial asociado (`409`); en ese caso usá **Desactivar**.

![Gestión de usuarios, roles exclusivos y acciones alineadas](./assets/20-sysadmin-usuarios.png)

---

## 4. Notificadores, Reglas de Aprobación y Catálogos con Protección FK

### Catálogos y Listas Desplegables
En **Configuraciones → Catálogos y Listas** podés crear, renombrar y eliminar:
- **Áreas Corporativas**
- **Tipos de Solicitud** (incluyendo SLA objetivo en horas)
- **Opciones de listas desplegables dinámicas** (por ejemplo *Sistema / Aplicación afectada* o *Cantidad de usuarios impactados*). Al renombrar una opción se actualizan automáticamente las solicitudes existentes; al intentar eliminar un valor en uso el backend devuelve **`409 Conflict`**.

![Administración de catálogos y listas desplegables con protección FK](./assets/21-sysadmin-catalogos.png)

---

## 5. Auditoría Global Completa

A diferencia de *Técnico* y *Desarrollo* (que solo ven tablas operativas de su equipo), **Sysadmin** visualiza en **Auditoría** los registros de **todas las tablas**, incluyendo:
- Cambios en `usuarios`, `areas`, `tipos_solicitud`, `configuraciones`, `reglas_aprobacion`.
- Auto-cierre de épicas por trigger SQL.
- Ediciones de comentarios (`trg_pl_novedades_after_update`).
- Registros de **`sistema_mantenimiento` / `reset_operativo`** ejecutados desde la Zona de Peligro.

> [!IMPORTANT]
> La tabla `pl_auditoria` es inmutable desde la aplicación y **nunca se vacía**, ni siquiera al ejecutar el reinicio operativo.

![Auditoría global completa del sistema](./assets/16-sistemas-auditoria.png)

---

## 6. Zona de Peligro (Danger Area) — Reinicio Operativo Selectivo

Exclusiva de **Sysadmin**, accesible en **Configuraciones → Zona de Peligro**. Permite limpiar datos de prueba o reiniciar el ciclo operativo **sin perder jamás maestros ni usuarios**:

- **Siempre preservados:** usuarios, roles, áreas, tipos de solicitud, listas desplegables, reglas de aprobación, notificadores, configuraciones y **Auditoría**.
- **Bloques seleccionables:**
  1. **Solicitudes** (ingresos, sus comentarios, autorizadores, checklist y adjuntos).
  2. **Tareas, Épicas y Subtareas** (Backlog, Tablero, sus comentarios, checklist `pl_solicitud_checklist`, relaciones y adjuntos).
  3. **Sprints** (si no se borran las tareas, las desvincula del sprint automáticamente).
  4. **Objetivos** *(habilitado solo cuando también se selecciona Tareas, Épicas y Subtareas para respetar restricciones de integridad)*.
  5. **Historial de informes y notificaciones** (`notificaciones_log`) *(habilitado solo cuando también se selecciona Tareas, Épicas y Subtareas)*.
- **Doble confirmación obligatoria:** al presionar **Vaciar datos seleccionados...**, se abre un modal donde debés escribir exactamente la palabra **`vaciar`** (en minúsculas o mayúsculas). Hasta que no coincida, el botón **Confirmar vaciado** permanece deshabilitado.
- **Trazabilidad obligatoria:** la operación queda registrada en `pl_auditoria` con `tabla_nombre = 'sistema_mantenimiento'`, `registro_id = 'reset_operativo'`, usuario actor, opciones marcadas y cantidad de registros eliminados.

![Pestaña Zona de Peligro con checkboxes dependientes y conteo de registros](./assets/22-sysadmin-danger-area.png)

```mermaid
flowchart TD
    A["Sysadmin abre\nConfiguraciones → Zona de Peligro"] --> B["Selecciona bloques a vaciar"]
    B --> C{"¿Incluye Tareas,\nÉpicas y Subtareas?"}
    C -- "No" --> D["Objetivos e Historial de informes\npermanecen deshabilitados"]
    C -- "Sí" --> E["Se habilitan Objetivos e\nHistorial de informes"]
    D --> F["Clic en Vaciar datos seleccionados..."]
    E --> F
    F --> G["Modal exige escribir\nexactamente 'vaciar'"]
    G --> H["Transacción SQL:\n• Limpia FKs cruzadas\n• Borra solo lo seleccionado\n• Conserva maestros y usuarios\n• Registra evento en pl_auditoria"]
```

---

## 7. Variables de Entorno Críticas (Referencia Rápida)

| Variable | Ámbito | Propósito |
| :--- | :--- | :--- |
| `DB_TABLE_PREFIX` | Server | Prefijo de tablas MySQL (default `pl_`). |
| `ALLOWED_EMAIL_DOMAIN` | Server | Dominio corporativo; emails fuera de este dominio quedan restringidos a `solicitante`/`responsable`. |
| `STORAGE_DRIVER` | Server | `sharepoint` (Power Automate), `db` o `local`. |
| `APPROVAL_TOKEN_TTL_DAYS` | Server | Vigencia en días de los enlaces firmados de aprobación por email (default `7`). |
| `EMAIL_INBOUND_WEBHOOK_SECRET` | Server | Secreto `X-Webhook-Secret` para respuestas entrantes desde Power Automate. |
| `OBJETIVOS_ESTADOS` | Server | Estados disponibles para Objetivos separados por comas. |
| `WORKFLOW_ENFORCE_TRANSITIONS` | Server | Si es `true`, exige respetar `workflow_transiciones` (default `false`). |
| `COMMENT_EDIT_WINDOW_HOURS` | Server | Horas disponibles para editar comentarios propios (default `6`). |
| `ALLOW_SYSADMIN_IMPERSONATION` | Server | Habilita simulación autenticada temporal en producción (requiere JWT real M365 + `IMPERSONATION_ALLOWED_EMAILS`). |
| `VITE_PORTAL_HEADER_TITLE` | Client | Título mostrado en el header para usuarios externos a Sistemas. |
| `VITE_LOADING_MODAL_DELAY_MS` | Client | Retardo (ms) antes de mostrar el modal bloqueante global con spinner (default `150`). |

---

## 8. Matriz Completa de Permisos de los 6 Roles

| Capacidad | Solicitante | Responsable | Técnico | Desarrollo | Gerencia | Sysadmin |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| Crear solicitud | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Aprobar / rechazar pendientes | ❌ | ✅ Área/asig. | ✅ Equipo | ✅ Equipo | ✅ Todas | ✅ Todas |
| Reabrir solicitud rechazada | ❌ | ❌ | ✅ | ✅ | ❌ | ✅ |
| Gestionar Tablero (con/sin sprint + Épicas) / Checklist / Subtareas | ❌ | ❌ | ✅ | ✅ | 👁️ | ✅ |
| Gestionar Backlog / Sprints / Objetivos | ❌ | ❌ | ✅ | ✅ | 👁️ | ✅ |
| Relaciones y bloqueos visibles | 👁️ | 👁️ | ✅ | ✅ | 👁️ | ✅ |
| Editor enriquecido y capturas (`Ctrl+V`) en novedades | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Informes y exportación CSV | ❌ | ❌ | ✅ | ✅ | ✅ | ✅ |
| Auditoría operativa (su equipo) | ❌ | ❌ | ✅ | ✅ | ❌ | ✅ |
| Auditoría global completa | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| Usuarios, Catálogos y Configuraciones | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| Zona de Peligro (confirmar `"vaciar"`) | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
