# Reporte de Auditoría y Blindado de Seguridad — SelloClub

**Proyecto:** SelloClub (PWA de fidelización digital con sellos QR, React/Vite + Express + Firebase Auth/Firestore + Google Wallet)  
**Fecha de actualización:** 2026-12-04  
**Estado:** Blindado en código — **Apto para pruebas previas a producción** (completar rotación de secretos de entorno y pruebas con emulador JDK 21+ antes del despliegue público final)

---

## FASE 1 — Reconocimiento

- **Stack tecnológico:**
  - **Frontend:** React 19, Vite 8, Tailwind CSS v4, TypeScript, PWA (`vite-plugin-pwa`), `qrcode.react`, `jsqr`.
  - **Backend:** Express 4 sobre Node/TS (`server.ts`, puerto 3000) con persistencia de respaldo local JSON (`.wallet-data.json`, `.wallet-passes.json`) e integración Google Wallet (`node-forge`/RS256 JWT + REST `walletobjects.googleapis.com`).
  - **Base de datos y Auth:** Firebase Authentication (Google, Apple, Email/Contraseña, Teléfono sintético) + Cloud Firestore (`firestore.rules` default-deny con validación por entidad).
  - **IA / LLM en runtime:** Sin llamadas activas a APIs de IA/LLM en `src/` ni en `server.ts` (`@google/genai` está declarado en `package.json` sin invocación en runtime).

---

## FASE 2 — Checklist de Auditoría (Estado Final)

### A. Secretos y credenciales
- **PASA** — No existen contraseñas, llaves privadas ni secretos de servidor hardcodeados. `GOOGLE_WALLET_*` y `SESSION_SECRET` se leen desde `process.env`.
- **PASA** — `.env*` (excepto `.env.example`), `firebase-applet-config.json`, `.wallet-passes.json`, `.wallet-data.json`, `*.key`, `*.pem` están en `.gitignore`.
- **PENDIENTE (Operación/CI)** — Ejecutar `gitleaks detect` antes de publicar en repositorios públicos; confirmar que ningún commit histórico antiguo conserve `firebase-applet-config.json`.
- **PASA** — Se agregó `SESSION_SECRET=` (placeholder vacío) a `.env.example`.

### B. Autenticación y sesiones
- **PASA** — Las contraseñas se gestionan mediante Firebase Auth (nunca almacenadas ni hasheadas manualmente en texto plano/MD5/SHA1).
- **PASA** — Tokens ID de Firebase verificados criptográficamente en servidor (`verifyFirebaseIdToken`, RS256 con certificados públicos x509 de Google).
- **PASA (Corregido)** — Persistencia de sesión configurable (`applyAuthPersistence` con `browserLocalPersistence` o `browserSessionPersistence`) y bloqueo temporal en UI de login tras 5 intentos fallidos (30s).
- **PASA** — `signOutUser` cierra sesión en Firebase Auth y limpia estado local de negocio.

### C. Autorización y control de acceso
- **PASA (Corregido)** — Propiedad verificada en servidor (`verifyBusinessOwnership`) consultando el documento `businesses/{businessId}` en Firestore REST para todos los endpoints administrativos/de caja (`/api/stamps/scan`, `/api/referrals/scan-award`, `/api/wallet/sync-stamps`, `/api/customers/lookup`, `/api/notifications` POST, `/api/coupons/validate`).
- **PASA (Corregido)** — Flujos de cliente invitado (sin cuenta) autenticados mediante token HMAC-SHA256 por tarjeta (`x-card-token: sct1.<hmac>`, validado con `crypto.timingSafeEqual`) en `/api/wallet/prepare-pass`, `/api/referrals`, `/api/referrals/stats`, `/api/notifications` GET/PATCH y `/api/coupons` GET.
- **PASA** — `firestore.rules` implementa *default-deny*, `hasOnly`, validación de IDs (`SAFE_ID_RE`), inmutabilidad de `ownerUid`/`createdAt`, `email_verified == true` para administradores y rangos en COP.

### D. Inyecciones y validación de entradas
- **N/A (SQL runtime)** — La aplicación no ejecuta SQL en runtime (usa Firestore + store tipado en servidor).
- **PASA** — Validación estricta de IDs (`^[a-zA-Z0-9_-]{1,128}$`), textos saneados, colores hexadecimales, rangos enteros (`clampInt`) y URLs de imagen solo `https:` o Data URI raster validado (`<= 62 KB` / subida max `10 MB`).
- **PASA (Corregido)** — Sin `dangerouslySetInnerHTML`, `innerHTML` ni `eval`; eliminado handler `onclick` inline en `landing/index.html`.

