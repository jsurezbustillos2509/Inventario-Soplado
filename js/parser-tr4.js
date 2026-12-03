/* =========================================================
   Motor de Limpieza y Normalización TR4 (parser-tr4.js)
   ---------------------------------------------------------
   Resuelve el bug de exportación de TR4:
   - CANTIDAD viene con 3 decimales y puntos cada 3 dígitos
     ej: "615.740" -> 615.74 | "1.560.990" -> 1560.99
     o en UNIDADES "9.000" -> 9000 (verificado contra VALOR)
   - COSTO_UNITARIO viene con 6 decimales y puntos cada 3 dígitos
     ej: "2.009.241" -> 2.009241 | "13.813.380" -> 13.813380
   - VALOR viene en decimal estándar ej: "1237.17" o "1.304,33"
   ========================================================= */

/**
 * Clasifica automáticamente un ítem de TR4 según su descripción y unidad.
 */
export function detectCategory(nombre = '', unidad = 'KGS') {
  const txt = nombre.toLowerCase();
  if (txt.includes('master') || txt.includes('pigment') || txt.includes('aditivo')) {
    return 'MASTERBATCH';
  }
  if (txt.includes('molido') || txt.includes('recuperad') || txt.includes('regrind') || txt.includes('scrap')) {
    return 'MOLIDO';
  }
  if (txt.includes('preforma')) {
    return 'PREFORMAS';
  }
  if (
    txt.includes('cinta') ||
    txt.includes('bolsa') ||
    txt.includes('etiqueta') ||
    txt.includes('caja') ||
    txt.includes('stretch') ||
    txt.includes('film') ||
    txt.includes('tapa') ||
    txt.includes('tapon') ||
    txt.includes('tapón')
  ) {
    return 'INSUMOS';
  }
  if (
    txt.includes('pebd') ||
    txt.includes('pead') ||
    txt.includes('hdpe') ||
    txt.includes('ldpe') ||
    txt.includes('polipropileno') ||
    txt.includes('resina') ||
    txt.includes('pvc') ||
    txt.includes('pellet') ||
    txt.includes('braskem')
  ) {
    return 'VIRGEN';
  }
  return unidad === 'UN' ? 'PROD. TERMINADO' : 'VIRGEN';
}

/**
 * Normaliza el código TR4 al formato exacto XXXXXX.XXX (ej. 500104.125).
 */
export function normalizeTr4Code(raw = '') {
  const clean = String(raw || '').trim().replace(/\s+/g, '');
  if (!clean) return '';
  if (/^\d{6}\.\d{3}$/.test(clean)) return clean;
  const digits = clean.replace(/\D/g, '');
  if (digits.length === 9) {
    return `${digits.slice(0, 6)}.${digits.slice(6)}`;
  }
  return clean;
}

/**
 * Normaliza la unidad a KGS o UN.
 */
export function normalizeUnit(raw = '') {
  const u = String(raw || '').trim().toUpperCase();
  if (u.startsWith('KG') || u === 'KGR' || u === 'KILO' || u === 'KILOS') return 'KGS';
  if (u.startsWith('UN') || u.startsWith('PZ') || u === 'U' || u === 'PC') return 'UN';
  return u || 'KGS';
}

/**
 * Parsea un número estándar (maneja tanto "1237.17" como "1.304,33").
 */
export function parseStandardNumber(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  let s = String(raw || '').trim().replace(/[Bs$\s]/g, '');
  if (!s) return 0;

  const hasComma = s.includes(',');
  const hasDot = s.includes('.');

  if (hasComma && hasDot) {
    // Si la coma está después del último punto: formato europeo "1.304,33"
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      // Formato US "1,304.33"
      s = s.replace(/,/g, '');
    }
  } else if (hasComma && !hasDot) {
    s = s.replace(',', '.');
  }
  const n = parseFloat(s);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Extrae candidatos numéricos de un campo con puntos TR4.
 */
