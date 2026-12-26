# Guía del Sistema de Diseño — Intranet Aduni Vallejo

Documento oficial de tokens y convenciones visuales del frontend. Todos los módulos deben consumir las variables definidas en `src/index.css`.

---

## 1. Paleta de Colores

### Marca y Acciones Principales
- `var(--color-primary)` / `var(--color-accent)`: `#f97316` — Naranja institucional para botones primarios (CTA), indicadores activos y focos de formulario.
- `var(--color-primary-dark)` / `var(--color-accent-dark)`: `#ea580c` — Estado hover de acciones primarias.
- `var(--color-accent-soft)`: `rgba(249, 115, 22, 0.14)` — Fondos suaves de badges o pestañas activas.
- `var(--color-secondary)`: `#7c3aed` — Acento complementario para badges de roles o indicadores secundarios.

### Superficies y Fondos
- `var(--color-bg-canvas)`: `#0b1120` — Lienzo base de la aplicación.
- `var(--color-background-dark)`: `#0f172a` — Fondo de inputs, cabeceras de tabla y áreas hundidas.
- `var(--color-background-light)` / `var(--color-bg-surface)`: `#162033` — Superficie de tarjetas y paneles.
- `var(--color-background-medium)`: `#1e293b` — Superficie elevada para modales, menús desplegables y popovers.

### Texto y Bordes
- `var(--color-text-primary)`: `#f1f5f9` — Texto principal.
- `var(--color-text-secondary)`: `#94a3b8` — Subtítulos, cabeceras de tabla y etiquetas.
- `var(--color-border)`: `rgba(148, 163, 184, 0.16)` — Borde estándar de tarjetas, tablas e inputs.

### Estados Semánticos
- `var(--color-success)`: `#22c55e` (Confirmación, activo, pagado)
- `var(--color-warning)`: `#f59e0b` (Advertencia, observación, tardanza)
- `var(--color-error)`: `#ef4444` (Error, deuda, retiro, acción destructiva)
- `var(--color-info)`: `#3b82f6` (Información, enlaces auxiliares)

---

## 2. Tipografía y Layout

- `var(--font-sans)`: `'Inter'`, interfaz general.
- `var(--font-mono)`: `'JetBrains Mono'`, DNI, montos, códigos, horarios y puntajes.
- `var(--header-height)`: `64px`
- `var(--sidebar-width)`: `248px`
- `var(--border-radius)`: `10px` (controles), `var(--border-radius-lg)`: `14px`, `var(--border-radius-xl)`: `18px` (tarjetas/modales).
