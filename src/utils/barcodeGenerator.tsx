import React from 'react';

/**
 * Standard Code-128 Subset B Barcode Patterns (ISO/IEC 15417)
 * Each pattern represents 6 alternating bar and space widths (in modules),
 * summing to 11 modules per character (Stop pattern is 7 digits summing to 13 modules).
 */
const CODE128_PATTERNS: string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213', // 0-9
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132', // 10-19
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211', // 20-29
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313', // 30-39
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331', // 40-49
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111', // 50-59
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214', // 60-69
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111', // 70-79
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141', // 80-89
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141', // 90-99
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112'                                 // 100-106
];

const START_CODE_B = 104; // Subset B start symbol
const STOP_CODE = 106;

/**
 * Encodes an alphanumeric string into Code-128 Subset B module widths (1 for bar, 0 for space)
 */
export function encodeCode128B(text: string): { modules: number[]; totalModules: number } {
  const clean = text.trim();
  if (!clean) {
    return { modules: [], totalModules: 0 };
  }

  const values: number[] = [START_CODE_B];

  // Convert each ASCII character to Code 128 Subset B value (ASCII code - 32)
  for (let i = 0; i < clean.length; i++) {
    const charCode = clean.charCodeAt(i);
    // Subset B covers ASCII 32 (' ') to 127 (DEL)
    const val = charCode >= 32 && charCode <= 126 ? charCode - 32 : 0;
    values.push(val);
  }

  // Calculate Checksum: (START + sum(val * position)) % 103
  let checksum = START_CODE_B;
  for (let i = 1; i < values.length; i++) {
    checksum += values[i] * i;
  }
  values.push(checksum % 103);
  values.push(STOP_CODE);

  // Convert values into module binary array (1 = bar, 0 = space)
  const modules: number[] = [];
  values.forEach((v) => {
    const pattern = CODE128_PATTERNS[v] || CODE128_PATTERNS[0];
    let isBar = true;
    for (let i = 0; i < pattern.length; i++) {
      const width = parseInt(pattern[i], 10);
      for (let w = 0; w < width; w++) {
        modules.push(isBar ? 1 : 0);
      }
      isBar = !isBar;
    }
  });

  return { modules, totalModules: modules.length };
}

interface Code128BarcodeProps {
  value: string;
  width?: number; // Target width in pixels (or scalable via CSS)
  height?: number; // Height of bars in pixels
  showValue?: boolean;
  className?: string;
}

/**
 * High-precision vector SVG component for standard Code-128 barcodes
 * Optimized for sharp thermal printing (Zebra, TSC, TVS, standard 203/300 DPI)
 */
export const Code128Barcode: React.FC<Code128BarcodeProps> = ({
  value,
  height = 44,
  showValue = true,
  className = '',
}) => {
  const { modules, totalModules } = encodeCode128B(value);

  if (totalModules === 0) {
    return (
      <div className="text-[10px] text-neutral-400 font-mono italic">
        Invalid Barcode
      </div>
    );
  }

  // Quiet zones (10 modules on each side for reliable optical scanner reading)
  const quietZone = 10;
  const viewBoxWidth = totalModules + quietZone * 2;

  // Build SVG rect elements for each consecutive bar run
  const rects: { x: number; width: number }[] = [];
  let currentRun = 0;

  for (let i = 0; i < modules.length; i++) {
    if (modules[i] === 1) {
      currentRun++;
    } else {
      if (currentRun > 0) {
        rects.push({
          x: quietZone + (i - currentRun),
          width: currentRun,
        });
        currentRun = 0;
      }
    }
  }
  if (currentRun > 0) {
    rects.push({
      x: quietZone + (modules.length - currentRun),
      width: currentRun,
    });
  }

  return (
    <div className={`flex flex-col items-center select-none ${className}`}>
      <svg
        viewBox={`0 0 ${viewBoxWidth} ${height}`}
        className="w-full max-h-full block"
        style={{ shapeRendering: 'crispEdges' }}
      >
        <rect x="0" y="0" width={viewBoxWidth} height={height} fill="#ffffff" />
        {rects.map((r, idx) => (
          <rect
            key={idx}
            x={r.x}
            y="0"
            width={r.width}
            height={height}
            fill="#000000"
          />
        ))}
      </svg>
      {showValue && (
        <span className="font-mono text-[11px] font-bold tracking-widest text-neutral-900 mt-1 text-center block">
          {value}
        </span>
      )}
    </div>
  );
};
