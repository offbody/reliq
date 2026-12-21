# Trailo

React 18 + TypeScript + Vite, MapLibre GL JS, Tailwind CSS 3 and shadcn/ui.

## Local development

```sh
npm install
npm run dev
npm run build
```

The dev server uses `http://127.0.0.1:5173` and fails if the port is occupied, rather than silently starting another preview. Tailwind is pinned to this project's configuration both in PostCSS and with `@config` in the stylesheet.

```sh
npm run check:styles
# With npm run dev running in another terminal:
npm run check:dev
```

## UI components

shadcn/ui is initialized with the New York style, Zinc base, CSS variables and Lucide icons. The configuration is in `components.json`. The `@/` alias points to `src/` in both TypeScript and Vite.

Installed registry components: Button, Switch, Input, Card and Badge. These are editable source files in `src/components/ui/`, not a separate runtime component library. They are used in the map controls, place search, rail inspector and train status badge. Button spacing and shape are customized to preserve the compact Trailo interface.

```sh
npm run ui:info
npm run ui:add -- dialog
```

The commands pin shadcn CLI 2.3.0 for this React 18 / Tailwind 3 project. Do not reinitialize or force-overwrite customized components during routine additions. Theme variables in `src/styles.css` use HSL channels, matching the `hsl(var(...))` mappings in `tailwind.config.ts`. The active theme remains light; JetBrains Mono is served locally.

The original map style is `public/rail-control-style.json`. UI theme changes must not modify the map style or the rail-selection animation.
