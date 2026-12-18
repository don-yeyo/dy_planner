# DY Planner (`dy_planner`)

Sistema corporativo integral de **Don Yeyo S.A.** para la gestión de solicitudes de servicio, mesa de ayuda (soporte software, hardware e infraestructura) y planificación ágil de proyectos del equipo de Sistemas (backlog, sprints, épicas, tareas, subtareas, tablero Kanban y objetivos mensuales).

---

## Características Principales

- **Autenticación Corporativa Microsoft 365 (Entra ID)**: SSO mediante `@azure/msal-react` en frontend y validación criptográfica JWKS RS256 en backend usando `@don-yeyo/security-kit`.
- **RBAC Multi-Rol**: Un usuario puede combinar múltiples roles (`solicitante`, `responsable`, `sysadmin`, `hardware`, `software`, `helpdesk`, `proyectos`).
- **Notificadores y Reglas de Aprobación**: Asociación de colaboradores con líderes/supervisores notificados ante nuevas solicitudes y respuestas, con aprobación obligatoria configurable por usuario, área o tipo de solicitud.
- **Formulario Inteligente**: Campos dinámicos definidos en `esquema_campos_json` que se adaptan automáticamente al tipo de solicitud seleccionado (Soporte Software, Hardware, Infraestructura/Accesos, Nuevo Proyecto, Épica, Tarea, Subtarea).
- **Adjuntos Seguros**: Carga múltiple de archivos con lista blanca/negra de extensiones (bloqueo estricto de `.exe`, scripts y dobles extensiones), verificación de firmas binarias ejecutables (`MZ`/`ELF`) y almacenamiento configurable (`local` o `db`).
- **Prioridad Dual**: El solicitante indica la prioridad percibida y el equipo de Sistemas define la prioridad definitiva en función de los objetivos de la empresa.
- **Novedades Cronológicas + Notificaciones**: Historial completo con mensajes de usuario, respuestas de Sistemas (disparo automático de Email a solicitante y líderes + tarjeta Microsoft Teams opcional) y notas privadas exclusivas de Sistemas.
- **Gestión Ágil (Backlog, Sprints, Kanban, Clonado y Bloqueos)**: Épicas, tareas y subtareas, tablero Kanban por workflow con transiciones validadas, clonado de solicitudes y relaciones (`bloquea`, `es_bloqueada_por`, `depende_de`, `relacionada_con`, `duplica`).
- **Objetivos Mensuales**: Definición de objetivos por integrante de Sistemas y mes/año (ej. Enero 2027 para Gabriel) asociados directamente a épicas y tareas.
- **Informes y Gerencia**: Reporte de avances por rango de fechas basado en novedades, tablero gerencial, exportación CSV, impresión PDF y envío por email/Teams a destinatarios configurados.
- **Auditoría por Triggers SQL**: Trazabilidad de inserciones, actualizaciones y eliminaciones en la tabla `auditoria`.
- **UX Corporativa + Mobile Cards + PWA**: Modo claro/oscuro persistido (`dy_theme`), modales con `backdrop-filter: blur`, cero diálogos nativos, grillas que se convierten en tarjetas apilables en mobile (`<= 768px`) y soporte PWA instalable.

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
| `ALLOW_DEV_MOCK_AUTH` | Bypass local únicamente en `development` | `false` |
| `DEV_MOCK_USER_EMAIL` | Email simulado en dev mock | `gabriel@donyeyo.com.ar` |
| `DEV_MOCK_USER_NAME` | Nombre simulado en dev mock | `Gabriel Tonelli` |
| `DEV_MOCK_USER_ROLES` | Roles CSV simulados en dev mock | `sysadmin,proyectos,software` |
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

### Frontend (`client/.env` — Solo variables públicas `VITE_*`)

| Variable | Descripción | Ejemplo / Default |
| :--- | :--- | :--- |
| `VITE_API_URL` | URL base del backend API | `http://localhost:5000/api` |
| `VITE_COMPANY_NAME` | Nombre de la empresa en UI | `Don Yeyo S.A.` |
| `VITE_APP_TITLE` | Título del sistema en Header y Drawer | `DY Planner` |
| `VITE_AZURE_CLIENT_ID` | Client ID público de Entra ID | UUID de la app |
| `VITE_AZURE_TENANT_ID` | Tenant ID público de Entra ID | UUID del tenant |
| `VITE_AZURE_REDIRECT_URI` | URI de retorno MSAL | `http://localhost:5173` |
| `VITE_ENABLE_VERSION_CHECK` | Habilitar chequeo periódico de versión | `true` |
| `VITE_VERSION_CHECK_INTERVAL` | Intervalo de chequeo en ms | `300000` |
| `VITE_MOCK_AUTH` | Modo mock exclusivo en desarrollo Vite | `false` |
| `VITE_VAPID_PUBLIC_KEY` | Clave pública VAPID para suscripción push | *(opcional)* |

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

### Netlify Functions + SPA
El archivo `netlify.toml` publica `client/dist` y enruta `/api/*` hacia `netlify/functions/api.js` (usando `serverless-http`). Para entorno serverless se recomienda `STORAGE_DRIVER=db` para persistir los adjuntos en MySQL.

### Docker / Express Standalone
```bash
# Levantar API + MySQL local parametrizados
docker compose --profile local-db up -d --build
```
