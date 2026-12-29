import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { setupMockApi } from '../client/e2e/fixtures/mockApi.js';

const require = createRequire(import.meta.url);
const { chromium } = require('../client/node_modules/@playwright/test');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const clientDir = path.join(rootDir, 'client');
const outDir = path.join(rootDir, 'manuales', 'assets');
const PORT = 4178;
const BASE_URL = `http://127.0.0.1:${PORT}`;

fs.mkdirSync(outDir, { recursive: true });

async function waitForServer(url, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // esperar a que Vite esté listo
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error(`No respondió el servidor Vite en ${url} luego de ${timeoutMs}ms`);
}

function startViteServer() {
  const cmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  const child = spawn(cmd, ['vite', '--mode', 'test', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
    cwd: clientDir,
    shell: process.platform === 'win32',
    stdio: 'ignore',
    env: {
      ...process.env,
      VITE_MOCK_AUTH: 'true',
      VITE_API_URL: 'http://localhost:5000/api',
      VITE_APP_TITLE: 'DY Planner',
      VITE_PORTAL_HEADER_TITLE: 'Solicitudes Sistemas',
      VITE_COMPANY_NAME: 'Don Yeyo S.A.',
      VITE_ENABLE_VERSION_CHECK: 'false'
    }
  });
  return child;
}

function stopProcessTree(child) {
  if (!child || child.killed) return;
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
  } else {
    child.kill('SIGTERM');
  }
}

async function waitStable(page, ms = 650) {
  await page.waitForLoadState('networkidle').catch(() => {});
  await page.waitForTimeout(ms);
}

async function applyManualMockExtras(page) {
  await page.route('**/api/auditoria*', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            id: 101,
            tabla_nombre: 'solicitudes',
            registro_id: '1',
            operacion: 'UPDATE',
            usuario_actor: 'gabriel@donyeyo.com.ar',
            datos_anteriores_json: { estado_id: 3, prioridad_sistemas: 'alta' },
            datos_nuevos_json: { estado_id: 4, prioridad_sistemas: 'critica', equipo_sistemas: 'software' },
            creado_en: '2026-12-28 14:22:10'
          },
          {
            id: 102,
            tabla_nombre: 'novedades',
            registro_id: '3',
            operacion: 'INSERT',
            usuario_actor: 'dev@donyeyo.com.ar',
            datos_anteriores_json: null,
            datos_nuevos_json: { solicitud_id: 1, tipo_novedad: 'respuesta_sistemas' },
            creado_en: '2026-12-28 16:05:44'
          },
          {
            id: 103,
            tabla_nombre: 'usuarios',
            registro_id: '4',
            operacion: 'UPDATE',
            usuario_actor: 'gabriel@donyeyo.com.ar',
            datos_anteriores_json: { roles: ['solicitante'] },
            datos_nuevos_json: { roles: ['responsable'] },
            creado_en: '2026-12-29 09:10:02'
          },
          {
            id: 104,
            tabla_nombre: 'sistema_mantenimiento',
            registro_id: 'reset_operativo',
            operacion: 'DELETE',
            usuario_actor: 'gabriel@donyeyo.com.ar',
            datos_anteriores_json: { opciones: { incluir_solicitudes: true }, eliminados: { solicitudes: 3 } },
            datos_nuevos_json: { accion: 'reinicio_operativo_selectivo', auditoria_preservada: true },
            creado_en: '2026-12-29 10:15:30'
          }
        ]
      }
    })
  );
  await page.route('**/api/notificadores*', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            id: 1,
            usuario_id: 5,
            usuario_nombre: 'Ana Martínez',
            notificado_usuario_id: 4,
            notificado_nombre: 'Carlos Pereyra',
            area_id: 2,
            area_nombre: 'Producción y Planta',
            requiere_aprobacion: true
          }
        ]
      }
    })
  );
  await page.route('**/api/reglas-aprobacion*', (route) =>
    route.fulfill({
      json: {
        items: [
          {
            id: 1,
            area_id: 2,
            area_nombre: 'Producción y Planta',
            tipo_solicitud_id: 1,
            tipo_nombre: 'Soporte de Software / ERP',
            aprobador_usuario_id: 4,
            aprobador_nombre: 'Carlos Pereyra'
          }
        ]
      }
    })
  );
}

async function captureDesktop(browser, role, urlPath, filename, { preRoute = null, prep = null } = {}) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 780 },
    deviceScaleFactor: 2
  });
  const page = await context.newPage();
  await setupMockApi(page, { userRoleMode: role });
  await applyManualMockExtras(page);
  if (preRoute) await preRoute(page);
  await page.goto(`${BASE_URL}${urlPath}`);
  await waitStable(page, 650);
  if (prep) {
    await prep(page);
    await waitStable(page, 450);
  }
  await page.screenshot({ path: path.join(outDir, filename), fullPage: false });
  await context.close();
  console.log(`[manual:cap] OK ${filename}`);
}

