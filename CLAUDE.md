# Seguridad — Proyecto SelloClub

## Estado
Auditoría de seguridad completada — correcciones aplicadas en código (verificación dinámica en vivo aprobada; pruebas de emulador Firestore pendientes de JDK 21+)

## Reglas obligatorias para agentes y colaboradores
- Toda revisión de app existente sigue las 3 fases: reconocimiento -> auditoría -> corrección y reporte.
- **NUNCA** hardcodear API keys, passwords, private keys, tokens ni secretos en el código. Usar variables de entorno y `.env.example` (solo placeholders vacíos).
- **NUNCA** ejecutar `curl | bash`, `wget | bash` ni scripts remotos sin inspección previa.
- **NUNCA** usar `--dangerously-skip-permissions` ni saltarse validaciones o reglas de seguridad.
- **NUNCA** hacer migraciones destructivas de BD sin plan de rollback probado.
- **Preguntar antes** de leer o escribir fuera de la carpeta del proyecto.
- **Archivos prohibidos:** `~/.ssh/*`, `~/.aws/*` y cualquier credencial fuera del proyecto.

## Archivos que NUNCA deben versionarse (`.gitignore`)
- `.env*` (excepto `.env.example`)
- `firebase-applet-config.json`
- `.wallet-passes.json` / `*.wallet-passes.json` / `.wallet-data.json`
- `secrets/`, `*.key`, `*.pem`

## Checklist de seguridad aplicado
- [x] Secretos hardcodeados revisados (`.env.example` actualizado con `SESSION_SECRET=`; cero secretos privados en código cliente/servidor)
- [x] Autenticación Firebase verificada con certificados RS256 en servidor + persistencia configurable (`applyAuthPersistence`)
- [x] Tokens JWT de Firebase con validación de expiración y verificación de propiedad en servidor (`verifyBusinessOwnership`)
- [x] Autorización por endpoint (anti-IDOR) en rutas de negocio y token HMAC-SHA256 (`sct1.*`) con comparación en tiempo constante (`crypto.timingSafeEqual`) para tarjetas de cliente
- [x] SQL parametrizado: N/A (persistencia principal sobre Firestore con reglas estrictas `firestore.rules` y API REST validada)
- [x] Entradas validadas y sanitizadas (`SAFE_ID_RE`, límites de enteros `clampInt`, sanitización de textos, colores hex y URLs `https:`)
- [x] XSS protegido (renderizado React seguro, sin `dangerouslySetInnerHTML`/`innerHTML`/`eval`, sin handlers `onclick` inline en `landing/index.html`)
- [x] HTTPS obligatorio en URLs externas de imágenes (`sanitizeImageUrl` / `sanitizeHttpsUrl`) y cabecera `Strict-Transport-Security` en producción/HTTPS
- [x] Headers `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `x-powered-by` deshabilitado
- [x] CORS estricto en `/api` sin wildcard `*` (rechaza orígenes no autorizados con HTTP `403`)
- [x] Rate limiting en endpoints públicos, endpoints autenticados y bloqueo temporal progresivo en login cliente (5 intentos -> 30s)
- [x] Auditoría de dependencias ejecutada (`bun audit --json`; avisos restantes son únicamente transitivos de herramientas dev o fijados por `@firebase/firestore`)
- [x] `.env*` y archivos sensibles excluidos en `.gitignore` + escudo HTTP `404` en `server.ts` para `.env*`, `.git*`, `firebase-applet-config.json`, `server.ts`, `*.sql`, etc.
- [ ] `gitleaks detect` / limpieza de historial externo pendiente de ejecución en CI/CD local con el binario instalado
- [ ] Ejecución en vivo del emulador Firestore (`test-emulator-rules.mjs`) pendiente de JDK 21+ en el entorno
- [x] Archivos sensibles fuera del proyecto protegidos (`~/.ssh`, `~/.aws`)
