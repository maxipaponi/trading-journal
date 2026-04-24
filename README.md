# Trading Journal · v2

Diario de operaciones de forex con análisis temporal, calendario y métricas en porcentaje. Datos guardados localmente en el navegador (LocalStorage). Por **Maxi Paponi**.

## Setup

```bash
npm install
npm run dev      # arranca en http://localhost:5173
npm run build    # build de producción en /dist
npm run preview  # sirve el build local
```

## Qué cambió en v2 respecto a v1

El modelo de datos pasó de "una cuenta global con capital fijo" a **una cuenta por operación**. Cada trade ahora carga dos campos nuevos:

- **`accountValue`** — el capital de la cuenta cuando se hizo ese trade. El `%` del trade es `pnl / accountValue * 100`. Esto permite comparar rendimiento entre cuentas de distinto tamaño (un $25 en una cuenta de $5K es 0.50%; el mismo $25 en una de $50K es 0.05%).
- **`tz`** — el timezone (offset GMT) en el que se cargó la operación. Se usa para mostrar/editar las fechas en la misma TZ original, sin alterar el momento UTC almacenado.

Los **settings** ahora solo guardan:
- `currency` (USD por defecto)
- `defaultTimezone` — el TZ que se preselecciona al cargar nuevas operaciones (configurable en Ajustes). Reemplaza a `brokerOffset`.

El campo `initialCapital` fue **removido** (ahora cada trade carga su propio valor de cuenta).

### Migración automática v1 → v2

Al abrir la app por primera vez, si hay datos en `forex-journal-v1` se migran transparentemente a `forex-journal-v2`:
- `settings.brokerOffset` → `settings.defaultTimezone` y se aplica como `tz` a cada trade migrado.
- `settings.initialCapital` → se aplica como `accountValue` a cada trade migrado (o `$10.000` si no estaba seteado).

El `localStorage` viejo no se borra, así que es seguro.

## Métricas

Todas las métricas agregadas usan **% como métrica primaria** y **$ como métrica secundaria**:

- **Dashboard** — KPIs duales en %/$, curva acumulada en %, mensual en %, best/worst en %.
- **Lista de operaciones** — columnas para `%` y `Valor cuenta`.
- **Calendario** — celdas pintadas e intensidad por % diario, label visible en %, tooltip con %+$.
- **Análisis temporal** — barras por hora/día y heatmap usan %; mejor/peor hora-día se rankean por %.
- **Drawdown** — calculado sobre la curva de % acumulado.

## Excel I/O

Las columnas del export/import son:

```
Apertura · Cierre · Par · Tipo · Lotes · PnL · Valor Cuenta · Timezone (GMT) · Notas
```

`Valor Cuenta` y `Timezone (GMT)` son **opcionales** al importar — si faltan se usa `$10.000` y el `defaultTimezone` configurado. El parser también acepta variantes en inglés (`Account`, `TZ`, `GMT`, `Open`, `Close`, `Symbol`, etc.).

El export es **lossless** — usa el `tz` propio de cada operación para serializar las fechas, así que un round-trip export → editar en Excel → reimportar conserva toda la info.

Plantilla descargable disponible desde el importador (`Agregar → Desde Excel/CSV → Plantilla`).

## Stack

- **React 18** + **Vite 5**
- **Recharts** para gráficos
- **lucide-react** para iconos
- **xlsx** (SheetJS) para Excel I/O
- **Tailwind CSS** (utility classes); estilos custom inyectados en `<style>` dentro del componente raíz para variables CSS y glassmorphism.
- **Fonts**: Fraunces (display), JetBrains Mono (datos), Manrope (UI) — cargadas vía Google Fonts.

## Estructura

```
.
├── index.html
├── package.json
├── vite.config.js
├── tailwind.config.js
├── postcss.config.js
└── src/
    ├── main.jsx       # entry React
    ├── index.css      # Tailwind directives
    └── App.jsx        # toda la app (~2200 líneas, bien comentada por sección)
```

## Persistencia

- Storage: `localStorage` con la key `forex-journal-v2`.
- Backup recomendado: **Ajustes → Exportar Excel** o **Exportar JSON**.
- Borrar todo: **Ajustes → Borrar todo** (irreversible).
