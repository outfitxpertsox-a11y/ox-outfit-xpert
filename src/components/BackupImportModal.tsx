import React, { useState, useRef } from 'react';
import {
  X,
  Download,
  Upload,
  Database,
  CheckCircle2,
  AlertCircle,
  Loader2,
  FileJson,
  ShieldCheck,
  ImageOff,
  Check,
  RefreshCw,
} from 'lucide-react';
import {
  WebsiteBackupPayload,
  BackupSelection,
  BackupProgress,
  ImportReport,
  DEFAULT_IMPORT_SELECTION,
  exportWebsiteBackup,
  downloadBackupJsonFile,
  parseBackupFileText,
  importWebsiteBackup,
} from '../services/backupImportService';

interface BackupImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onShowNotification: (msg: string, isError?: boolean) => void;
}

const IMPORT_SECTION_META: {
  key: keyof BackupSelection;
  label: string;
  description: string;
  countGetter: (b: WebsiteBackupPayload) => string;
  caution?: boolean;
}[] = [
  {
    key: 'products',
    label: 'Products, Prices & Stocks',
    description: 'Names, prices, cost prices, SKU/barcodes, sizes, size stock, descriptions (existing images kept)',
    countGetter: (b) => `${b.counts.products} products`,
  },
  {
    key: 'orders',
    label: 'Customers & Online Orders',
    description: 'All customer names, phones, addresses, orders, statuses & tracking summaries',
    countGetter: (b) => `${b.counts.orders} orders · ${b.counts.customers} customers`,
  },
  {
    key: 'posBillsAndExchanges',
    label: 'POS Billing Bills, Exchanges & Closures',
    description: 'In-store customer bills, size/product exchanges, exchange ledgers & Z-reports',
    countGetter: (b) =>
      `${b.counts.posTransactions} bills · ${b.counts.sizeExchanges} exchanges · ${b.counts.registerClosures} closures`,
  },
  {
    key: 'stockAndPurchases',
    label: 'Stock Logs & Wholesaler Purchases',
    description: 'Stock movement history and inward supplier purchase records',
    countGetter: (b) =>
      `${b.counts.stockMovements} stock logs · ${b.counts.wholesalerPurchases} purchases`,
  },
  {
    key: 'websiteContentAndVisibility',
    label: 'Website Content, Visibility & Sorting',
    description: 'Homepage section toggles, storefront text labels, customer/OX pages & default product sort',
    countGetter: (b) => {
      const n = [
        b.data.settings?.website_customization,
        b.data.settings?.page_contents,
        b.data.settings?.storefront_sort,
      ].filter(Boolean).length;
      return `${n} content configs`;
    },
  },
  {
    key: 'storeSettingsAndDelivery',
    label: 'Store Profile, Contact, Delivery Fees & Packaging',
    description: 'Store name, GSTIN, receipt texts, WhatsApp/email contact, delivery fees & packaging costs',
    countGetter: (b) => {
      const n = [
        b.data.settings?.store_profile,
        b.data.settings?.contact,
        b.data.settings?.delivery,
        b.data.settings?.packaging_consumables,
      ].filter(Boolean).length;
      return `${n} settings configs`;
    },
  },
  {
    key: 'categoriesAndStorefront',
    label: 'Categories, Hero Text & Shop The Look',
    description: 'Category names, descriptions, subtitles, hero headlines & look pairings (no images)',
    countGetter: (b) => `${b.counts.categories} categories · ${b.counts.looks} looks`,
  },
  {
    key: 'reviews',
    label: 'Customer Reviews',
    description: 'Product ratings, review headlines and comments (without images)',
    countGetter: (b) => `${b.counts.reviews} reviews`,
  },
  {
    key: 'admins',
    label: 'Admin Staff Directory (Optional)',
    description: 'Admin & billing staff emails/roles — leave unchecked to keep this website’s current admin accounts',
    countGetter: (b) => `${b.counts.admins} staff records`,
    caution: true,
  },
];