### E. Configuración de red y HTTP
- **PASA (Corregido)** — Cabeceras `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security` (en producción/HTTPS), `Content-Security-Policy` y `x-powered-by` deshabilitado.
- **PASA (Corregido)** — CORS restringido por origen en `/api/*` (nunca `*`; rechaza orígenes desconocidos con `403`).
- **PASA (Corregido)** — Rate limiting en endpoints públicos **y** autenticados (`publicReadLimiter`, `publicWriteLimiter`, `authReadLimiter`, `authWriteLimiter`).
- **PASA (Corregido)** — Manejador seguro de errores en Express + sanitización de `handleFirestoreError` en cliente (sin exposición de PII ni stack traces).

### F. Dependencias y cadena de suministro
- **PASA (Auditado)** — `bun audit --json` ejecutado: 5 avisos de severidad moderada/alta corresponden únicamente a subdependencias dev (`eslint`, `workbox-build`) o al rango `~1.9.0` fijado internamente por `@firebase/firestore` (`@grpc/grpc-js`), sin vector directo en runtime sobre las rutas expuestas.

### G. Exposición de archivos y metadatos
- **PASA (Corregido)** — Escudo HTTP `BLOCKED_PATH_RE` que responde `404` inmediato ante solicitudes a `.env*`, `.git*`, `firebase-applet-config.json`, `.wallet-*`, `server.ts`, `firestore.rules*`, `package*.json`, `docs/*`, `*.sql`, `*.bak`, `*.pem`, `*.key`.

### H. IA / LLM
- **N/A** — Sin integraciones de IA/LLM en tiempo de ejecución.

---

## FASE 3 — Correcciones Aplicadas y Pendientes

| ID | Severidad | Archivo(s) | Qué fallaba | Corrección aplicada |
|---|---|---|---|---|
| **H-01** | **Crítica** | `server.ts`, `src/context/LoyaltyContext.tsx`, `src/components/ui/customer-wallet.tsx` | Endpoints de cliente y caja sin validación de propiedad de negocio en Firestore ni aislamiento por tarjeta; `/api/wallet/prepare-pass` permitía emitir pases arbitrarios con `stampsCount` manipulable desde cliente. | Implementado `verifyBusinessOwnership` contra Firestore REST + tokens HMAC-SHA256 por tarjeta (`sct1.<hmac>` con `timingSafeEqual`). `/api/wallet/prepare-pass` exige token de tarjeta o sesión de dueño y usa contadores autoritativos del servidor. |
| **H-02** | **Alta** | `server.ts` | `/api/customers/register` confiaba en `businessOwnerUid`/`totalStampsRequired` del cliente y podía devolver tarjetas existentes sin protección; faltaba verificación de negocio real en Firestore. | Consulta autoritativa de negocio en Firestore (`fetchFirestoreBusiness`), ignora `customerUid`/`stampsCount` del cliente y solo entrega `cardAccessToken` cuando `created === true`. |
| **H-03** | **Alta** | `server.ts` | Ausencia de cabeceras HTTP de seguridad (`CSP`, `HSTS`, `X-Content-Type-Options`), CORS no restringido en `/api` y posible exposición de rutas de configuración/código fuente por HTTP. | Middleware global de cabeceras de seguridad, desactivación de `x-powered-by`, validación estricta de origen CORS (`403` en orígenes ajenos) y bloqueo `404` (`BLOCKED_PATH_RE`). |
| **H-04** | **Media** | `server.ts` | Rutas autenticadas sin rate limiter y errores JSON/internos sin manejador Express centralizado. | Aplicados `authReadLimiter` / `authWriteLimiter` en todas las rutas protegidas y middleware final de error sin stack traces. |
| **H-05** | **Media** | `src/components/ui/sign-in-3.tsx`, `src/lib/firebase.ts` | Formulario de login sin bloqueo temporal por fuerza bruta y checkbox «Mantener sesión iniciada» sin persistencia aplicada en Firebase Auth. | Añadido bloqueo de 30s tras 5 fallos consecutivos y `applyAuthPersistence(rememberSession)` con `browserLocalPersistence` / `browserSessionPersistence`. |
| **H-06** | **Baja** | `landing/index.html`, `.env.example` | Handler `onclick` inline en navbar, precios `$12` desalineados a COP y falta de `SESSION_SECRET` en `.env.example`. | Listener JS no-inline (`brand-home-btn`), precio Pro actualizado a `$119.000 COP /mes` y `SESSION_SECRET=` añadido a `.env.example`. |

### Pendientes operativos para despliegue en producción
1. Configurar un secreto fuerte y persistente en `SESSION_SECRET` (ej. 32+ bytes aleatorios) junto con `APP_URL=https://tu-dominio.com` en el entorno de producción (Cloud Run / servidor) para evitar que los tokens HMAC de tarjetas se invaliden entre reinicios.
2. Instalar **JDK 21+** en el entorno de pruebas/CI para ejecutar `node test-emulator-rules.mjs` contra el emulador local de Firebase Firestore.
3. Ejecutar `gitleaks detect` sobre el repositorio Git local antes de hacerlo público; si `firebase-applet-config.json` estuvo alguna vez en commits antiguos, limpiar historial y rotar credenciales en Google Cloud / Firebase.
