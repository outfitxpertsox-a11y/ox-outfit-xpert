import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Ruler, Info } from 'lucide-react';
import { Product } from '../types';
import { GlobalBackButton } from './GlobalBackButton';

interface SizeGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  product?: Product | null;
}

type SizeUnit = 'in' | 'cm';
type GarmentType = 'tops' | 'bottoms' | 'outerwear' | 'oversized';

interface SizeRow {
  size: string;
  usEu: string;
  measurements: Record<string, { in: string; cm: string }>;
}

const TOPS_DATA: SizeRow[] = [
  {
    size: 'XS',
    usEu: '34 / 44',
    measurements: {
      chest: { in: '36.0', cm: '91.4' },
      shoulder: { in: '17.0', cm: '43.2' },
      length: { in: '27.5', cm: '69.8' },
      sleeve: { in: '32.5', cm: '82.5' },
      collar: { in: '14.5', cm: '36.8' },
    },
  },
  {
    size: 'S',
    usEu: '36 / 46',
    measurements: {
      chest: { in: '38.0', cm: '96.5' },
      shoulder: { in: '17.5', cm: '44.5' },
      length: { in: '28.5', cm: '72.4' },
      sleeve: { in: '33.5', cm: '85.1' },
      collar: { in: '15.0', cm: '38.1' },
    },
  },
  {
    size: 'M',
    usEu: '38-40 / 48-50',
    measurements: {
      chest: { in: '40.5', cm: '102.8' },
      shoulder: { in: '18.2', cm: '46.2' },
      length: { in: '29.5', cm: '74.9' },
      sleeve: { in: '34.5', cm: '87.6' },
      collar: { in: '15.7', cm: '39.9' },
    },
  },
  {
    size: 'L',
    usEu: '42 / 52',
    measurements: {
      chest: { in: '43.0', cm: '109.2' },
      shoulder: { in: '19.0', cm: '48.3' },
      length: { in: '30.5', cm: '77.5' },
      sleeve: { in: '35.5', cm: '90.2' },
      collar: { in: '16.5', cm: '41.9' },
    },
  },
  {
    size: 'XL',
    usEu: '44 / 54',
    measurements: {
      chest: { in: '46.0', cm: '116.8' },
      shoulder: { in: '19.8', cm: '50.3' },
      length: { in: '31.5', cm: '80.0' },
      sleeve: { in: '36.5', cm: '92.7' },
      collar: { in: '17.2', cm: '43.7' },
    },
  },
  {
    size: 'XXL',
    usEu: '46 / 56',
    measurements: {
      chest: { in: '49.0', cm: '124.5' },
      shoulder: { in: '20.5', cm: '52.1' },
      length: { in: '32.0', cm: '81.3' },
      sleeve: { in: '37.0', cm: '94.0' },
      collar: { in: '18.0', cm: '45.7' },
    },
  },
];

const BOTTOMS_DATA: SizeRow[] = [
  {
    size: '28 / XS',
    usEu: '28 / 44',
    measurements: {
      waist: { in: '29.0', cm: '73.7' },
      hip: { in: '36.5', cm: '92.7' },
      inseam: { in: '31.0', cm: '78.7' },
      thigh: { in: '22.0', cm: '55.9' },
      legOpening: { in: '14.0', cm: '35.6' },
    },
  },
  {
    size: '30 / S',
    usEu: '30 / 46',
    measurements: {
      waist: { in: '31.0', cm: '78.7' },
      hip: { in: '38.5', cm: '97.8' },
      inseam: { in: '31.5', cm: '80.0' },
      thigh: { in: '23.0', cm: '58.4' },
      legOpening: { in: '14.5', cm: '36.8' },
    },
  },
  {
    size: '32 / M',
    usEu: '32 / 48',
    measurements: {
      waist: { in: '33.0', cm: '83.8' },
      hip: { in: '40.5', cm: '102.9' },
      inseam: { in: '32.0', cm: '81.3' },
      thigh: { in: '24.0', cm: '61.0' },
      legOpening: { in: '15.0', cm: '38.1' },
    },
  },
  {
    size: '34 / L',
    usEu: '34 / 50',
    measurements: {
      waist: { in: '35.0', cm: '88.9' },
      hip: { in: '42.5', cm: '108.0' },
      inseam: { in: '32.5', cm: '82.5' },
      thigh: { in: '25.0', cm: '63.5' },
      legOpening: { in: '15.5', cm: '39.4' },
    },
  },
  {
    size: '36 / XL',
    usEu: '36 / 52',
    measurements: {
      waist: { in: '37.0', cm: '94.0' },
      hip: { in: '44.5', cm: '113.0' },
      inseam: { in: '33.0', cm: '83.8' },
      thigh: { in: '26.0', cm: '66.0' },
      legOpening: { in: '16.0', cm: '40.6' },
    },
  },
];