function buildCandidates(raw, defaultDivisor) {
  const str = String(raw || '').trim();
  if (!str) return [0];

  const candidates = new Set();
  const isNegative = str.startsWith('-');
  const sign = isNegative ? -1 : 1;

  // Si trae coma decimal (ya fue limpiado o es formato LatAm)
  if (str.includes(',')) {
    candidates.add(parseStandardNumber(str));
  }

  // Patrón clásico TR4: dígitos separados por puntos cada 3 posiciones (ej: 1.560.990 o 615.740 o 13.813.380)
  const digitsOnly = str.replace(/[^0-9]/g, '');
  if (digitsOnly.length > 0) {
    const intVal = parseInt(digitsOnly, 10) * sign;
    candidates.add(intVal / defaultDivisor);
    candidates.add(intVal / 1000);
    candidates.add(intVal / 1000000);
    candidates.add(intVal);
  }

  // Float directo si solo tiene un punto
  const dotCount = (str.match(/\./g) || []).length;
  if (dotCount <= 1 && !str.includes(',')) {
    const direct = parseFloat(str);
    if (Number.isFinite(direct)) candidates.add(direct);
  }

  return Array.from(candidates).filter((v) => Number.isFinite(v));
}

/**
 * Limpia el trío (CANTIDAD, VALOR, COSTO_UNITARIO) de TR4 usando validación cruzada matemática:
 * Cantidad × Costo_Unitario ≈ Valor
 */
export function cleanTr4Numbers(rawCantidad, rawValor, rawCostoUnit, unidad = 'KGS') {
  const valor = parseStandardNumber(rawValor);
  const strQty = String(rawCantidad || '').trim();
  const strCost = String(rawCostoUnit || '').trim();

  // Reglas por defecto según el patrón comprobado de TR4
  const qtyDotPattern = /^-?\d{1,3}(\.\d{3})+$/;
  const costDotPattern = /^-?\d{1,3}(\.\d{3})+$/;

  const qtyDefaultDiv = unidad === 'KGS' ? 1000 : 1;
  const costDefaultDiv = 1000000;

  let qtyDefault = qtyDotPattern.test(strQty)
    ? parseInt(strQty.replace(/[^0-9-]/g, ''), 10) / qtyDefaultDiv
    : parseStandardNumber(strQty);

  let costDefault = costDotPattern.test(strCost)
    ? parseInt(strCost.replace(/[^0-9-]/g, ''), 10) / costDefaultDiv
    : parseStandardNumber(strCost);

  // Si hay VALOR > 0, probamos candidatos para encontrar la coincidencia exacta
  if (valor > 0) {
    const qtyCandidates = buildCandidates(strQty, 1000);
    const costCandidates = buildCandidates(strCost, 1000000);

    let bestPair = null;
    let bestRelError = Infinity;

    for (const q of qtyCandidates) {
      if (q <= 0) continue;
      for (const c of costCandidates) {
        if (c <= 0) continue;
        const prod = q * c;
        const relErr = Math.abs(prod - valor) / valor;
        if (relErr < bestRelError) {
          bestRelError = relErr;
          bestPair = { cantidad: q, costoUnitario: c, verified: relErr < 0.015 };
        }
      }
    }

    if (bestPair && bestRelError < 0.02) {
      return {
        cantidad: roundNum(bestPair.cantidad, unidad === 'UN' ? 0 : 2),
        valor: roundNum(valor, 2),
        costoUnitario: roundNum(bestPair.costoUnitario, 6),
        verified: true,
        wasFixed:
          String(rawCantidad).includes('.') || String(rawCostoUnit).includes('.'),
      };
    }

    // Si faltaba costo unitario pero tenemos cantidad y valor
    if (qtyDefault > 0 && costDefault === 0) {
      costDefault = valor / qtyDefault;
    }
  }

  return {
    cantidad: roundNum(qtyDefault, unidad === 'UN' ? 0 : 2),
    valor: roundNum(valor, 2),
    costoUnitario: roundNum(costDefault, 6),
    verified: valor > 0 && Math.abs(qtyDefault * costDefault - valor) / Math.max(valor, 1) < 0.02,
    wasFixed: qtyDotPattern.test(strQty) || costDotPattern.test(strCost),
  };
}

export function roundNum(n, decimals = 2) {
  const factor = Math.pow(10, decimals);
  return Math.round((Number(n) || 0) * factor) / factor;
}

/**
 * Detecta el delimitador de texto pegado desde Excel o archivo CSV/TSV.
 */
function detectDelimiter(lines) {
  const sample = lines.slice(0, 5).join('\n');
  const tabs = (sample.match(/\t/g) || []).length;
  const semis = (sample.match(/;/g) || []).length;
  const commas = (sample.match(/,/g) || []).length;
  if (tabs >= semis && tabs >= commas && tabs > 0) return '	';
  if (semis >= commas && semis > 0) return ';';
  return ',';
}

