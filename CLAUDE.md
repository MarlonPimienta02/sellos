# CLAUDE.md — Reglas de Seguridad (SelloClub)

Este archivo define las reglas de seguridad obligatorias para cualquier trabajo sobre este repositorio. Se aplica a Claude Code y a cualquier agente que opere sobre el código.

---

## 🚫 Reglas de oro (incumplibles)

1. **Nunca hardcodear secretos.** No commitear claves de API, private keys, tokens, passwords ni archivos de configuración con credenciales reales. Usar variables de entorno y `.env.example` (sin valores reales).
2. **Nunca `curl | bash`.** No ejecutar scripts remotos pipeados directamente al intérprete.
3. **Nunca `--dangerously-skip-permissions`.** No saltarse permisos ni validaciones de seguridad por conveniencia.
4. **No migraciones destructivas de BD sin rollback.** Cualquier cambio destructivo sobre la base de datos debe incluir un plan de rollback probado.
5. **Preguntar antes de tocar fuera del proyecto.** No modificar archivos fuera de la carpeta del proyecto sin autorización explícita del usuario.
6. **Archivos prohibidos para Claude:** `~/.ssh/*`, `~/.aws/*`, y cualquier credencial fuera del proyecto. Nunca leer, escribir ni enviar esos archivos a servicios externos.

---

## 📦 Archivos que NUNCA deben versionarse

Los siguientes archivos contienen secretos o datos sensibles y deben mantenerse fuera de git (ver `.gitignore`):

- `firebase-applet-config.json` — contiene la API key real de Firebase (ya removida del seguimiento)
- `.wallet-passes.json` / `.wallet-data.json` — almacén en memoria de pases Google Wallet
- `.env*` (salvo `.env.example`, que solo lleva placeholders vacíos)
- `*.key`, `*.pem`, `secrets/`

Si un archivo con secretos ya fue commiteado por error, considerarlo **comprometido**: rotar la clave y notificar al usuario. No basta con removerlo del seguimiento; el historial de git lo conserva.

---

## 🔐 Autenticación y autorización

- Todos los endpoints mutantes (`POST`, `PATCH`, `PUT`, `DELETE`) deben exigir autenticación Firebase (`verifyFirebaseIdToken` / `requireFirebaseAuth`).
- Además del auth, cada escritura debe verificar **propiedad o membresía**: `businessOwnerUid == uid del usuario autenticado` o rol de admin verificado.
- Endpoints de lectura que expongan datos de clientes, cupones o notificaciones deben filtrar por negocio/usuario autenticado.
- El login del cliente debe tener rate limiting (lado cliente y lado servidor).

---

## 🔑 Tokens, IDs y criptografía

- `Math.random()` **no es CSPRNG**. No usar para IDs, cupones, QR tokens ni secretos. Usar `crypto.randomUUID()` / `crypto.randomBytes()` de Node.js.
- Los QR tokens deben ser firmados o verificados por el servidor; nunca aceptar `businessOwnerUid`/`createdAt` del cliente sin verificar.
- Los pases Google Wallet deben mintearse solo desde datos verificados y propiedad confirmada. Nunca desde un endpoint público sin control de propiedad.

---

## 🛡️ Reglas de Firestore

- Default-deny sobre `/ {document=**}`.
- Validar IDs con `isValidId = ^[a-zA-Z0-9_\-]{1,128}$`.
- Usar `hasOnly` / `hasAll` para bloquear Ghost Field Injection.
- Usar `affectedKeys()` con `diff()` para inmutabilidad de campos como `ownerUid` y `createdAt`.
- Exigir `createdAt == request.time` para integridad temporal (anti backdating).
- Exigir `request.auth != null` en escrituras.
- Exigir `email_verified == true` para roles de admin.
- Validar cada entidad con su propio plano (`isValidBusiness`, `isValidLoyaltyCard`, `isValidStampEvent`, etc.).

---

## 🌐 Red y HTTP

- Configurar CORS explícitamente (no wildcard abierto en producción).
- Headers de seguridad: `X-Content-Type-Options: nosniff`, `HSTS`, `CSP`.
- Rate limiter por IP en endpoints públicos; considerar rate limiter también en endpoints autenticados.
- Forzar `https:` en URLs de imagen externa; rechazar `http:` (contenido mixto).

---

## 📦 Dependencias

- Mantener dependencias al día (`express`, `firebase`, `@google/genai`, `node-forge`, `dotenv`, `typescript`).
- Verificar que `tsc --noEmit` pase limpio antes de commitear.
- Usar `./node_modules/.bin/tsc` (no `npx tsc`, que puede resolver a un paquete incorrecto).

---

## 🧪 Validación antes de publicar

- [ ] `firebase-applet-config.json` y wallet JSON en `.gitignore` y fuera del seguimiento de git
- [ ] Reglas de Firestore validadas con el emulador (requiere JDK 21+ y `firebase login`)
- [ ] Las 12 pruebas Dirty Dozen retornan `PERMISSION_DENIED`
- [ ] Todos los endpoints mutantes verifican propiedad/miembro del negocio
- [ ] `createSafeId` y `generateCouponCode` usan CSPRNG
- [ ] `handleFirestoreError` no expone información de auth (email, userId, providerInfo)
- [ ] `sanitizeImageUrl` solo permite `https:`
- [ ] Rate limiting en login cliente y endpoints autenticados

---

**Última actualización:** 2026-12-03  
**Autor:** Claude Code (asistente de seguridad)
