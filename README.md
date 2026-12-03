# Control Físico Soplado (TR4 + GitHub Pages + Google Sheets)

Aplicación web industrial de inventario físico para planta de soplado (HDPE / PET), diseñada con estética Dark MES y dividida en dos modos:

- **Modo Operador (Celular):** Calculadora táctil por rack/ubicación (bolsas enteras × 25 kg + parcial, o bolsones × 90 UN + sueltas), sin exponer precios ni saldos teóricos.
- **Modo Supervisor (Laptop):** Panel KPI en tiempo real, importador con limpieza automática de errores de exportación de TR4 (`615.740 -> 615,74` y `2.009.241 -> 2,009241`), conciliación `Físico - Sistema` en Bolivianos (`Bs`) y exportación lista para Tabla Maestra en Excel.

## Estructura del repositorio
```
control-fisico-soplado/
├── index.html
├── css/
│   └── styles.css
├── js/
│   ├── config.js
│   ├── parser-tr4.js
│   └── app.js
├── apps-script/
│   └── Code.gs
└── README.md
```

## Despliegue rápido (5 minutos)
1. Sube esta carpeta a un repositorio nuevo en GitHub y activa **Settings → Pages → Branch: `main`**.
2. Crea una Google Sheet, abre **Extensiones → Apps Script**, pega el contenido de `apps-script/Code.gs` e impleméntalo como **Aplicación Web** (*Ejecutar como: Yo*, *Acceso: Cualquier persona*).
3. Pega la URL `/exec` en el botón de configuración (Auditor/Turno) dentro de la app o en `js/config.js` (`DEFAULT_SCRIPT_URL`).