/**
 * Divide una línea respetando comillas.
 */
function splitLine(line, delimiter) {
  if (delimiter === '\t') return line.split('\t').map((c) => c.trim());
  const result = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === delimiter && !inQuotes) {
      result.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

/**
 * Parsea texto crudo pegado desde Excel / TR4 o contenido de CSV/TXT.
 * Soporta tanto encabezados estándar de TR4 como filas pegadas sin encabezado.
 */
export function parseTr4Text(rawText) {
  const lines = String(rawText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);

  if (lines.length === 0) {
    return { rows: [], fixedCount: 0, verifiedCount: 0, errors: ['No se detectaron filas de datos.'] };
  }

  const delimiter = detectDelimiter(lines);
  const matrix = lines.map((l) => splitLine(l, delimiter));

  // Buscar si existe fila de encabezados
  let headerIdx = -1;
  let colMap = {
    codigo: 0,
    nombre: 1,
    unidad: 2,
    cantidad: 3,
    valor: 4,
    costoUnitario: 5,
  };

  for (let r = 0; r < Math.min(matrix.length, 5); r++) {
    const upper = matrix[r].map((c) => c.toUpperCase());
    const idxNombre = upper.findIndex((c) => c.includes('NOMBRE') || c.includes('DESCRIP'));
    const idxCant = upper.findIndex((c) => c.includes('CANTIDAD') || c.includes('SISTEMA') || c.includes('SALDO'));
    if (idxNombre !== -1 && idxCant !== -1) {
      headerIdx = r;
      const idxCod = upper.findIndex((c) => c.includes('COD') || c.includes('PROD') && !c.includes('NOMBRE'));
      const idxUni = upper.findIndex((c) => c.includes('UNID') || c === 'UM');
      const idxVal = upper.findIndex((c) => c === 'VALOR' || c.includes('COSTO_TOTAL') || c.includes('TOTAL'));
      const idxCost = upper.findIndex((c) => c.includes('COSTO_UNIT') || c.includes('PRECIO'));

      colMap = {
        codigo: idxCod !== -1 ? idxCod : Math.max(0, idxNombre - 1),
        nombre: idxNombre,
        unidad: idxUni !== -1 ? idxUni : idxNombre + 1,
        cantidad: idxCant,
        valor: idxVal !== -1 ? idxVal : idxCant + 1,
        costoUnitario: idxCost !== -1 ? idxCost : idxCant + 2,
      };
      break;
    }
  }

  const startRow = headerIdx !== -1 ? headerIdx + 1 : 0;
  const rows = [];
  let fixedCount = 0;
  let verifiedCount = 0;

  for (let i = startRow; i < matrix.length; i++) {
    const cols = matrix[i];
    if (cols.length < 4) continue;

    const codigo = normalizeTr4Code(cols[colMap.codigo] || '');
    const nombre = (cols[colMap.nombre] || '').trim();
    if (!codigo && !nombre) continue;

    // Ignorar posibles líneas de totales
    if (nombre.toUpperCase().startsWith('TOTAL') || codigo.toUpperCase().startsWith('TOTAL')) continue;

    const unidad = normalizeUnit(cols[colMap.unidad] || 'KGS');
    const rawQty = cols[colMap.cantidad] || '0';
    const rawVal = cols[colMap.valor] || '0';
    const rawCost = cols[colMap.costoUnitario] || '0';

    const cleaned = cleanTr4Numbers(rawQty, rawVal, rawCost, unidad);
    if (cleaned.wasFixed) fixedCount++;
    if (cleaned.verified) verifiedCount++;

    rows.push({
      codigo: codigo || `SKU-${i + 1}`,
      nombre: nombre || 'Sin descripción',
      unidad,
      categoria: detectCategory(nombre, unidad),
      rawCantidad: rawQty,
      rawCostoUnit: rawCost,
      sistema: cleaned.cantidad,
      valor: cleaned.valor,
      costoUnitario: cleaned.costoUnitario,
      verified: cleaned.verified,
      wasFixed: cleaned.wasFixed,
    });
  }

  return { rows, fixedCount, verifiedCount, errors: [] };
}