export const BackupImportModal: React.FC<BackupImportModalProps> = ({
  isOpen,
  onClose,
  onShowNotification,
}) => {
  const [activeMode, setActiveMode] = useState<'backup' | 'import'>('backup');

  // Backup state
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<BackupProgress | null>(null);
  const [lastExportResult, setLastExportResult] = useState<{
    fileName: string;
    payload: WebsiteBackupPayload;
    sizeKB: number;
  } | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  // Import state
  const [parsedBackup, setParsedBackup] = useState<WebsiteBackupPayload | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string>('');
  const [parseError, setParseError] = useState<string | null>(null);
  const [selection, setSelection] = useState<BackupSelection>({ ...DEFAULT_IMPORT_SELECTION });
  const [isImporting, setIsImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<BackupProgress | null>(null);
  const [importReport, setImportReport] = useState<ImportReport | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!isOpen) return null;

  const isBusy = isExporting || isImporting;

  const handleStartBackup = async () => {
    setIsExporting(true);
    setExportError(null);
    setLastExportResult(null);
    setExportProgress({ step: 'Connecting to database...', percent: 4 });

    try {
      const payload = await exportWebsiteBackup((prog) => setExportProgress(prog));
      const jsonSizeBytes = new Blob([JSON.stringify(payload)]).size;
      const fileName = downloadBackupJsonFile(payload);
      setLastExportResult({
        fileName,
        payload,
        sizeKB: Math.max(1, Math.round(jsonSizeBytes / 1024)),
      });
      onShowNotification(`Full backup downloaded (${fileName}) without images!`);
    } catch (err: any) {
      const msg = err?.message || 'Failed to export backup. Please make sure you are signed in as an Admin.';
      setExportError(msg);
      onShowNotification(`Backup failed: ${msg}`, true);
    } finally {
      setIsExporting(false);
    }
  };

  const handleFileChosen = async (file: File | undefined | null) => {
    if (!file) return;
    setParseError(null);
    setImportReport(null);
    setImportError(null);
    try {
      const text = await file.text();
      const parsed = parseBackupFileText(text);
      setParsedBackup(parsed);
      setUploadedFileName(file.name);
      setSelection({ ...DEFAULT_IMPORT_SELECTION });
    } catch (err: any) {
      setParsedBackup(null);
      setUploadedFileName('');
      setParseError(err?.message || 'Could not read backup file.');
    }
  };

  const handleToggleSection = (key: keyof BackupSelection) => {
    setSelection((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const selectedCount = Object.values(selection).filter(Boolean).length;

  const handleStartImport = async () => {
    if (!parsedBackup || selectedCount === 0) return;
    setIsImporting(true);
    setImportError(null);
    setImportReport(null);
    setImportProgress({ step: 'Preparing import...', percent: 2 });

    try {
      const report = await importWebsiteBackup(parsedBackup, selection, (prog) =>
        setImportProgress(prog)
      );
      setImportReport(report);
      if (report.totalFailed === 0) {
        onShowNotification(
          `Import complete! ${report.totalCreated} created, ${report.totalUpdated} updated.`
        );
      } else {
        onShowNotification(
          `Import finished with ${report.totalFailed} error(s). ${report.totalCreated + report.totalUpdated} records synced.`,
          true
        );
      }
    } catch (err: any) {
      const msg = err?.message || 'Import failed due to a permissions or connection error.';
      setImportError(msg);
      onShowNotification(`Import failed: ${msg}`, true);
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="bg-neutral-950 border border-neutral-800 rounded-2xl w-full max-w-3xl shadow-2xl overflow-hidden my-auto flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-neutral-800 bg-black/70 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <Database className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-serif font-semibold text-white tracking-wider uppercase">
                Website Backup &amp; Import
              </h2>
              <p className="text-[11px] font-mono text-neutral-400">
                Transfer all store data (without images) to another identical website
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            className="p-2 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800 disabled:opacity-40 transition-colors cursor-pointer"
            aria-label="Close Backup & Import modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher Tabs */}
        <div className="px-6 pt-4 pb-3 border-b border-neutral-800/80 bg-neutral-950 flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => setActiveMode('backup')}
            className={`flex-1 flex items-center justify-center space-x-2 py-2.5 px-4 rounded-xl font-mono text-xs font-semibold uppercase tracking-wider transition-all cursor-pointer ${
              activeMode === 'backup'
                ? 'bg-amber-400 text-black shadow-md'
                : 'bg-neutral-900 text-neutral-400 hover:text-white border border-neutral-800'
            }`}
          >
            <Download className="w-4 h-4" />
            <span>1. Backup Data (Export)</span>
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => setActiveMode('import')}
            className={`flex-1 flex items-center justify-center space-x-2 py-2.5 px-4 rounded-xl font-mono text-xs font-semibold uppercase tracking-wider transition-all cursor-pointer ${
              activeMode === 'import'
                ? 'bg-emerald-400 text-black shadow-md'
                : 'bg-neutral-900 text-neutral-400 hover:text-white border border-neutral-800'
            }`}
          >
            <Upload className="w-4 h-4" />
            <span>2. Import Data (Restore)</span>
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {activeMode === 'backup' ? (
            <>
              {/* Image-Free & Security Info Banner */}
              <div className="p-4 rounded-xl bg-neutral-900/80 border border-neutral-800 flex items-start space-x-3">
                <ImageOff className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs font-mono">
                  <p className="text-white font-semibold uppercase tracking-wide">
                    Complete Data Backup — No Images Included
                  </p>
                  <p className="text-neutral-400 leading-relaxed">
                    Exports a lightweight <span className="text-neutral-200">.json</span> file containing every customer,
                    online order, POS bill, product name/price/details, stocks, stock logs, wholesaler purchases,
                    website content &amp; visibility settings, store profile, contact, delivery fees, categories, looks,
                    and reviews—with all images stripped and Razorpay secret keys safely excluded.
                  </p>
                </div>
              </div>

              {/* Included Data Checklist */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs font-mono">
                {[
                  'All Products (Name, Price, Cost, SKU, Details)',
                  'All Stocks, Size Stock & Stock History',
                  'All Customers (Names, Phones, Addresses)',
                  'All Online Orders & Order Statuses',
                  'All POS Billing Bills, Exchanges & Closures',
                  'Wholesaler Purchases & Packaging Costs',
                  'Website Content, Pages & Section Visibility',
                  'Store Contact, Profile, GSTIN & Delivery Fees',
                  'Categories, Hero Text & Shop The Look',
                  'Customer Reviews & Staff Directory',
                ].map((item) => (
                  <div
                    key={item}
                    className="flex items-center space-x-2 px-3 py-2 rounded-lg bg-neutral-900/60 border border-neutral-800/80 text-neutral-300"
                  >
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span>{item}</span>
                  </div>
                ))}
              </div>

              {/* Export Progress */}
              {isExporting && exportProgress && (
                <div className="p-4 rounded-xl bg-neutral-900 border border-amber-500/30 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="text-amber-300 flex items-center space-x-2">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{exportProgress.step}</span>
                    </span>
                    <span className="text-white font-bold">{exportProgress.percent}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-neutral-800 overflow-hidden">
                    <div
                      className="h-full bg-amber-400 transition-all duration-300"
                      style={{ width: `${exportProgress.percent}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Export Error */}
              {exportError && (
                <div className="p-4 rounded-xl bg-red-950/50 border border-red-500/40 text-red-200 text-xs font-mono flex items-start space-x-2.5">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{exportError}</span>
                </div>
              )}

              {/* Export Success Summary */}
              {lastExportResult && (
                <div className="p-4 rounded-xl bg-emerald-950/30 border border-emerald-500/40 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center space-x-2 text-emerald-300 font-mono text-xs font-bold">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>BACKUP DOWNLOADED: {lastExportResult.fileName}</span>
                    </div>
                    <span className="text-[11px] font-mono text-neutral-300 bg-neutral-900 px-2.5 py-0.5 rounded border border-neutral-700">
                      {lastExportResult.sizeKB} KB · No Images
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono">
                    <div className="bg-black/40 border border-neutral-800 rounded-lg p-2.5">
                      <div className="text-neutral-400">Products</div>
                      <div className="text-white font-bold text-sm">
                        {lastExportResult.payload.counts.products}
                      </div>
                    </div>
                    <div className="bg-black/40 border border-neutral-800 rounded-lg p-2.5">
                      <div className="text-neutral-400">Customers</div>
                      <div className="text-white font-bold text-sm">
                        {lastExportResult.payload.counts.customers}
                      </div>
                    </div>
                    <div className="bg-black/40 border border-neutral-800 rounded-lg p-2.5">
                      <div className="text-neutral-400">Online Orders</div>
                      <div className="text-white font-bold text-sm">
                        {lastExportResult.payload.counts.orders}
                      </div>
                    </div>
                    <div className="bg-black/40 border border-neutral-800 rounded-lg p-2.5">
                      <div className="text-neutral-400">POS Bills</div>
                      <div className="text-white font-bold text-sm">
                        {lastExportResult.payload.counts.posTransactions}
                      </div>
                    </div>
                    <div className="bg-black/40 border border-neutral-800 rounded-lg p-2.5">
                      <div className="text-neutral-400">Stock Logs</div>
                      <div className="text-white font-bold text-sm">
                        {lastExportResult.payload.counts.stockMovements}
                      </div>
                    </div>
                    <div className="bg-black/40 border border-neutral-800 rounded-lg p-2.5">
                      <div className="text-neutral-400">Categories</div>
                      <div className="text-white font-bold text-sm">
                        {lastExportResult.payload.counts.categories}
                      </div>
                    </div>
                    <div className="bg-black/40 border border-neutral-800 rounded-lg p-2.5">
                      <div className="text-neutral-400">Settings Docs</div>
                      <div className="text-white font-bold text-sm">
                        {lastExportResult.payload.counts.settingsDocs}
                      </div>
                    </div>
                    <div className="bg-black/40 border border-neutral-800 rounded-lg p-2.5">
                      <div className="text-neutral-400">Exchanges</div>
                      <div className="text-white font-bold text-sm">
                        {lastExportResult.payload.counts.sizeExchanges}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Primary Export Action */}
              <button
                type="button"
                disabled={isExporting}
                onClick={handleStartBackup}
                className="w-full py-3.5 px-5 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-black font-mono text-xs font-bold uppercase tracking-widest rounded-xl transition-all shadow-lg flex items-center justify-center space-x-2 cursor-pointer"
              >
                {isExporting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>CREATING BACKUP...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>DOWNLOAD FULL BACKUP (.JSON — NO IMAGES)</span>
                  </>
                )}
              </button>
            </>
          ) : (
            <>
              {/* File Dropzone / Picker */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!isImporting && e.dataTransfer.files?.[0]) {
                    handleFileChosen(e.dataTransfer.files[0]);
                  }
                }}
                className="border-2 border-dashed border-neutral-700 hover:border-emerald-400/70 rounded-2xl p-6 text-center bg-neutral-900/50 transition-colors"
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={(e) => handleFileChosen(e.target.files?.[0])}
                />
                <FileJson className="w-8 h-8 text-emerald-400 mx-auto mb-2" />
                {uploadedFileName && parsedBackup ? (
                  <div className="space-y-1.5">
                    <p className="text-xs font-mono font-bold text-white">{uploadedFileName}</p>
                    <p className="text-[11px] font-mono text-neutral-400">
                      Source: <span className="text-neutral-200">{parsedBackup.sourceStoreName}</span>
                      {parsedBackup.exportedAt
                        ? ` · Exported ${new Date(parsedBackup.exportedAt).toLocaleString()}`
                        : ''}
                    </p>
                    <button
                      type="button"
                      disabled={isImporting}
                      onClick={() => fileInputRef.current?.click()}
                      className="mt-2 inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs font-mono text-neutral-200 border border-neutral-700 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Choose Different Backup File</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <p className="text-xs font-mono text-neutral-200">
                      Drag &amp; drop your <span className="text-emerald-400 font-bold">.json</span> backup file here, or
                    </p>
                    <button
                      type="button"
                      disabled={isImporting}
                      onClick={() => fileInputRef.current?.click()}
                      className="px-4 py-2 bg-neutral-800 hover:bg-neutral-700 text-white font-mono text-xs font-semibold rounded-xl border border-neutral-700 transition-colors cursor-pointer"
                    >
                      SELECT BACKUP FILE
                    </button>
                  </div>
                )}
              </div>

              {parseError && (
                <div className="p-4 rounded-xl bg-red-950/50 border border-red-500/40 text-red-200 text-xs font-mono flex items-start space-x-2.5">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{parseError}</span>
                </div>
              )}

              {/* Parsed Backup Preview & Section Selector */}
              {parsedBackup && (
                <>
                  <div className="p-3.5 rounded-xl bg-emerald-950/20 border border-emerald-500/30 flex items-start space-x-2.5 text-[11px] font-mono text-emerald-200">
                    <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>
                      Existing product, category &amp; hero images already on this website will be{' '}
                      <strong className="text-white">preserved automatically</strong>. New items without images get a clean placeholder that you can update anytime.
                    </span>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[11px] font-mono text-neutral-400">
                      <span className="uppercase tracking-wider font-semibold text-neutral-300">
                        Select Data Sections To Import ({selectedCount} selected)
                      </span>
                      <div className="flex items-center space-x-3">
                        <button
                          type="button"
                          disabled={isImporting}
                          onClick={() =>
                            setSelection({
                              products: true,
                              categoriesAndStorefront: true,
                              orders: true,
                              posBillsAndExchanges: true,
                              stockAndPurchases: true,
                              websiteContentAndVisibility: true,
                              storeSettingsAndDelivery: true,
                              reviews: true,
                              admins: false,
                            })
                          }
                          className="text-amber-400 hover:text-amber-300 cursor-pointer"
                        >
                          Select Recommended
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {IMPORT_SECTION_META.map((sec) => {
                        const checked = selection[sec.key];
                        return (
                          <label
                            key={sec.key}
                            className={`flex items-start space-x-3 p-3 rounded-xl border transition-colors cursor-pointer ${
                              checked
                                ? sec.caution
                                  ? 'bg-amber-950/25 border-amber-500/40'
                                  : 'bg-neutral-900 border-emerald-500/40'
                                : 'bg-neutral-900/40 border-neutral-800/80 opacity-75 hover:opacity-100'
                            }`}
                          >
                            <input
                              type="checkbox"
                              disabled={isImporting}
                              checked={checked}
                              onChange={() => handleToggleSection(sec.key)}
                              className="mt-0.5 accent-emerald-400 w-4 h-4 cursor-pointer"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span className="text-xs font-mono font-semibold text-white">
                                  {sec.label}
                                </span>
                                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-black/60 border border-neutral-800 text-neutral-300">
                                  {sec.countGetter(parsedBackup)}
                                </span>
                              </div>
                              <p className="text-[11px] font-mono text-neutral-400 mt-0.5">
                                {sec.description}
                              </p>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {/* Import Progress */}
                  {isImporting && importProgress && (
                    <div className="p-4 rounded-xl bg-neutral-900 border border-emerald-500/30 space-y-2.5">
                      <div className="flex items-center justify-between text-xs font-mono">
                        <span className="text-emerald-300 flex items-center space-x-2">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>{importProgress.step}</span>
                        </span>
                        <span className="text-white font-bold">{importProgress.percent}%</span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-neutral-800 overflow-hidden">
                        <div
                          className="h-full bg-emerald-400 transition-all duration-300"
                          style={{ width: `${importProgress.percent}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {importError && (
                    <div className="p-4 rounded-xl bg-red-950/50 border border-red-500/40 text-red-200 text-xs font-mono flex items-start space-x-2.5">
                      <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                      <span>{importError}</span>
                    </div>
                  )}

                  {/* Import Results Summary */}
                  {importReport && (
                    <div className="p-4 rounded-xl bg-neutral-900 border border-emerald-500/40 space-y-3">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <span className="text-xs font-mono font-bold text-emerald-300 flex items-center space-x-1.5">
                          <CheckCircle2 className="w-4 h-4" />
                          <span>IMPORT SUMMARY</span>
                        </span>
                        <div className="flex items-center space-x-2 text-[11px] font-mono">
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                            {importReport.totalCreated} Created
                          </span>
                          <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300">
                            {importReport.totalUpdated} Updated
                          </span>
                          <span className="px-2 py-0.5 rounded bg-neutral-800 text-neutral-300">
                            {importReport.totalSkipped} Skipped
                          </span>
                          {importReport.totalFailed > 0 && (
                            <span className="px-2 py-0.5 rounded bg-red-500/20 text-red-300">
                              {importReport.totalFailed} Failed
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="divide-y divide-neutral-800 text-[11px] font-mono">
                        {importReport.sections.map((s) => (
                          <div key={s.section} className="py-2 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-neutral-200 font-semibold">{s.section}</span>
                              <span className="text-neutral-400">
                                +{s.created} new · {s.updated} upd · {s.skipped} skip
                                {s.failed > 0 ? ` · ${s.failed} err` : ''}
                              </span>
                            </div>
                            {s.errors.length > 0 && (
                              <div className="text-red-300 text-[10px] pl-2 border-l-2 border-red-500/50 space-y-0.5">
                                {s.errors.map((e, idx) => (
                                  <div key={idx}>{e}</div>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Primary Import Action */}
                  <button
                    type="button"
                    disabled={isImporting || selectedCount === 0}
                    onClick={handleStartImport}
                    className="w-full py-3.5 px-5 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 text-black font-mono text-xs font-bold uppercase tracking-widest rounded-xl transition-all shadow-lg flex items-center justify-center space-x-2 cursor-pointer"
                  >
                    {isImporting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        <span>IMPORTING DATA TO WEBSITE...</span>
                      </>
                    ) : (
                      <>
                        <Upload className="w-4 h-4" />
                        <span>IMPORT SELECTED DATA TO THIS WEBSITE</span>
                      </>
                    )}
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
