/* =========================================================
   Configuración Global — Control Físico Soplado
   ========================================================= */

export const APP_CONFIG = {
  // Pega aquí tu URL desplegada de Google Apps Script (Web App /exec)
  // También puedes configurarla directamente desde el botón de engrane en la app.
  DEFAULT_SCRIPT_URL: 'https://script.google.com/macros/s/AKfycbzbKLjUQE4yWu0nuxseaaS7bTuD-UB1aMmGVqO4jQRZQP2vnR4sL10jHUmJy1P_Jy_64A/exec',

  CURRENCY_SYMBOL: 'Bs',

  // Auditores disponibles (3 supervisores + opción operador)
  AUDITORS: ['Sup. 1', 'Sup. 2', 'Sup. 3', 'Operador Planta'],

  SHIFTS: ['Turno A', 'Turno B', 'Turno C'],

  CATEGORIES: [
    'VIRGEN',
    'MOLIDO',
    'MASTERBATCH',
    'PREFORMAS',
    'PROD. TERMINADO',
    'INSUMOS',
  ],

  QUICK_OBSERVATIONS: [
    'Saco roto',
    'Pendiente moler',
    'En máquina activa',
    'Retenido calidad',
    'Bolsa sin etiqueta',
  ],

  // Factores de empaque por defecto (editables en cada ítem)
  DEFAULT_PACK_FACTOR: {
    KGS: 25, // 25 kg por bolsa estándar
    UN: 90,  // 90 unidades por bolsón estándar
  },

  // Umbral para clasificar faltante/desvío como Crítico vs Desvío Menor
  // Crítico si |costoDif| >= 150 Bs o |diferencia / sistema| >= 5%
  CRITICAL_COST_BS: 150,
  CRITICAL_PCT: 0.05,

  STORAGE_KEYS: {
    ITEMS: 'cfs_tr4_items_v1',
    SETTINGS: 'cfs_settings_v1',
  },
};

