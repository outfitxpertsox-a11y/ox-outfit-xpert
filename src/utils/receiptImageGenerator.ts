import { POSCartItem, StoreProfileSettings } from '../types';

export interface ReceiptImagePayload {
  billNumber: string;
  totalINR: number;
  subtotalINR: number;
  discountINR: number;
  shippingINR?: number;
  items: POSCartItem[];
  paymentMethod: string;
  changeDueINR?: number;
  customerName?: string;
  customerPhone?: string;
  customerAddress?: string;
  receiptHeaderOverride?: string;
  timestamp: string;
}

const FONT_FAMILY = '"Montserrat", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

function drawTrackedCenteredText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  y: number,
  tracking: number
) {
  if (!tracking || text.length <= 1) {
    ctx.textAlign = 'center';
    ctx.fillText(text, centerX, y);
    return;
  }
  const chars = Array.from(text);
  const widths = chars.map((ch) => ctx.measureText(ch).width);
  const totalWidth = widths.reduce((sum, w) => sum + w, 0) + tracking * (chars.length - 1);
  let x = centerX - totalWidth / 2;
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], x, y);
    x += widths[i] + tracking;
  }
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;

    let current = words[0];
    for (let i = 1; i < words.length; i++) {
      const candidate = `${current} ${words[i]}`;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = words[i];
      }
    }
    if (current) lines.push(current);
  }

  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export async function generateReceiptImageBlob(
  receipt: ReceiptImagePayload,
  storeProfile: StoreProfileSettings
): Promise<{ blob: Blob; file: File; filename: string }> {
  // Ensure Montserrat webfont is ready before measuring/drawing
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Fallback safely to system sans-serif
    }
  }

  const logicalWidth = 448; // Matches max-w-md (28rem) receipt card
  const padX = 24;
  const contentWidth = logicalWidth - padX * 2;
  const centerX = logicalWidth / 2;
  const scale = 2; // Crisp 2x retina PNG (896px wide)

  // Measurement canvas to compute exact dynamic height first
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) {
    throw new Error('Unable to initialize canvas context.');
  }

  const storeName = (storeProfile.storeName || 'OX ATELIER').trim().toUpperCase();
  const tagline = (storeProfile.tagline || '').trim().toUpperCase();
  const address = (storeProfile.address || '').trim();
  const telParts: string[] = [];
  if (storeProfile.phone?.trim()) telParts.push(`Tel: ${storeProfile.phone.trim()}`);
  if (storeProfile.gstin?.trim()) telParts.push(`GSTIN: ${storeProfile.gstin.trim()}`);
  const telGstinLine = telParts.join(' • ');
  const receiptHeader = (
    receipt.receiptHeaderOverride ||
    storeProfile.receiptHeader ||
    'IN-STORE RETAIL RECEIPT'
  ).trim().toUpperCase();
  const receiptFooter = (storeProfile.receiptFooter || '').trim();
  const exchangePolicy = storeProfile.returnExchangePolicy?.trim()
    ? `Policy: ${storeProfile.returnExchangePolicy.trim()}`
    : '';

  mCtx.font = `600 10.5px ${FONT_FAMILY}`;
  const addressLines = address ? wrapTextLines(mCtx, address, 320) : [];

  mCtx.font = `600 10.5px ${FONT_FAMILY}`;
  const telLines = telGstinLine ? wrapTextLines(mCtx, telGstinLine, contentWidth) : [];
  const customerInfoParts: string[] = [];
  if (receipt.customerName?.trim()) customerInfoParts.push(receipt.customerName.trim());
  if (receipt.customerPhone?.trim()) customerInfoParts.push(receipt.customerPhone.trim());
  const customerLine = customerInfoParts.join(' • ');
  const customerAddressLines = receipt.customerAddress?.trim()
    ? wrapTextLines(mCtx, receipt.customerAddress.trim(), contentWidth - 16)
    : [];

  // Measure line items (allow multi-line product names without truncation)
  mCtx.font = `600 12px ${FONT_FAMILY}`;
  const measuredItems = receipt.items.map((item) => {
    const priceText = `₹${item.totalINR.toLocaleString('en-IN')}`;
    const nameLines = wrapTextLines(mCtx, item.product.name || 'Garment', contentWidth - 90);
    const sizeText = `Size: ${item.selectedSize} × ${item.quantity}`;
    return {
      nameLines: nameLines.length > 0 ? nameLines : ['Garment'],
      sizeText,
      priceText,
      blockHeight: nameLines.length * 16 + 15 + 14, // name + size + vertical padding
    };
  });

  mCtx.font = `600 10px ${FONT_FAMILY}`;
  const footerLines = receiptFooter ? wrapTextLines(mCtx, receiptFooter, contentWidth) : [];

  mCtx.font = `700 10px ${FONT_FAMILY}`;
  const policyLines = exchangePolicy ? wrapTextLines(mCtx, exchangePolicy, contentWidth - 8) : [];

  // Calculate total vertical height matching the exact receipt card proportions
  let totalHeight = 26; // Top padding
  totalHeight += 42; // Green checkmark badge
  totalHeight += 14; // Gap below badge
  totalHeight += 24; // Store Name
  if (tagline) totalHeight += 18;
  if (addressLines.length > 0) totalHeight += 6 + addressLines.length * 15;
  if (telLines.length > 0) totalHeight += 4 + telLines.length * 15;
  totalHeight += 10 + 18; // Receipt header
  totalHeight += 19; // Bill number
  totalHeight += 17; // Timestamp
  if (customerLine) totalHeight += 16;
  if (customerAddressLines.length > 0) totalHeight += customerAddressLines.length * 14 + 2;
  totalHeight += 16; // Space before solid divider

  // Items section
  totalHeight += 10;
  for (const item of measuredItems) {
    totalHeight += item.blockHeight;
  }
  totalHeight += 10;

  // Summary box
  let summaryRows = 2; // TOTAL PAID + Payment Mode
  if (receipt.discountINR > 0) summaryRows += 1;
  if (receipt.shippingINR !== undefined) summaryRows += 1;
  if (receipt.changeDueINR !== undefined) summaryRows += 1;
  const summaryBoxHeight = 24 + 22 + (summaryRows - 1) * 19;
  totalHeight += summaryBoxHeight;

  // Dashed divider + footer & policy
  totalHeight += 18; // Gap before dashed divider
  totalHeight += 14; // Gap after dashed divider
  if (footerLines.length > 0) totalHeight += footerLines.length * 15 + 4;
  if (policyLines.length > 0) totalHeight += policyLines.length * 15;
  totalHeight += 24; // Bottom padding

  // Create actual high-DPI canvas
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(logicalWidth * scale);
  canvas.height = Math.round(totalHeight * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Unable to initialize receipt canvas.');
  }

  ctx.scale(scale, scale);
  ctx.textBaseline = 'top';

  // Crisp white card background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, logicalWidth, totalHeight);

  let y = 26;

  // 1. Emerald Checkmark Badge
  const badgeRadius = 21;
  const badgeCy = y + badgeRadius;
  ctx.beginPath();
  ctx.arc(centerX, badgeCy, badgeRadius, 0, Math.PI * 2);
  ctx.fillStyle = '#d1fae5';
  ctx.fill();

  ctx.beginPath();
  ctx.strokeStyle = '#059669';
  ctx.lineWidth = 2.8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.moveTo(centerX - 8, badgeCy + 0.5);
  ctx.lineTo(centerX - 2.5, badgeCy + 6);
  ctx.lineTo(centerX + 8.5, badgeCy - 5.5);
  ctx.stroke();

  y += badgeRadius * 2 + 14;

  // 2. Store Name
  ctx.fillStyle = '#171717';
  ctx.font = `700 18px ${FONT_FAMILY}`;
  drawTrackedCenteredText(ctx, storeName, centerX, y, 2);
  y += 24;

  // Tagline
  if (tagline) {
    ctx.fillStyle = '#404040';
    ctx.font = `600 10.5px ${FONT_FAMILY}`;
    drawTrackedCenteredText(ctx, tagline, centerX, y, 1.4);
    y += 18;
  }

  // Address
  if (addressLines.length > 0) {
    y += 6;
    ctx.fillStyle = '#404040';
    ctx.font = `600 10.5px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    for (const line of addressLines) {
      ctx.fillText(line, centerX, y);
      y += 15;
    }
  }

  // Tel & GSTIN
  if (telLines.length > 0) {
    y += 4;
    ctx.fillStyle = '#404040';
    ctx.font = `600 10.5px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    for (const line of telLines) {
      ctx.fillText(line, centerX, y);
      y += 15;
    }
  }

  // Receipt Header (TAX INVOICE / CASH MEMO)
  y += 10;
  ctx.fillStyle = '#171717';
  ctx.font = `700 11px ${FONT_FAMILY}`;
  drawTrackedCenteredText(ctx, receiptHeader, centerX, y, 1.3);
  y += 18;

  // Bill Number
  ctx.fillStyle = '#000000';
  ctx.font = `700 12.5px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.fillText(receipt.billNumber, centerX, y);
  y += 19;

  // Timestamp
  ctx.fillStyle = '#525252';
  ctx.font = `600 10.5px ${FONT_FAMILY}`;
  ctx.textAlign = 'center';
  ctx.fillText(receipt.timestamp, centerX, y);
  y += 17;

  // Optional Customer Name / Phone / Delivery Address
  if (customerLine) {
    ctx.fillStyle = '#262626';
    ctx.font = `600 10.5px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    ctx.fillText(customerLine, centerX, y);
    y += 16;
  }
  if (customerAddressLines.length > 0) {
    ctx.fillStyle = '#404040';
    ctx.font = `600 10px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    for (const line of customerAddressLines) {
      ctx.fillText(line, centerX, y);
      y += 14;
    }
    y += 2;
  }
  y += 16;

  // Solid Divider
  ctx.strokeStyle = '#e5e5e5';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(logicalWidth - padX, y);
  ctx.stroke();

  y += 10;

  // 3. Itemized Products
  measuredItems.forEach((item, idx) => {
    const itemTop = y + 6;
    ctx.fillStyle = '#171717';
    ctx.font = `600 12px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    item.nameLines.forEach((line, lineIdx) => {
      ctx.fillText(line, padX, itemTop + lineIdx * 16);
    });

    // Price right-aligned with first line
    ctx.fillStyle = '#000000';
    ctx.font = `700 12px ${FONT_FAMILY}`;
    ctx.textAlign = 'right';
    ctx.fillText(item.priceText, logicalWidth - padX, itemTop);

    // Size × Qty
    ctx.fillStyle = '#525252';
    ctx.font = `600 10.5px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.fillText(item.sizeText, padX, itemTop + item.nameLines.length * 16 + 2);

    y += item.blockHeight;

    // Subtle divider between items
    if (idx < measuredItems.length - 1) {
      ctx.strokeStyle = '#e5e5e5';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.lineTo(logicalWidth - padX, y);
      ctx.stroke();
    }
  });

  y += 10;

  // 4. Summary Box (TOTAL PAID, Payment Mode, Change Returned)
  drawRoundedRect(ctx, padX, y, contentWidth, summaryBoxHeight, 6);
  ctx.fillStyle = '#fafafa';
  ctx.fill();
  ctx.strokeStyle = '#d4d4d4';
  ctx.lineWidth = 1;
  ctx.stroke();

  let boxY = y + 13;
  const boxLeft = padX + 14;
  const boxRight = logicalWidth - padX - 14;

  // TOTAL PAID
  ctx.fillStyle = '#000000';
  ctx.font = `700 14.5px ${FONT_FAMILY}`;
  ctx.textAlign = 'left';
  ctx.fillText('TOTAL PAID', boxLeft, boxY);
  ctx.textAlign = 'right';
  ctx.fillText(`₹${receipt.totalINR.toLocaleString('en-IN')}`, boxRight, boxY);
  boxY += 23;

  // Discount (if applied)
  if (receipt.discountINR > 0) {
    ctx.fillStyle = '#047857';
    ctx.font = `600 11px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.fillText('Discount Applied', boxLeft, boxY);
    ctx.textAlign = 'right';
    ctx.fillText(`-₹${receipt.discountINR.toLocaleString('en-IN')}`, boxRight, boxY);
    boxY += 19;
  }

  // Shipping / Delivery (for online orders)
  if (receipt.shippingINR !== undefined) {
    ctx.fillStyle = '#404040';
    ctx.font = `600 11px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.fillText('Delivery', boxLeft, boxY);
    ctx.textAlign = 'right';
    ctx.fillText(
      receipt.shippingINR > 0 ? `₹${receipt.shippingINR.toLocaleString('en-IN')}` : 'FREE',
      boxRight,
      boxY
    );
    boxY += 19;
  }

  // Payment Mode
  ctx.fillStyle = '#404040';
  ctx.font = `600 11px ${FONT_FAMILY}`;
  ctx.textAlign = 'left';
  ctx.fillText('Payment Mode', boxLeft, boxY);
  ctx.textAlign = 'right';
  ctx.fillText(receipt.paymentMethod, boxRight, boxY);
  boxY += 19;

  // Change Returned
  if (receipt.changeDueINR !== undefined) {
    ctx.fillStyle = '#047857';
    ctx.font = `600 11px ${FONT_FAMILY}`;
    ctx.textAlign = 'left';
    ctx.fillText('Change Returned', boxLeft, boxY);
    ctx.textAlign = 'right';
    ctx.fillText(`₹${receipt.changeDueINR.toLocaleString('en-IN')}`, boxRight, boxY);
  }

  y += summaryBoxHeight + 18;

  // 5. Dashed Divider
  ctx.save();
  ctx.strokeStyle = '#d4d4d4';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(logicalWidth - padX, y);
  ctx.stroke();
  ctx.restore();

  y += 14;

  // 6. Footer & Exchange Policy
  if (footerLines.length > 0) {
    ctx.fillStyle = '#404040';
    ctx.font = `600 10px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    for (const line of footerLines) {
      ctx.fillText(line, centerX, y);
      y += 15;
    }
    y += 4;
  }

  if (policyLines.length > 0) {
    ctx.fillStyle = '#171717';
    ctx.font = `700 10px ${FONT_FAMILY}`;
    ctx.textAlign = 'center';
    for (const line of policyLines) {
      ctx.fillText(line, centerX, y);
      y += 15;
    }
  }

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to export receipt PNG.'))),
      'image/png',
      1.0
    );
  });

  const safeBillNo = receipt.billNumber.replace(/[^a-zA-Z0-9_-]/g, '_') || 'OX_Receipt';
  const filename = `${safeBillNo}.png`;
  const file = new File([blob], filename, { type: 'image/png' });

  return { blob, file, filename };
}

