import fs from 'node:fs';
import { test, expect } from '@playwright/test';
import { setupMockApi } from './fixtures/mockApi';

const APP_VERSION = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

test.describe('DY Planner E2E — Desktop y Mobile', () => {
  test('Navegación, header mobile compacto, tema claro/oscuro, acordeón, Kanban modal, Objetivos y cero "0" sueltos', async ({ page, isMobile }) => {
    let nativeDialogFired = false;
    page.on('dialog', async (dialog) => {
      nativeDialogFired = true;
      await dialog.dismiss();
    });

    await setupMockApi(page);
    await page.goto('/');

    // 1. Verificar Header: en desktop muestra versión; en mobile oculta título y versión para ganar espacio. Avatar solo círculo + badge pendientes.
    if (isMobile) {
      await expect(page.getByTestId('header-version')).toBeHidden();
      await expect(page.locator('.header-title')).toBeHidden();
    } else {
      await expect(page.getByTestId('header-version')).toContainText(`v${APP_VERSION}`);
    }
    await expect(page.locator('.avatar-name')).toHaveCount(0);
    await expect(page.getByTestId('pending-approvals-badge')).toContainText('2');
    await expect(page.getByText('Hola, Gabriel Tonelli')).toBeVisible();
    await expect(page.getByTestId('team-scope-selector')).toBeVisible();
    await page.getByTestId('team-scope-selector').selectOption('software');
    await expect(page.getByText(/Sprint Activo:/)).toBeVisible();
    await expect(page.getByTestId('dashboard-range-select')).toHaveValue('1y');
    await expect(page.getByTestId('estado-pie-chart')).toBeVisible();
    await expect(page.locator('body')).not.toContainText('T00:00:00.000Z');
    await expect(page.getByText(/2026/).first()).toBeVisible();

    // 2. Toggle tema oscuro y persistencia tras recarga
    await page.getByTestId('theme-toggle-btn').click();
    await expect(page.locator('body')).toHaveClass(/dark-theme/);
    await page.reload();
    await expect(page.locator('body')).toHaveClass(/dark-theme/);

    // 3. Abrir Drawer, verificar bloqueo de scroll en html+body, botón circular .mode-toggle, footer y navegación
    await page.getByTestId('drawer-toggle-btn').click();
    await expect(page.getByTestId('drawer-footer')).toContainText(`v${APP_VERSION}`);
    await expect(page.getByTestId('drawer-close-btn')).toHaveClass(/mode-toggle/);
    const drawerScrollLocked = await page.evaluate(
      () => document.documentElement.style.overflow === 'hidden' && document.body.style.overflow === 'hidden'
    );
    expect(drawerScrollLocked).toBe(true);
    await page.getByTestId('drawer-close-btn').click();
    const drawerScrollUnlocked = await page.evaluate(
      () => document.documentElement.style.overflow === '' && document.body.style.overflow === ''
    );
    expect(drawerScrollUnlocked).toBe(true);

    await page.getByTestId('drawer-toggle-btn').click();
    await page.getByRole('link', { name: 'Solicitudes', exact: true }).click();

    // 4. Portal limpio: sin titular "Portal de Solicitudes", sin pestañas, sin "Abrir detalle completo", prioridades en 2 columnas y comentarios visibles
    await expect(page.getByRole('heading', { name: 'Portal de Solicitudes' })).toHaveCount(0);
    await expect(page.getByText('Abrir detalle completo')).toHaveCount(0);
    await expect(page.getByText('Encadenado de novedades')).toHaveCount(0);
    await expect(page.locator('body')).not.toContainText('T12:31:09.000Z');

    if (isMobile) {
      await expect(page.getByTestId('responsive-mobile-cards')).toBeVisible();
      await expect(page.getByTestId('responsive-mobile-cards').getByTestId('comment-thread-1')).toContainText('Avance inicial OK');
      const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      expect(hasOverflow).toBe(false);
    } else {
      await expect(page.getByLabel('Filtrar por asignado')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Prioridad Solicitante' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Prioridad Sistemas' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Fechas' })).toBeVisible();
      const portalTableOverflow = await page.evaluate(() => {
        const el = document.querySelector('.table-container');
        if (!el) return null;
        return { scrollWidth: el.scrollWidth, clientWidth: el.clientWidth };
      });
      expect(portalTableOverflow).not.toBeNull();
      expect(portalTableOverflow.scrollWidth).toBeLessThanOrEqual(portalTableOverflow.clientWidth + 2);
      const nested1 = page.getByTestId('nested-comments-1');
      await expect(nested1).toContainText('Avance inicial OK');
      // Ver novedades anteriores carga el histórico previo
      await nested1.getByTestId('load-older-1').click();
      await expect(nested1).toContainText('Consulta inicial histórica');
      // Verificar edición inline de asignado en la grilla de solicitudes
      await page.getByRole('button', { name: /Gabriel Tonelli/i }).first().click();
      await expect(page.locator('td select.form-control')).toBeVisible();
      await page.locator('td select.form-control').blur();
      // Enviar un comentario desde el editor enriquecido inline (tipo visible para Sistemas -> pide confirmación) y verificar edición inline (< 6hs)
      await nested1.getByLabel('Escribir comentario').click();
      await page.keyboard.type('Seguimiento confirmado');
      await nested1.getByTestId('send-comment-1').click();
      await expect(page.getByRole('dialog')).toContainText('Confirmar envío visible para el usuario');
      await page.getByRole('button', { name: 'Sí, enviar al usuario' }).click();
      await expect(nested1).toContainText('Seguimiento confirmado');
      await nested1.getByTestId('edit-comment-3').click();
      const editSurface = nested1.getByLabel('Editar comentario');
      await editSurface.click();
      await page.keyboard.press('Control+A');
      await page.keyboard.type('Avance inicial actualizado');
      await nested1.getByTestId('save-edit-comment-3').click();
      await expect(nested1).toContainText('Avance inicial actualizado');
      await expect(nested1).toContainText('(editado)');
    }

    // 5. Navegar a Nueva Solicitud (Sistemas): sin Nivel Ágil, sin título de agrupamiento, Fecha límite estimada, campos opcionales al final y prioridad unificada
    await page.getByRole('link', { name: 'Nueva Solicitud' }).click();
    await expect(page.locator('#nivel-jerarquia')).toHaveCount(0);
    await expect(page.getByText('Información específica del tipo seleccionado')).toHaveCount(0);
    await expect(page.getByLabel('Fecha límite estimada')).toBeVisible();
    await expect(page.locator('#prioridad-usuario')).toHaveClass(/priority-select/);
    await expect(page.locator('#tipo-solicitud')).not.toContainText('Subtarea');
    const prioBox = await page.locator('#prioridad-usuario').boundingBox();
    const dateBox = await page.locator('#fecha-necesidad').boundingBox();
    expect(prioBox && dateBox).toBeTruthy();
    expect(Math.abs(prioBox.height - dateBox.height)).toBeLessThanOrEqual(2);

    const strayZeroAfterGrid = await page.evaluate(() => {
      const grid = document.querySelector('form .form-grid');
      if (!grid) return null;
      let next = grid.nextSibling;
      while (next && next.nodeType === Node.TEXT_NODE) {
        if (next.textContent.trim() === '0') return '0';
        next = next.nextSibling;
      }
      return null;
    });
    expect(strayZeroAfterGrid).toBeNull();

    await page.locator('#tipo-solicitud').selectOption('2');
    await expect(page.locator('#dyn-ubicacion_fisica')).toBeVisible();
    await expect(page.getByTestId('smart-dynamic-fields')).toBeVisible();

    await page.locator('#dyn-ubicacion_fisica').fill('Planta Empaque Línea 2');
    await page.locator('#titulo-solicitud').fill('Falla de balanza etiquetadora');
    await page.locator('#desc-solicitud').click();
    await page.keyboard.type('No imprime código de lote al pesar caja.');
    await page.getByRole('button', { name: 'Enviar Solicitud' }).click();

    // 6. Modal propio (AlertModal) reemplaza alert() nativo y bloquea scroll de html y body
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const overflowLocked = await page.evaluate(
      () => document.documentElement.style.overflow === 'hidden' && document.body.style.overflow === 'hidden'
    );
    expect(overflowLocked).toBe(true);
    await dialog.getByRole('button', { name: 'Entendido' }).click();
    await expect(dialog).toBeHidden();
    const overflowUnlocked = await page.evaluate(
      () => document.documentElement.style.overflow === '' && document.body.style.overflow === ''
    );
    expect(overflowUnlocked).toBe(true);

    // 7. Recorrer Kanban (solo Tareas con badge de épica + contador subtareas + modal checklist), Backlog (épicas ocultas por defecto + confirmación borrado), Objetivos, Informes y Configuraciones
    await page.getByTestId('drawer-toggle-btn').click();
    await page.getByRole('link', { name: 'Tablero', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Tablero', exact: true })).toBeVisible();
    await expect(page.getByTestId('kanban-board')).toBeVisible();
    await expect(page.getByLabel('Filtrar por asignado')).toBeVisible();
    await expect(page.getByTestId('kanban-card-10')).toHaveCount(0); // Épica oculta por defecto en Tablero
    await expect(page.getByLabel('Filtrar por sprint')).toContainText('Sin sprint (Backlog)');
    await page.getByTestId('kanban-toggle-epicas').check();
    await expect(page.getByTestId('kanban-card-10')).toBeVisible(); // Épica visible al activar switch
    await page.getByTestId('kanban-toggle-epicas').uncheck();
    await expect(page.getByTestId('kanban-card-10')).toHaveCount(0);
    await expect(page.getByTestId('kanban-epic-badge-1')).toContainText('DY-0010');
    await expect(page.getByTestId('kanban-subtask-counter-1')).toContainText('1/2');
    if (!isMobile) {
      const cardBox = await page.getByTestId('kanban-card-1').boundingBox();
      const advBtn = page.getByTestId('kanban-advance-1');
      await expect(advBtn).toHaveAttribute('title', /Avanzar a /);
      const btnBox = await advBtn.boundingBox();
      expect(cardBox && btnBox).toBeTruthy();
      expect(btnBox.x + btnBox.width).toBeLessThanOrEqual(cardBox.x + cardBox.width + 1);

      const boardScrollInfo = await page.getByTestId('kanban-board').evaluate((el) => ({
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth
      }));
      if (boardScrollInfo.scrollWidth > boardScrollInfo.clientWidth + 2) {
        const rightArrow = page.getByTestId('kanban-scroll-right');
        await expect(rightArrow).toBeVisible();
        await rightArrow.click();
        await expect.poll(() => page.getByTestId('kanban-board').evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
        await expect(page.getByTestId('kanban-scroll-left')).toBeVisible();
      }
    }
    await page.getByTestId('kanban-card-1').getByText('DY-0001').click();
    await expect(page.getByTestId('solicitud-detail-modal')).toBeVisible();
    await expect(page.getByTestId('solicitud-detail-modal')).toContainText('Prioridad solicitante');
    await expect(page.getByTestId('subtareas-checklist')).toBeVisible();
    await expect(page.getByTestId('subtareas-panel')).toBeVisible();
    // Hacer clic fuera del modal (backdrop) NO debe cerrarlo
    await page.locator('.modal-overlay').click({ position: { x: 8, y: 8 } });
    await expect(page.getByTestId('solicitud-detail-modal')).toBeVisible();
    await page.getByRole('button', { name: 'Cerrar diálogo' }).click();
    await expect(page.getByTestId('solicitud-detail-modal')).toBeHidden();

    await page.getByTestId('drawer-toggle-btn').click();
    await page.getByRole('link', { name: 'Backlog y Sprints' }).click();
    await expect(page.getByLabel('Filtrar por asignado')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Sprints' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Backlog' })).toBeVisible();
    await expect(page.getByTestId('sprints-stack')).toBeVisible();
    await expect(page.getByTestId('sprint-items-1')).toContainText('DY-0001');
    await expect(page.getByTestId('backlog-panel')).toBeVisible();
    await expect(page.getByTestId('plan-item-row-10')).toHaveCount(0); // Épicas ocultas por defecto
    await page.getByTestId('toggle-show-epics').click();
    await expect(page.getByTestId('plan-item-row-10')).toBeVisible();
    await expect(page.getByTestId('plan-item-row-10').locator('.epic-row-title')).toContainText('Épica Transformación Digital');
    // Quitar épica de tarea con crucecita directa en la grilla
    await expect(page.getByTestId('epic-badge-1')).toBeVisible();
    await page.getByTestId('unlink-epic-1').click();
    await expect(page.getByTestId('epic-badge-1')).toHaveCount(0);
    // Confirmación de borrado de tarea con subtareas exige checkbox obligatorio
    await page.getByTestId('delete-item-1').click();
    const delDialog = page.getByRole('dialog');
    await expect(delDialog).toBeVisible();
    await expect(delDialog).toContainText('distinto a cerrar o dar por terminada');
    await expect(delDialog.getByRole('button', { name: 'Eliminar definitivamente' })).toBeDisabled();
    await delDialog.getByTestId('confirm-modal-checkbox').check();
    await expect(delDialog.getByRole('button', { name: 'Eliminar definitivamente' })).toBeEnabled();
    await delDialog.getByRole('button', { name: 'Cancelar' }).click();
    if (isMobile) {
      const hasOverflowBacklog = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      expect(hasOverflowBacklog).toBe(false);
    }

    await page.getByTestId('drawer-toggle-btn').click();
    await page.getByRole('link', { name: 'Objetivos' }).click();
    await expect(page.getByText('Lanzamiento integral DY Planner')).toBeVisible();

    await page.getByTestId('drawer-toggle-btn').click();
    await page.getByRole('link', { name: 'Informes y Gerencia' }).click();
    await expect(page.getByText('Informe de Avances (Novedades)')).toBeVisible();

    await page.getByTestId('drawer-toggle-btn').click();
    await page.getByRole('link', { name: 'Configuraciones' }).click();
    await expect(page.locator('#cfg-emails-periodicos')).toBeVisible();
    await page.getByRole('button', { name: 'Usuarios y Rol' }).click();
    await expect(page.getByTestId('btn-new-user')).toBeVisible();
    await expect(page.getByLabel('Rol de Gabriel Tonelli')).toHaveValue('software');
    await expect(page.getByLabel('Rol de Lucía Fernández')).toHaveValue('hardware');
    await expect(page.getByLabel('Sysadmin')).toHaveCount(2); // solo Gabriel y Martín (software)
    const luciaRow = page.locator('.user-row-card', { hasText: 'Lucía Fernández' });
    await expect(luciaRow).toBeVisible();
    await expect(luciaRow.getByRole('button', { name: 'Editar usuario Lucía Fernández' })).toHaveAttribute('title', 'Editar usuario');
    await expect(luciaRow.getByRole('button', { name: /usuario Lucía Fernández/ }).nth(1)).toHaveAttribute('title', /(Inactivar|Reactivar) usuario/);
    await expect(luciaRow.getByRole('button', { name: 'Eliminar usuario Lucía Fernández' })).toHaveAttribute('title', 'Eliminar usuario');

    await page.getByRole('button', { name: 'Catálogos y Listas' }).click();
    await expect(page.getByTestId('catalogos-listas-card')).toContainText('Sistema / Aplicación afectada');
    await expect(page.getByTestId('catalogos-listas-card')).toContainText('Cantidad de usuarios impactados');

    expect(nativeDialogFired).toBe(false);
  });

  test('Deep-link /backlog?new=backlog abre modal Crear Épica, Tarea o Subtarea con Sprint en Backlog', async ({ page }) => {
    await setupMockApi(page);
    await page.goto('/backlog?new=backlog');

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('Crear Épica, Tarea o Subtarea');
    const sprintSelect = dialog.locator('select').nth(1);
    await expect(sprintSelect).toHaveValue('');
    await expect(dialog.locator('#new-item-asignado')).toHaveValue('1');
    await expect(dialog.locator('#new-item-prioridad')).toHaveClass(/priority-select/);
  });

  test('Pantalla de Login corporativa (@don-yeyo/security-kit/login) renderiza cuando no hay sesión', async ({ page }) => {
    await page.route('**/api/me', (route) =>
      route.fulfill({ status: 401, json: { error: 'Sesión no autenticada.' } })
    );
    await page.goto('/login');

    await expect(page.locator('.dy-login-container')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'DY Planner' })).toBeVisible();
    await expect(page.locator('.dy-login-container .btn-microsoft')).toBeVisible();
    await expect(page.locator('.dy-login-version')).toContainText(APP_VERSION);

    await page.locator('.dy-login-theme-toggle').click();
    await expect(page.locator('body')).toHaveClass(/dark-theme/);
  });

  test('Formulario simplificado en un solo paso sin área ni clasificación, título+prioridad en línea y editor enriquecido', async ({ page, isMobile }) => {
    await setupMockApi(page, { userRoleMode: 'solicitante' });
    await page.goto('/nueva-solicitud');

    await expect(page.getByTestId('simple-request-form')).toBeVisible();
    await expect(page.locator('#area-lookup-input')).toHaveCount(0);
    await expect(page.locator('#nivel-jerarquia')).toHaveCount(0);
    await expect(page.locator('#fecha-necesidad')).toHaveCount(0);
    await expect(page.locator('#solucion-propuesta')).toHaveCount(0);
    await expect(page.getByTestId('choice-equipo-software')).toHaveCount(0);

    // En desktop, Título y Prioridad están en la misma línea
    if (!isMobile) {
      const titleBox = await page.locator('#simple-titulo').boundingBox();
      const prioBox = await page.locator('#simple-prioridad').boundingBox();
      expect(titleBox && prioBox).toBeTruthy();
      expect(Math.abs(titleBox.y - prioBox.y)).toBeLessThanOrEqual(4);
    } else {
      // En mobile, el botón Adjuntar archivos y la toolbar del editor no desbordan la pantalla
      const viewportWidth = page.viewportSize()?.width || 390;
      const uploadBox = await page.locator('.attachment-upload-btn').boundingBox();
      const toolbarBox = await page.locator('.rte-toolbar').boundingBox();
      expect(uploadBox && toolbarBox).toBeTruthy();
      expect(uploadBox.x + uploadBox.width).toBeLessThanOrEqual(viewportWidth + 1);
      expect(toolbarBox.x + toolbarBox.width).toBeLessThanOrEqual(viewportWidth + 1);
    }

    // Editor enriquecido con ~3x de altura (>= 250px)
    const descBox = await page.locator('#simple-descripcion').boundingBox();
    expect(descBox && descBox.height >= 250).toBeTruthy();

    await page.locator('#simple-prioridad').click();
    await page.getByRole('option', { name: 'Alta' }).click();
    await page.locator('#simple-titulo').fill('Error al cargar análisis de calidad');
    await page.locator('#simple-descripcion').click();
    await page.keyboard.type('No permite guardar el certificado del lote.');
    await page.getByRole('button', { name: 'Enviar Solicitud' }).click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Entendido' }).click();
    await expect(page.getByText('Error al cargar análisis de calidad')).toBeVisible();
  });

  test('Página pública /aprobar-email muestra confirmación y exige motivo obligatorio al desaprobar', async ({ page }) => {
    await setupMockApi(page, { userRoleMode: 'solicitante' });
    await page.goto('/aprobar-email?token=test-tok-1&accion=rechazar');

    await expect(page.getByTestId('email-approval-page')).toBeVisible();
    await expect(page.getByText('DY-0001 · Implementación Portal DY Planner')).toBeVisible();
    await expect(page.locator('#email-approval-comment')).toHaveAttribute('required', '');
    await page.locator('#email-approval-comment').fill('Presupuesto pendiente de revisión');
    await page.getByTestId('email-approval-submit').click();
    await expect(page.getByTestId('email-approval-done')).toContainText('Solicitud desaprobada');
  });

  test('Solicitante ve directamente sus solicitudes sin Dashboard ni Drawer, header parametrizado y vista /tracking/:id', async ({ page, isMobile }) => {
    await setupMockApi(page, { userRoleMode: 'solicitante' });
    await page.goto('/');

    // No ve Drawer ni Dashboard; ve título del header parametrizado y portal directo
    await expect(page.getByTestId('drawer-toggle-btn')).toHaveCount(0);
    await expect(page.getByTestId('portal-header-title')).toContainText('Solicitudes Sistemas');
    await expect(page.getByTestId('portal-page')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Portal de Solicitudes' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Mis Solicitudes' })).toHaveCount(0);
    await expect(page.getByLabel('Filtrar por categoría')).toHaveCount(0);

    // Filtrado instantáneo al ir tecleando
    await page.getByLabel('Buscar solicitud').fill('permisos');
    const activeList = isMobile ? page.getByTestId('responsive-mobile-cards') : page.locator('table tbody');
    await expect(activeList.getByText('Consulta permisos carpeta compartida')).toBeVisible();
    await expect(page.getByText('Implementación Portal DY Planner')).toHaveCount(0);

    // Navegar a enlace directo de tracking y verificar relaciones visibles para solicitante
    await page.goto('/tracking/1');
    await expect(page.getByTestId('tracking-page')).toBeVisible();
    await expect(page.getByText('Implementación Portal DY Planner')).toBeVisible();
    await expect(page.getByTestId('relaciones-list')).toContainText('DY-0002');
    await expect(page.getByTestId('comment-thread-1')).toContainText('Consulta inicial histórica');
    await expect(page.locator('body')).not.toContainText('T12:31:09.000Z');
  });

  test('Gerencia visualiza Dashboard, selector de equipo y Kanban en solo lectura sin Configuraciones ni Auditoría', async ({ page }) => {
    await setupMockApi(page, { userRoleMode: 'gerencia' });
    await page.goto('/');

    await expect(page.getByText('Hola, Laura Giménez')).toBeVisible();
    await expect(page.getByTestId('team-scope-selector')).toBeVisible();

    await page.getByTestId('drawer-toggle-btn').click();
    await expect(page.getByRole('link', { name: 'Dashboard', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Solicitudes', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Tablero', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Backlog y Sprints', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Objetivos', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Informes y Gerencia', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Configuraciones', exact: true })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Auditoría', exact: true })).toHaveCount(0);

    await page.getByRole('link', { name: 'Tablero', exact: true }).click();
    await expect(page.getByTestId('kanban-board')).toBeVisible();
    await expect(page.getByText('Solo lectura · Gerencia')).toBeVisible();
    await page.getByTestId('kanban-card-1').click();
    await expect(page.getByTestId('solicitud-detail-modal')).toBeVisible();
  });

  test('Enlace de aprobación ya usado muestra aviso claro de contactar a Sistemas para reabrir el caso', async ({ page }) => {
    await setupMockApi(page, { userRoleMode: 'solicitante' });
    await page.route('**/api/aprobaciones-email/verificar*', (route) =>
      route.fulfill({
        status: 200,
        json: {
          valido: false,
          expirado: false,
          usado: true,
          estado_autorizador: 'aprobada',
          autorizador: { nombre: 'Jefe de Área', email: 'jefe@donyeyo.com.ar' },
          solicitud: {
            id: 1,
            codigo: 'DY-0001',
            titulo: 'Solicitud ya aprobada',
            descripcion: '<p>Detalle</p>',
            solicitante_nombre: 'Operario',
            prioridad_usuario: 'media',
            estado_aprobacion: 'aprobada',
            modo_aprobacion: 'cualquiera'
          }
        }
      })
    );
    await page.goto('/aprobar-email?token=used-tok-1234567890');
    await expect(page.getByTestId('email-already-decided-notice')).toContainText(/Ya determinaste un estado/i);
    await expect(page.getByTestId('email-already-decided-notice')).toContainText(/comunicate con el equipo de Sistemas para reabrir/i);
  });

  test('Modal bloqueante global con spinner se muestra durante envío lento y se cierra antes del aviso de éxito', async ({ page }) => {
    await setupMockApi(page, { userRoleMode: 'solicitante' });
    await page.route('**/api/solicitudes', async (route) => {
      if (route.request().method() === 'POST') {
        await new Promise((r) => setTimeout(r, 450));
        await route.fulfill({
          status: 201,
          json: {
            solicitud: {
              id: 99,
              codigo: 'DY-0099',
              titulo: 'Solicitud con demora',
              descripcion: 'Probando modal bloqueante.',
              estado_nombre: 'Pend. Aprobación',
              estado_color: '#f59e0b',
              estado_aprobacion: 'pendiente',
              requiere_aprobacion: true,
              prioridad_usuario: 'media',
              creado_en: '2026-12-29T13:00:00.000Z',
              actualizado_en: '2026-12-29T13:00:00.000Z',
              novedades: [],
              adjuntos: []
            }
          }
        });
        return;
      }
      await route.fallback();
    });

    await page.goto('/nueva-solicitud');
    await page.locator('#simple-titulo').fill('Solicitud con demora');
    await page.locator('#simple-descripcion').click();
    await page.keyboard.type('Probando modal bloqueante.');
    await page.getByRole('button', { name: 'Enviar Solicitud' }).click();

    const loader = page.getByTestId('global-loading-modal');
    await expect(loader).toBeVisible();
    await expect(loader).toContainText('Enviando solicitud...');
    await expect(loader).toContainText('Por favor aguardá');

    // Al finalizar la respuesta, el loader se cierra y aparece el diálogo de éxito
    await expect(loader).toBeHidden();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('DY-0099');
  });

  test('Zona de Peligro (solo sysadmin): dependencias de checkboxes y confirmación escribiendo "vaciar"', async ({ page }) => {
    await setupMockApi(page, { userRoleMode: 'systems' });
    await page.goto('/configuraciones');

    await page.getByTestId('tab-danger-area').click();
    await expect(page.getByTestId('danger-area-panel')).toBeVisible();

    // Objetivos e historial de informes deshabilitados sin ítems ágiles
    await expect(page.getByTestId('danger-opt-objetivos')).toBeDisabled();
    await expect(page.getByTestId('danger-opt-informes')).toBeDisabled();
    await expect(page.getByTestId('danger-open-modal-btn')).toBeDisabled();

    // Al marcar Tareas/Épicas/Subtareas se habilitan Objetivos e Informes
    await page.getByTestId('danger-opt-agiles').check();
    await expect(page.getByTestId('danger-opt-objetivos')).toBeEnabled();
    await expect(page.getByTestId('danger-opt-informes')).toBeEnabled();
    await page.getByTestId('danger-opt-objetivos').check();
    await expect(page.getByTestId('danger-open-modal-btn')).toBeEnabled();

    // Al desmarcar ítems ágiles, se desmarca y deshabilita Objetivos automáticamente
    await page.getByTestId('danger-opt-agiles').uncheck();
    await expect(page.getByTestId('danger-opt-objetivos')).not.toBeChecked();
    await expect(page.getByTestId('danger-opt-objetivos')).toBeDisabled();

    // Seleccionar ítems ágiles + objetivos, abrir modal y validar palabra "vaciar"
    await page.getByTestId('danger-opt-agiles').check();
    await page.getByTestId('danger-opt-objetivos').check();
    await page.getByTestId('danger-open-modal-btn').click();
    await expect(page.getByTestId('danger-reset-modal')).toBeVisible();
    await expect(page.getByTestId('danger-confirm-submit')).toBeDisabled();

    await page.getByTestId('danger-confirm-input').fill('borrar');
    await expect(page.getByTestId('danger-confirm-submit')).toBeDisabled();

    await page.getByTestId('danger-confirm-input').fill('vaciar');
    await expect(page.getByTestId('danger-confirm-submit')).toBeEnabled();
    await page.getByTestId('danger-confirm-submit').click();

    await expect(page.getByRole('dialog')).toContainText('Reinicio operativo completado');
  });

  test('Novedades de Sistemas: confirma envío visible, recuerda último tipo y solicitante envía directo', async ({ page }) => {
    await setupMockApi(page, { userRoleMode: 'systems' });
    await page.goto('/portal');
    const isMobile = (page.viewportSize()?.width || 1280) <= 768;
    const thread = isMobile
      ? page.getByTestId('responsive-mobile-cards').getByTestId('comment-thread-1')
      : page.getByTestId('nested-comments-1');

    // Por defecto arranca en respuesta_sistemas (visible): cancelar no envía
    const select = thread.getByLabel('Tipo de comentario');
    await expect(select).toHaveValue('respuesta_sistemas');
    await thread.getByLabel('Escribir comentario').click();
    await page.keyboard.type('Mensaje no enviado por cancelar');
    await thread.getByTestId('send-comment-1').click();
    await expect(page.getByRole('dialog')).toContainText('Confirmar envío visible para el usuario');
    await page.getByRole('button', { name: 'Cancelar' }).click();
    await expect(thread.locator('.comment-list')).not.toContainText('Mensaje no enviado por cancelar');

    // Cambiar a nota_interna: envía sin modal y recuerda la selección al recargar
    await select.selectOption('nota_interna');
    await thread.getByTestId('send-comment-1').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(thread.locator('.comment-list')).toContainText('Mensaje no enviado por cancelar');

    await page.reload();
    const threadAfterReload = isMobile
      ? page.getByTestId('responsive-mobile-cards').getByTestId('comment-thread-1')
      : page.getByTestId('nested-comments-1');
    await expect(threadAfterReload.getByLabel('Tipo de comentario')).toHaveValue('nota_interna');

    // Solicitante envía comentario sin modal de confirmación
    await setupMockApi(page, { userRoleMode: 'solicitante' });
    await page.goto('/');
    const solThread = isMobile
      ? page.getByTestId('responsive-mobile-cards').getByTestId('comment-thread-1')
      : page.getByTestId('nested-comments-1');
    await solThread.getByLabel('Escribir comentario').click();
    await page.keyboard.type('Consulta directa solicitante');
    await solThread.getByTestId('send-comment-1').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(solThread).toContainText('Consulta directa solicitante');
  });

  test('Notificaciones Push: alterna entre Activar y Desactivar desde el menú de usuario', async ({ page }) => {
    await page.addInitScript(() => {
      let currentSub = null;
      const createSub = () => ({
        endpoint: 'https://fcm.googleapis.com/fcm/send/e2e-endpoint',
        toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/fcm/send/e2e-endpoint', keys: { p256dh: 'p', auth: 'a' } }),
        unsubscribe: async () => {
          currentSub = null;
          return true;
        }
      });
      const fakeReg = {
        pushManager: {
          getSubscription: async () => currentSub,
          subscribe: async () => {
            currentSub = createSub();
            return currentSub;
          }
        }
      };
      Object.defineProperty(window, 'PushManager', { value: function PushManager() {}, configurable: true });
      Object.defineProperty(window, 'Notification', {
        value: { permission: 'granted', requestPermission: async () => 'granted' },
        configurable: true
      });
      Object.defineProperty(navigator, 'serviceWorker', {
        value: {
          ready: Promise.resolve(fakeReg),
          getRegistration: async () => fakeReg
        },
        configurable: true
      });
    });

    await setupMockApi(page, { userRoleMode: 'solicitante' });
    await page.goto('/');

    await page.getByRole('button', { name: /Menú de usuario/i }).click();
    await expect(page.getByTestId('push-toggle-btn')).toContainText('Activar Notificaciones Push');
    await page.getByTestId('push-toggle-btn').click();
    await expect(page.getByRole('dialog')).toContainText('activadas');
    await page.getByRole('dialog').getByRole('button', { name: 'Entendido' }).click();

    await page.getByRole('button', { name: /Menú de usuario/i }).click();
    await expect(page.getByTestId('push-toggle-btn')).toContainText('Desactivar Notificaciones Push');
    await page.getByTestId('push-toggle-btn').click();
    await expect(page.getByRole('dialog')).toContainText('desactivadas');
    await page.getByRole('dialog').getByRole('button', { name: 'Entendido' }).click();

    await page.getByRole('button', { name: /Menú de usuario/i }).click();
    await expect(page.getByTestId('push-toggle-btn')).toContainText('Activar Notificaciones Push');
  });

  test('Menú de Ayuda (salvavidas): muestra manual PDF según el rol del usuario', async ({ page }) => {
    // Sysadmin (software + sysadmin)
    await setupMockApi(page, { userRoleMode: 'systems' });
    await page.goto('/');
    await page.getByTestId('help-menu-btn').click();
    const sysDropdown = page.getByTestId('help-dropdown');
    await expect(sysDropdown.getByTestId('help-manual-software')).toHaveAttribute('href', /04-manual-desarrollo\.pdf$/);
    await expect(sysDropdown.getByTestId('help-manual-sysadmin')).toHaveAttribute('href', /06-manual-sysadmin\.pdf$/);
    await expect(sysDropdown.getByTestId('help-manual-solicitante')).toHaveCount(0);

    // Solicitante
    await setupMockApi(page, { userRoleMode: 'solicitante' });
    await page.goto('/');
    await page.getByTestId('help-menu-btn').click();
    const solDropdown = page.getByTestId('help-dropdown');
    await expect(solDropdown.getByTestId('help-manual-solicitante')).toHaveAttribute('href', /01-manual-solicitante\.pdf$/);
    await expect(solDropdown.getByTestId('help-manual-sysadmin')).toHaveCount(0);

    // Gerencia
    await setupMockApi(page, { userRoleMode: 'gerencia' });
    await page.goto('/');
    await page.getByTestId('help-menu-btn').click();
    const gerDropdown = page.getByTestId('help-dropdown');
    await expect(gerDropdown.getByTestId('help-manual-gerencia')).toHaveAttribute('href', /05-manual-gerencia\.pdf$/);
    await expect(gerDropdown.getByTestId('help-manual-software')).toHaveCount(0);
  });

  test('Solicitante con adjunto que recibe 413: conserva solicitud creada, avisa y navega a /tracking/:id sin duplicar', async ({ page }) => {
    await setupMockApi(page, { userRoleMode: 'solicitante' });
    await page.route('**/api/solicitudes/*/adjuntos', (route) => {
      if (route.request().method() === 'POST') {
        return route.fulfill({ status: 413, contentType: 'text/plain', body: 'Payload Too Large' });
      }
      return route.continue();
    });

    await page.goto('/nueva-solicitud');
    await page.getByLabel(/Título/i).fill('Prueba adjunto con limite');
    await page.getByLabel('Descripción').click();
    await page.keyboard.type('Detalle suficiente para probar el aviso resiliente.');

    const fileInput = page.getByLabel('Adjuntar archivos');
    await fileInput.setInputFiles({
      name: 'documento.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\ncontenido de prueba')
    });

    await page.getByRole('button', { name: /Enviar Solicitud/i }).click();
    await expect(page.getByRole('dialog')).toContainText('adjuntos pendientes');
    await expect(page.getByRole('dialog')).toContainText('creada correctamente');
    await page.getByRole('dialog').getByRole('button', { name: 'Entendido' }).click();
    await expect(page).toHaveURL(/\/tracking\/\d+/);
  });

  test('Solicitudes sin clasificar: etiqueta clara, botones Aprobar/Rechazar con texto en listado y ficha, y modales sin ambigüedad', async ({ page }) => {
    await setupMockApi(page, { userRoleMode: 'systems' });
    await page.goto('/portal');
    const isMobile = (page.viewportSize()?.width || 1280) <= 768;
    const scope = isMobile ? page.getByTestId('responsive-mobile-cards') : page.locator('.portal-table');

    await expect(scope).toContainText('Solicitud sin clasificar');
    const btnAprobar = scope.getByTestId('btn-triaje-2');
    const btnRechazar = scope.getByTestId('btn-rechazar-2');
    await expect(btnAprobar).toContainText('Aprobar');
    await expect(btnAprobar).not.toContainText('Incorporar');
    await expect(btnRechazar).toContainText('Rechazar');

    // Abrir modal de Aprobar y verificar claridad de visibilidad + botón "Aprobar"
    await btnAprobar.click();
    const aprobarModal = page.getByTestId('aprobar-sistemas-modal');
    await expect(aprobarModal).toBeVisible();
    await expect(page.getByRole('dialog')).toContainText('Aprobar DY-0002');
    await expect(aprobarModal.getByTestId('triaje-comentario-visibilidad')).toContainText('visible para quien ingresó la solicitud');
    await expect(aprobarModal.getByTestId('triaje-submit-btn')).toHaveText(/^\s*Aprobar\s*$/);
    await aprobarModal.getByRole('button', { name: 'Cancelar' }).click();

    // Abrir modal de Rechazar y verificar aviso de visibilidad + botón rojo "Rechazar"
    await btnRechazar.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Rechazar DY-0002');
    await expect(dialog.getByTestId('prompt-modal-notice')).toContainText('visible para quien ingresó la solicitud');
    const submitRechazar = dialog.getByRole('button', { name: 'Rechazar' });
    await expect(submitRechazar).toHaveClass(/btn-danger/);
    await dialog.getByRole('button', { name: 'Cancelar' }).click();

    // Ficha completa: ambos botones Aprobar y Rechazar juntos
    await page.goto('/solicitudes/2');
    await expect(page.getByTestId('detail-btn-aprobar')).toContainText('Aprobar');
    await expect(page.getByTestId('detail-btn-aprobar')).not.toContainText('Incorporar');
    await expect(page.getByTestId('detail-btn-rechazar')).toContainText('Rechazar');
  });
});