async function main() {
  const viteProc = startViteServer();
  let browser;
  try {
    await waitForServer(BASE_URL);
    browser = await chromium.launch();

    // 01. Login sin sesión
    {
      const context = await browser.newContext({ viewport: { width: 1280, height: 780 }, deviceScaleFactor: 2 });
      const page = await context.newPage();
      await page.route('**/api/me', (route) => route.fulfill({ status: 401, json: { error: 'Sesión no autenticada.' } }));
      await page.goto(`${BASE_URL}/login`);
      await waitStable(page, 650);
      await page.screenshot({ path: path.join(outDir, '01-login.png'), fullPage: false });
      await context.close();
      console.log('[manual:cap] OK 01-login.png');
    }

    // 02-05. Solicitante
    await captureDesktop(browser, 'solicitante', '/', '02-solicitante-portal.png');
    await captureDesktop(browser, 'solicitante', '/nueva-solicitud', '03-solicitante-nueva-solicitud.png');
    await captureDesktop(browser, 'solicitante', '/tracking/1', '04-solicitante-tracking.png');
    {
      const context = await browser.newContext({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true
      });
      const page = await context.newPage();
      await setupMockApi(page, { userRoleMode: 'solicitante' });
      await applyManualMockExtras(page);
      await page.goto(`${BASE_URL}/nueva-solicitud`);
      await waitStable(page, 650);
      await page.screenshot({ path: path.join(outDir, '05-solicitante-mobile.png'), fullPage: false });
      await context.close();
      console.log('[manual:cap] OK 05-solicitante-mobile.png');
    }

    // 06-08. Responsable / Autorizador
    await captureDesktop(browser, 'responsable', '/', '06-responsable-portal.png');
    await captureDesktop(browser, 'responsable', '/aprobar-email?token=test-tok-1&accion=aprobar', '07-responsable-aprobar-email.png');
    await captureDesktop(browser, 'responsable', '/aprobar-email?token=used-tok-1234567890', '08-responsable-ya-decidido.png', {
      preRoute: async (page) => {
        await page.route('**/api/aprobaciones-email/verificar*', (route) =>
          route.fulfill({
            status: 200,
            json: {
              valido: false,
              expirado: false,
              usado: true,
              estado_autorizador: 'aprobada',
              autorizador: { nombre: 'Carlos Pereyra', email: 'jefe.produccion@donyeyo.com.ar' },
              solicitud: {
                id: 1,
                codigo: 'DY-0001',
                titulo: 'Implementación Portal DY Planner',
                descripcion: '<p>Solicitud ya aprobada previamente por el responsable del área.</p>',
                solicitante_nombre: 'Ana Martínez',
                prioridad_usuario: 'alta',
                estado_aprobacion: 'aprobada',
                modo_aprobacion: 'cualquiera'
              }
            }
          })
        );
      }
    });

    // 09-16. Equipos de Sistemas (Técnico / Desarrollo)
    await captureDesktop(browser, 'systems', '/', '09-sistemas-dashboard.png');
    await captureDesktop(browser, 'systems', '/portal', '10-sistemas-solicitudes.png');
    await captureDesktop(browser, 'systems', '/solicitudes/1', '11-sistemas-ficha-detalle.png');
    await captureDesktop(browser, 'systems', '/kanban', '12-sistemas-tablero.png');
    await captureDesktop(browser, 'systems', '/backlog', '13-sistemas-backlog-sprints.png');
    await captureDesktop(browser, 'systems', '/objetivos', '14-sistemas-objetivos.png');
    await captureDesktop(browser, 'systems', '/informes', '15-sistemas-informes.png');
    await captureDesktop(browser, 'systems', '/auditoria', '16-sistemas-auditoria.png');

    // 17-18. Gerencia
    await captureDesktop(browser, 'gerencia', '/', '17-gerencia-dashboard.png');
    await captureDesktop(browser, 'gerencia', '/kanban', '18-gerencia-tablero-readonly.png');

    // 19-22. Sysadmin (Configuraciones + Zona de Peligro)
    await captureDesktop(browser, 'systems', '/configuraciones', '19-sysadmin-config-general.png');
    await captureDesktop(browser, 'systems', '/configuraciones', '20-sysadmin-usuarios.png', {
      prep: async (page) => {
        await page.getByRole('button', { name: 'Usuarios y Rol' }).click();
      }
    });
    await captureDesktop(browser, 'systems', '/configuraciones', '21-sysadmin-catalogos.png', {
      prep: async (page) => {
        await page.getByRole('button', { name: 'Catálogos y Listas' }).click();
      }
    });
    await captureDesktop(browser, 'systems', '/configuraciones', '22-sysadmin-danger-area.png', {
      prep: async (page) => {
        await page.getByTestId('tab-danger-area').click();
        await page.getByTestId('danger-opt-agiles').check();
        await page.getByTestId('danger-opt-objetivos').check();
      }
    });

    console.log(`[manual:cap] 22 capturas completas en ${outDir}`);
  } finally {
    if (browser) await browser.close();
    stopProcessTree(viteProc);
  }
}

main().catch((err) => {
  console.error('[manual:cap] Error:', err);
  process.exit(1);
});
