import { test, expect } from '@playwright/test';
import { setupMockApi } from './fixtures/mockApi';

test.describe('DY Planner E2E — Desktop y Mobile', () => {
  test('Navegación, versión, tema claro/oscuro, formulario inteligente, modal propio y grilla mobile sin scroll horizontal', async ({ page, isMobile }) => {
    let nativeDialogFired = false;
    page.on('dialog', async (dialog) => {
      nativeDialogFired = true;
      await dialog.dismiss();
    });

    await setupMockApi(page);
    await page.goto('/');

    // 1. Verificar Header con versión y dashboard cargado
    await expect(page.getByTestId('header-version')).toContainText('v1.0.0');
    await expect(page.getByText('Hola, Gabriel Tonelli')).toBeVisible();

    // 2. Toggle tema oscuro y persistencia tras recarga
    await page.getByTestId('theme-toggle-btn').click();
    await expect(page.locator('body')).toHaveClass(/dark-theme/);
    await page.reload();
    await expect(page.locator('body')).toHaveClass(/dark-theme/);

    // 3. Abrir Drawer, verificar bloqueo de scroll en html+body, botón circular .mode-toggle, footer y navegación
    await page.getByTestId('drawer-toggle-btn').click();
    await expect(page.getByTestId('drawer-footer')).toContainText('v1.0.0');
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
    await page.getByRole('link', { name: 'Mis Solicitudes' }).click();

    // 4. En mobile (Pixel 5), verificar cards apilables y cero desbordamiento horizontal
    if (isMobile) {
      await expect(page.getByTestId('responsive-mobile-cards')).toBeVisible();
      const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      expect(hasOverflow).toBe(false);
    }

    // 5. Navegar a Nueva Solicitud y validar formulario inteligente dinámico
    await page.getByRole('link', { name: 'Nueva Solicitud' }).click();
    await expect(page.getByTestId('smart-dynamic-fields')).toBeVisible();
    await page.locator('#tipo-solicitud').selectOption('2');
    await expect(page.locator('#dyn-ubicacion_fisica')).toBeVisible();

    await page.locator('#dyn-ubicacion_fisica').fill('Planta Empaque Línea 2');
    await page.locator('#titulo-solicitud').fill('Falla de balanza etiquetadora');
    await page.locator('#desc-solicitud').fill('No imprime código de lote al pesar caja.');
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

    // 7. Recorrer Kanban, Backlog, Objetivos, Informes y Configuraciones
    await page.getByTestId('drawer-toggle-btn').click();
    await page.getByRole('link', { name: 'Tablero Kanban' }).click();
    await expect(page.getByTestId('kanban-board')).toBeVisible();

    await page.getByTestId('drawer-toggle-btn').click();
    await page.getByRole('link', { name: 'Objetivos Mensuales' }).click();
    await expect(page.getByText('Lanzamiento integral DY Planner')).toBeVisible();

    await page.getByTestId('drawer-toggle-btn').click();
    await page.getByRole('link', { name: 'Informes y Gerencia' }).click();
    await expect(page.getByText('Informe de Avances (Novedades)')).toBeVisible();

    await page.getByTestId('drawer-toggle-btn').click();
    await page.getByRole('link', { name: 'Configuraciones' }).click();
    await expect(page.locator('#cfg-emails-periodicos')).toBeVisible();

    expect(nativeDialogFired).toBe(false);
  });

  test('Pantalla de Login corporativa (@don-yeyo/security-kit/login) renderiza cuando no hay sesión', async ({ page }) => {
    await page.route('**/api/me', (route) =>
      route.fulfill({ status: 401, json: { error: 'Sesión no autenticada.' } })
    );
    await page.goto('/login');

    await expect(page.locator('.dy-login-container')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'DY Planner' })).toBeVisible();
    await expect(page.locator('.dy-login-container .btn-microsoft')).toBeVisible();
    await expect(page.locator('.dy-login-version')).toContainText('1.0.0');

    await page.locator('.dy-login-theme-toggle').click();
    await expect(page.locator('body')).toHaveClass(/dark-theme/);
  });
});
