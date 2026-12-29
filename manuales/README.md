# Manuales de Usuario — DY Planner (`v1.4.0`)

Documentación oficial de **DY Planner** (**Don Yeyo S.A.**), versión **`v1.4.0`**, organizada por rol de usuario. Cada manual está disponible en formato **Markdown (`.md`)** editable y **PDF (`.pdf`)** listo para distribución e impresión, con capturas de pantalla reales, diagramas de flujo/secuencia/relación y tablas de doble entrada.

| N.º | Rol | Nombre corto / alcance | Markdown | PDF |
| :---: | :--- | :--- | :--- | :--- |
| 01 | **Solicitante** | Colaborador externo a Sistemas (y externos) | [01-manual-solicitante.md](./01-manual-solicitante.md) | [01-manual-solicitante.pdf](./01-manual-solicitante.pdf) |
| 02 | **Responsable** | Aprobador de área / autorizador designado | [02-manual-responsable.md](./02-manual-responsable.md) | [02-manual-responsable.pdf](./02-manual-responsable.pdf) |
| 03 | **Hardware, Redes e Infraestructura** | Equipo **Técnico** de Sistemas | [03-manual-tecnico.md](./03-manual-tecnico.md) | [03-manual-tecnico.pdf](./03-manual-tecnico.pdf) |
| 04 | **Software y Consultoría** | Equipo **Desarrollo** de Sistemas | [04-manual-desarrollo.md](./04-manual-desarrollo.md) | [04-manual-desarrollo.pdf](./04-manual-desarrollo.pdf) |
| 05 | **Gerencia** | Visión ejecutiva multi-equipo (solo lectura + aprobaciones) | [05-manual-gerencia.md](./05-manual-gerencia.md) | [05-manual-gerencia.pdf](./05-manual-gerencia.pdf) |
| 06 | **Sysadmin** | Modificador de administración sobre *Software y Consultoría* | [06-manual-sysadmin.md](./06-manual-sysadmin.md) | [06-manual-sysadmin.pdf](./06-manual-sysadmin.pdf) |

## Matriz general de capacidades por rol

| Funcionalidad / Módulo | Solicitante | Responsable | Técnico (`hardware`) | Desarrollo (`software`) | Gerencia | Sysadmin (`software + sysadmin`) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| Crear nueva solicitud | ✅ Simple | ✅ Simple | ✅ Completa | ✅ Completa | ✅ Simple | ✅ Completa |
| Seguimiento y comentarios tipo chat (`/tracking/:id`) | ✅ Propias | ✅ Propias y área | ✅ Equipo + sin clasificar | ✅ Equipo + sin clasificar | ✅ Todas | ✅ Todas |
| Editor enriquecido y capturas (`Ctrl+V`) en novedades y comentarios | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Relaciones y bloqueos visibles (`Bloquea a` / `Relacionada con`) | 👁️ Lectura | 👁️ Lectura | ✅ Gestionar | ✅ Gestionar | 👁️ Lectura | ✅ Gestionar |
| Aprobar / rechazar solicitudes pendientes | ❌ | ✅ Área / asignadas | ✅ Equipo | ✅ Equipo | ✅ Todas | ✅ Todas |
| Aprobar desde enlace firmado por email | ❌ | ✅ Si es autorizador | ✅ Si es autorizador | ✅ Si es autorizador | ✅ Si es autorizador | ✅ Si es autorizador |
| Reabrir solicitudes rechazadas | ❌ | ❌ | ✅ | ✅ | ❌ | ✅ |
| Clasificar, derivar e incorporar al Backlog/Sprint | ❌ | ❌ | ✅ | ✅ | ❌ | ✅ |
| Dashboard ejecutivo | ❌ | ❌ | ✅ Su equipo | ✅ Su equipo | ✅ Todos (selector) | ✅ Todos (selector) |
| Tablero (Kanban: Tareas/Subtareas sin sprint + switch Épicas) | ❌ | ❌ | ✅ Editable | ✅ Editable | 👁️ Solo lectura | ✅ Editable |
| Checklist rápido y Subtareas completas (tareas hijas) | ❌ | ❌ | ✅ Editable | ✅ Editable | 👁️ Solo lectura | ✅ Editable |
| Backlog, Sprints y Épicas | ❌ | ❌ | ✅ Editable | ✅ Editable | 👁️ Solo lectura | ✅ Editable |
| Objetivos continuos | ❌ | ❌ | ✅ Editable | ✅ Editable | 👁️ Solo lectura | ✅ Editable |
| Informes y exportación CSV / envío | ❌ | ❌ | ✅ Su equipo | ✅ Su equipo | ✅ Gerencial / CSV | ✅ Todos |
| Auditoría | ❌ | ❌ | ✅ Operativa equipo | ✅ Operativa equipo | ❌ | ✅ Global completa |
| Configuraciones y usuarios | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ |
| Zona de Peligro (reinicio operativo) | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ (confirmar `"vaciar"`) |

## Regenerar capturas y PDFs

```bash
# 1. Compilar el frontend actualizado
npm run build --prefix client

# 2. Capturar pantallas actualizadas con Playwright
node scripts/capture-manual-screenshots.mjs

# 3. Convertir todos los manuales .md a .pdf con diagramas Mermaid renderizados
node scripts/build-manuals-pdf.mjs
```