function formatWhatsAppPhone(phone?: string): string {
  const rawDigits = (phone || '').replace(/\D/g, '');
  const trimmedLeadingZero =
    rawDigits.length === 11 && rawDigits.startsWith('0') ? rawDigits.slice(1) : rawDigits;
  return trimmedLeadingZero.length === 10 ? `91${trimmedLeadingZero}` : trimmedLeadingZero;
}

function triggerFileDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function openExternalLinkSafely(url: string) {
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export async function shareReceiptImageToWhatsApp(
  receipt: ReceiptImagePayload,
  storeProfile: StoreProfileSettings
): Promise<{
  status: 'shared' | 'copied_and_opened' | 'downloaded_and_opened' | 'cancelled';
  message: string;
}> {
  const { blob, file, filename } = await generateReceiptImageBlob(receipt, storeProfile);
  const waPhone = formatWhatsAppPhone(receipt.customerPhone);
  const isMobile =
    typeof navigator !== 'undefined' &&
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');

  // On mobile devices that support direct file sharing, hand the PNG directly to the OS Share Sheet (WhatsApp)
  if (
    isMobile &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        files: [file],
        title: `Bill ${receipt.billNumber}`,
      });
      return {
        status: 'shared',
        message: 'Bill image shared!',
      };
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return { status: 'cancelled', message: '' };
      }
      // Fall through to clipboard + download + WhatsApp chat link if OS share is restricted
    }
  }

  // Copy PNG directly to clipboard so the cashier can immediately Ctrl+V / Paste into WhatsApp
  let copiedToClipboard = false;
  if (
    typeof navigator !== 'undefined' &&
    typeof ClipboardItem !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.write === 'function'
  ) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      copiedToClipboard = true;
    } catch {
      copiedToClipboard = false;
    }
  }

  // Always save a PNG copy as well so it can also be attached directly if needed
  triggerFileDownload(blob, filename);

  // Open WhatsApp directly to the customer's chat WITHOUT any text message
  const whatsappUrl = waPhone ? `https://wa.me/${waPhone}` : 'https://wa.me/';
  openExternalLinkSafely(whatsappUrl);

  if (copiedToClipboard) {
    return {
      status: 'copied_and_opened',
      message: waPhone
        ? 'Bill image copied & saved! Press Ctrl+V (Paste) in WhatsApp to send.'
        : 'Bill image copied & saved! Select customer in WhatsApp and press Ctrl+V (Paste) to send.',
    };
  }

  return {
    status: 'downloaded_and_opened',
    message: `Bill image (${filename}) downloaded! Attach it in WhatsApp to send.`,
  };
}