const OUTERWEAR_DATA: SizeRow[] = [
  {
    size: 'S / 36',
    usEu: '36 / 46',
    measurements: {
      chest: { in: '41.0', cm: '104.1' },
      shoulder: { in: '18.0', cm: '45.7' },
      length: { in: '29.0', cm: '73.7' },
      sleeve: { in: '34.0', cm: '86.4' },
    },
  },
  {
    size: 'M / 38-40',
    usEu: '38-40 / 48-50',
    measurements: {
      chest: { in: '43.5', cm: '110.5' },
      shoulder: { in: '18.8', cm: '47.8' },
      length: { in: '30.0', cm: '76.2' },
      sleeve: { in: '35.0', cm: '88.9' },
    },
  },
  {
    size: 'L / 42',
    usEu: '42 / 52',
    measurements: {
      chest: { in: '46.0', cm: '116.8' },
      shoulder: { in: '19.5', cm: '49.5' },
      length: { in: '31.0', cm: '78.7' },
      sleeve: { in: '36.0', cm: '91.4' },
    },
  },
  {
    size: 'XL / 44',
    usEu: '44 / 54',
    measurements: {
      chest: { in: '49.0', cm: '124.5' },
      shoulder: { in: '20.2', cm: '51.3' },
      length: { in: '32.0', cm: '81.3' },
      sleeve: { in: '37.0', cm: '94.0' },
    },
  },
];

const OVERSIZED_DATA: SizeRow[] = [
  {
    size: 'S (Relaxed)',
    usEu: '38 / 48 Fit',
    measurements: {
      chest: { in: '43.0', cm: '109.2' },
      shoulder: { in: '20.5', cm: '52.1' },
      length: { in: '29.0', cm: '73.7' },
      sleeve: { in: '9.5', cm: '24.1' },
    },
  },
  {
    size: 'M (Relaxed)',
    usEu: '40 / 50 Fit',
    measurements: {
      chest: { in: '45.5', cm: '115.6' },
      shoulder: { in: '21.5', cm: '54.6' },
      length: { in: '30.0', cm: '76.2' },
      sleeve: { in: '10.0', cm: '25.4' },
    },
  },
  {
    size: 'L (Relaxed)',
    usEu: '42-44 / 52 Fit',
    measurements: {
      chest: { in: '48.0', cm: '121.9' },
      shoulder: { in: '22.5', cm: '57.2' },
      length: { in: '31.0', cm: '78.7' },
      sleeve: { in: '10.5', cm: '26.7' },
    },
  },
  {
    size: 'XL (Relaxed)',
    usEu: '46 / 56 Fit',
    measurements: {
      chest: { in: '51.0', cm: '129.5' },
      shoulder: { in: '23.5', cm: '59.7' },
      length: { in: '32.0', cm: '81.3' },
      sleeve: { in: '11.0', cm: '27.9' },
    },
  },
];