// Datos iniciales reales basados en tu reporte TR4 para pruebas inmediatas
export const DEMO_ITEMS = [
  {
    codigo: '500.104.002',
    nombre: 'PEBD EB 853/72 Braskem',
    unidad: 'KGS',
    categoria: 'VIRGEN',
    sistema: 615.74,
    valor: 1237.17,
    costoUnitario: 2.009241,
    packFactor: 25,
    racks: [
      { nombre: 'Rack Principal', paquetes: 20, factor: 25, suelto: 12.5 },
      { nombre: 'Pie de Máquina QCM-75', paquetes: 4, factor: 25, suelto: 3.24 },
    ],
    fisico: 615.74,
    contado: true,
    observaciones: ['En máquina activa'],
    notaLibre: '',
    auditor: 'Sup. 1',
    fechaAuditada: '2026-12-03 08:15',
  },
  {
    codigo: '500.104.021',
    nombre: 'PVC Composto de 25 Kgr.',
    unidad: 'KGS',
    categoria: 'VIRGEN',
    sistema: 1560.99,
    valor: 3941.77,
    costoUnitario: 2.525173,
    packFactor: 25,
    racks: [
      { nombre: 'Rack Principal', paquetes: 58, factor: 25, suelto: 10.5 },
    ],
    fisico: 1460.5,
    contado: true,
    observaciones: ['Saco roto'],
    notaLibre: '1 saco con fuga en tarima B',
    auditor: 'Sup. 1',
    fechaAuditada: '2026-12-03 08:30',
  },
  {
    codigo: '500.104.051',
    nombre: 'Master bach PEBD negro E-4800/6-IE',
    unidad: 'KGS',
    categoria: 'MASTERBATCH',
    sistema: 31.23,
    valor: 95.26,
    costoUnitario: 3.050272,
    packFactor: 25,
    racks: [
      { nombre: 'Rack Masterbatch', paquetes: 1, factor: 25, suelto: 5.0 },
    ],
    fisico: 30.0,
    contado: true,
    observaciones: [],
    notaLibre: 'Bolsa abierta en dosificador',
    auditor: 'Sup. 2',
    fechaAuditada: '2026-12-03 08:42',
  },
  {
    codigo: '500.104.056',
    nombre: 'PEAD GF 4950 / HD5502 M BRASKEM',
    unidad: 'KGS',
    categoria: 'VIRGEN',
    sistema: 2809.26,
    valor: 4305.37,
    costoUnitario: 1.532564,
    packFactor: 25,
    racks: [
      { nombre: 'Rack Principal', paquetes: 112, factor: 25, suelto: 24.5 },
    ],
    fisico: 2824.5,
    contado: true,
    observaciones: [],
    notaLibre: 'Sobrante a favor en tolva',
    auditor: 'Sup. 2',
    fechaAuditada: '2026-12-03 09:05',
  },
  {
    codigo: '500.104.058',
    nombre: 'Polipropileno de Soplo RP 131 BRASKEM',
    unidad: 'KGS',
    categoria: 'VIRGEN',
    sistema: 637.80,
    valor: 1304.33,
    costoUnitario: 2.045045,
    packFactor: 25,
    racks: [
      { nombre: 'Rack Principal', paquetes: 0, factor: 25, suelto: 0 },
    ],
    fisico: null,
    contado: false,
    observaciones: [],
    notaLibre: '',
    auditor: '',
    fechaAuditada: '',
  },
  {
    codigo: '500.104.080',
    nombre: 'Master oro/dorado E4500/14-IE',
    unidad: 'KGS',
    categoria: 'MASTERBATCH',
    sistema: 11.36,
    valor: 156.92,
    costoUnitario: 13.813380,
    packFactor: 25,
    racks: [
      { nombre: 'Rack Masterbatch', paquetes: 0, factor: 25, suelto: 0 },
    ],
    fisico: null,
    contado: false,
    observaciones: [],
    notaLibre: '',
    auditor: '',
    fechaAuditada: '',
  },
  {
    codigo: '500.128.340',
    nombre: 'Envase PET 2L Soplado (PET-1)',
    unidad: 'UN',
    categoria: 'PROD. TERMINADO',
    sistema: 1285,
    valor: 2184.50,
    costoUnitario: 1.70,
    packFactor: 90,
    racks: [
      { nombre: 'Estiba PT #1', paquetes: 14, factor: 90, suelto: 25 },
    ],
    fisico: 1285,
    contado: true,
    observaciones: [],
    notaLibre: '',
    auditor: 'Sup. 3',
    fechaAuditada: '2026-12-03 09:15',
  },
  {
    codigo: '500.210.015',
    nombre: 'Molido HDPE Natural Post-Soplado',
    unidad: 'KGS',
    categoria: 'MOLIDO',
    sistema: 420.0,
    valor: 378.00,
    costoUnitario: 0.90,
    packFactor: 25,
    racks: [
      { nombre: 'Zona Molino', paquetes: 0, factor: 25, suelto: 0 },
    ],
    fisico: null,
    contado: false,
    observaciones: ['Pendiente moler'],
    notaLibre: '',
    auditor: '',
    fechaAuditada: '',
  },
  {
    codigo: '500.305.046',
    nombre: 'Preforma PET 46.6g Cuello 28mm',
    unidad: 'UN',
    categoria: 'PREFORMAS',
    sistema: 9000,
    valor: 2520.00,
    costoUnitario: 0.28,
    packFactor: 1000,
    racks: [
      { nombre: 'Octabin Preformas', paquetes: 8, factor: 1000, suelto: 450 },
    ],
    fisico: 8450,
    contado: true,
    observaciones: [],
    notaLibre: 'Caja abierta en línea PET-1',
    auditor: 'Sup. 3',
    fechaAuditada: '2026-12-03 09:20',
  },
  {
    codigo: '500.401.012',
    nombre: 'Cinta de Embalaje Transparente 48mm x 100m',
    unidad: 'UN',
    categoria: 'INSUMOS',
    sistema: 120,
    valor: 780.00,
    costoUnitario: 6.50,
    packFactor: 36,
    racks: [
      { nombre: 'Estante Insumos', paquetes: 3, factor: 36, suelto: 12 },
    ],
    fisico: 120,
    contado: true,
    observaciones: [],
    notaLibre: '',
    auditor: 'Sup. 1',
    fechaAuditada: '2026-12-03 09:25',
  },
];
