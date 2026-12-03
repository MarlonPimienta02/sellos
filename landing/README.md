# Landing SelloClub

Landing page minimalista, dinámica y con animaciones GSAP moderna para lanzar [SelloClub](https://github.com/MarlonPimienta02/sellos).

## Estructura

```
landing/
├── index.html   # Página completa (HTML + Tailwind + GSAP vía CDN)
└── README.md    # Este archivo
```

## ¿Qué incluye?

- **Navbar fija** con logo, enlaces y botón "Código abierto" (apunta al repo de GitHub)
- **Hero section** con titular, descripción, dos CTAs y una maqueta de tarjeta de sellos QR
- **Sección "Cómo funciona en 3 pasos"** (registrar negocio, generar QR, fidelizar clientes)
- **Features** (3 tarjetas: Sellos QR, Panel de negocios, Recompensas)
- **Precios** (3 planes: Gratis, Pro destacado, Empresa)
- **CTA final** y **footer** con enlaces a privacidad, términos y GitHub
- **Animaciones GSAP + ScrollTrigger**: elementos aparecen al hacer scroll con efecto *fade-up* escalonado, navbar cambia al scrollear, botones con hover y estados activos

## Tecnologías

- HTML5 semántico
- [Tailwind CSS](https://tailwindcss.com) (vía CDN)
- [GSAP](https://gsap.com) + [ScrollTrigger](https://gsap.com/docs/v3/Plugins/ScrollTrigger) (vía CDN)
- Fuente: [Inter](https://fonts.google.com/specimen/Inter) (Google Fonts)

## Cómo usarlo

1. Abre `landing/index.html` en tu navegador para verla localmente.
2. Para publicarla, sube la carpeta `landing/` a cualquier host estático (GitHub Pages, Netlify, Vercel, Cloudflare Pages, etc.).
3. Edita los enlaces de CTAs (`#precios`, `#como-funciona`) y los botones de compra según tu flujo real de registro.

## Personalización rápida

- Colores: edita las variables CSS en `<style>` (`--accent`, `--bg`, `--surface`, etc.) o las clases Tailwind `bg-emerald-500`.
- Textos: modifica directamente en `index.html`.
- Enlaces al repo: cambia `https://github.com/MarlonPimienta02/sellos` por tu URL real.

## Licencia

Misma licencia que el repositorio SelloClub.