export const SizeGuideModal: React.FC<SizeGuideModalProps> = ({
  isOpen,
  onClose,
  product,
}) => {
  const [unit, setUnit] = useState<SizeUnit>('in');
  const [selectedGarment, setSelectedGarment] = useState<GarmentType>('tops');

  // Auto-detect garment type from product when opened
  useEffect(() => {
    if (!product) return;
    const cat = (product.category || '').toUpperCase();
    const name = (product.name || '').toUpperCase();

    if (
      cat === 'TROUSERS' ||
      name.includes('TROUSER') ||
      name.includes('PANT') ||
      name.includes('JEAN') ||
      name.includes('CHINO') ||
      name.includes('SHORT')
    ) {
      setSelectedGarment('bottoms');
    } else if (
      cat === 'OUTERWEAR' ||
      name.includes('JACKET') ||
      name.includes('COAT') ||
      name.includes('BLAZER') ||
      name.includes('OVERSHIRT')
    ) {
      setSelectedGarment('outerwear');
    } else if (
      name.includes('OVERSIZED') ||
      name.includes('TEE') ||
      name.includes('HOODIE') ||
      name.includes('SWEAT')
    ) {
      setSelectedGarment('oversized');
    } else {
      setSelectedGarment('tops');
    }
  }, [product, isOpen]);

  if (!isOpen) return null;

  const getActiveData = () => {
    switch (selectedGarment) {
      case 'bottoms':
        return {
          title: 'TROUSERS & BOTTOMS',
          columns: ['SIZE', 'US / EU', 'WAIST', 'HIP', 'INSEAM', 'THIGH', 'LEG OPENING'],
          keys: ['waist', 'hip', 'inseam', 'thigh', 'legOpening'],
          rows: BOTTOMS_DATA,
        };
      case 'outerwear':
        return {
          title: 'JACKETS & OUTERWEAR',
          columns: ['SIZE', 'US / EU', 'CHEST', 'SHOULDER', 'LENGTH', 'SLEEVE'],
          keys: ['chest', 'shoulder', 'length', 'sleeve'],
          rows: OUTERWEAR_DATA,
        };
      case 'oversized':
        return {
          title: 'OVERSIZED & RELAXED SILHOUETTES',
          columns: ['SIZE', 'FIT PROFILE', 'CHEST', 'SHOULDER', 'LENGTH', 'SLEEVE'],
          keys: ['chest', 'shoulder', 'length', 'sleeve'],
          rows: OVERSIZED_DATA,
        };
      case 'tops':
      default:
        return {
          title: 'SHIRTS & LUXURY TOPS',
          columns: ['SIZE', 'US / EU', 'CHEST', 'SHOULDER', 'LENGTH', 'SLEEVE', 'COLLAR'],
          keys: ['chest', 'shoulder', 'length', 'sleeve', 'collar'],
          rows: TOPS_DATA,
        };
    }
  };

  const currentChart = getActiveData();

  return (
    <AnimatePresence>
      <div
        id="size-guide-modal-backdrop"
        className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/75 backdrop-blur-sm overflow-y-auto"
        onClick={onClose}
      >
        <motion.div
          id="size-guide-modal"
          initial={{ opacity: 0, scale: 0.96, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 15 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="relative w-full max-w-3xl bg-[#FAF8F5] text-neutral-900 rounded-xl shadow-2xl overflow-hidden border border-neutral-200/80 my-auto"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="px-5 sm:px-6 py-4 sm:py-5 border-b border-neutral-200 flex items-center justify-between bg-white">
            <div className="flex items-center space-x-3 sm:space-x-4">
              <GlobalBackButton
                id="btn-close-size-guide"
                onClick={onClose}
                ariaLabel="Back from size guide"
              />
              <div className="flex items-center space-x-2.5">
                <div className="p-2 bg-neutral-100 rounded-lg text-neutral-900 hidden sm:block">
                  <Ruler className="w-4 h-4 stroke-[2]" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-base font-serif font-bold tracking-wider uppercase text-neutral-900">
                    SIZE & MEASUREMENT GUIDE
                  </h2>
                  {product && (
                    <p className="text-[11px] font-mono text-neutral-500 truncate max-w-xs sm:max-w-md">
                      Target: {product.name} ({product.category})
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Sub Navigation & Unit Selector */}
          <div className="px-6 py-3.5 bg-neutral-50/80 border-b border-neutral-200 flex flex-wrap items-center justify-between gap-3">
            {/* Garment Selector Pills */}
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
              <button
                onClick={() => setSelectedGarment('tops')}
                className={`px-3 py-1 sm:px-3.5 sm:py-1.5 rounded-full text-xs font-mono font-bold uppercase transition-all border ${
                  selectedGarment === 'tops'
                    ? 'bg-neutral-900 text-white border-neutral-900 shadow-xs'
                    : 'bg-white text-neutral-700 border-neutral-300 hover:border-neutral-700'
                }`}
              >
                Shirts & Tops
              </button>
              <button
                onClick={() => setSelectedGarment('bottoms')}
                className={`px-3 py-1 sm:px-3.5 sm:py-1.5 rounded-full text-xs font-mono font-bold uppercase transition-all border ${
                  selectedGarment === 'bottoms'
                    ? 'bg-neutral-900 text-white border-neutral-900 shadow-xs'
                    : 'bg-white text-neutral-700 border-neutral-300 hover:border-neutral-700'
                }`}
              >
                Trousers & Pants
              </button>
              <button
                onClick={() => setSelectedGarment('outerwear')}
                className={`px-3 py-1 sm:px-3.5 sm:py-1.5 rounded-full text-xs font-mono font-bold uppercase transition-all border ${
                  selectedGarment === 'outerwear'
                    ? 'bg-neutral-900 text-white border-neutral-900 shadow-xs'
                    : 'bg-white text-neutral-700 border-neutral-300 hover:border-neutral-700'
                }`}
              >
                Jackets & Coats
              </button>
              <button
                onClick={() => setSelectedGarment('oversized')}
                className={`px-3 py-1 sm:px-3.5 sm:py-1.5 rounded-full text-xs font-mono font-bold uppercase transition-all border ${
                  selectedGarment === 'oversized'
                    ? 'bg-neutral-900 text-white border-neutral-900 shadow-xs'
                    : 'bg-white text-neutral-700 border-neutral-300 hover:border-neutral-700'
                }`}
              >
                Oversized Fits
              </button>
            </div>

            {/* Units Toggle */}
            <div className="flex items-center space-x-2">
              <span className="text-[11px] font-mono font-bold text-neutral-500 uppercase">Unit:</span>
              <div className="flex items-center bg-white border border-neutral-300 rounded-lg p-0.5 shadow-xs">
                <button
                  onClick={() => setUnit('in')}
                  className={`px-2.5 py-1 text-[11px] font-mono font-bold uppercase rounded-md transition-all ${
                    unit === 'in'
                      ? 'bg-neutral-900 text-white shadow-xs'
                      : 'text-neutral-600 hover:text-neutral-900'
                  }`}
                >
                  IN
                </button>
                <button
                  onClick={() => setUnit('cm')}
                  className={`px-2.5 py-1 text-[11px] font-mono font-bold uppercase rounded-md transition-all ${
                    unit === 'cm'
                      ? 'bg-neutral-900 text-white shadow-xs'
                      : 'text-neutral-600 hover:text-neutral-900'
                  }`}
                >
                  CM
                </button>
              </div>
            </div>
          </div>

          {/* Modal Body */}
          <div className="p-6 max-h-[70vh] overflow-y-auto space-y-6 font-sans">
            <div className="space-y-5">
              {/* Table Container */}
              <div className="bg-white rounded-xl border border-neutral-200 shadow-xs overflow-x-auto">
                <div className="px-5 py-3 border-b border-neutral-100 bg-neutral-50/50 flex items-center justify-between">
                  <span className="text-xs font-mono font-bold tracking-wider uppercase text-neutral-800">
                    {currentChart.title} ({unit.toUpperCase()})
                  </span>
                  <span className="text-[11px] font-mono text-neutral-400">
                    Standard Atelier Sizing
                  </span>
                </div>

                <table className="w-full text-left border-collapse text-xs font-mono">
                  <thead>
                    <tr className="border-b border-neutral-200 bg-neutral-50/90 text-neutral-700">
                      {currentChart.columns.map((col, idx) => (
                        <th
                          key={col}
                          className={`py-3 px-4 text-[11px] font-bold tracking-wider uppercase whitespace-nowrap ${
                            idx === 0 ? 'text-neutral-900' : 'text-neutral-600'
                          }`}
                        >
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {currentChart.rows.map((row) => (
                      <tr
                        key={row.size}
                        className="hover:bg-neutral-50/80 transition-colors"
                      >
                        <td className="py-3 px-4 font-bold text-neutral-900 whitespace-nowrap bg-neutral-50/30">
                          {row.size}
                        </td>
                        <td className="py-3 px-4 text-neutral-500 whitespace-nowrap">
                          {row.usEu}
                        </td>
                        {currentChart.keys.map((key) => {
                          const valObj = row.measurements[key];
                          const val = valObj ? valObj[unit] : '-';
                          return (
                            <td
                              key={key}
                              className="py-3 px-4 text-neutral-800 whitespace-nowrap"
                            >
                              {val}
                              <span className="text-[10px] text-neutral-400 ml-0.5">
                                {unit}
                              </span>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Helper Note */}
              <div className="flex items-start space-x-2.5 p-3.5 bg-amber-50/60 border border-amber-200/60 rounded-lg text-neutral-800 text-xs">
                <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <p className="leading-relaxed text-[11.5px]">
                  <span className="font-bold font-mono">FIT ADVICE:</span> All OX garments are tailored with generous drape and luxury proportions. If you are between sizes or desire a closer tailored silhouette, we suggest ordering your true size or taking one size down for slim silhouettes.
                </p>
              </div>
            </div>
          </div>

          {/* Footer Action */}
          <div className="px-6 py-4 bg-white border-t border-neutral-200 flex items-center justify-end">
            <button
              onClick={onClose}
              className="px-6 py-2.5 bg-neutral-900 hover:bg-black text-white rounded-lg text-xs font-mono font-bold uppercase tracking-wider transition-all shadow-xs"
            >
              GOT IT • CLOSE GUIDE
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
