import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { CustomerProfile } from '../types';

/**
 * Generates an executive, branded PDF document containing the full Customer Directory
 * including contact numbers, emails, delivery addresses, lifetime spend, and order history.
 */
export const generateCustomerDirectoryPDF = (
  customers: CustomerProfile[],
  stats: {
    totalCustomers: number;
    repeatCustomers: number;
    totalRevenueINR: number;
    avgOrderValueINR: number;
  }
) => {
  if (!customers || customers.length === 0) return;

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Dark Haute Couture Luxury Header Banner
  doc.setFillColor(15, 15, 15);
  doc.rect(0, 0, pageWidth, 75, 'F');

  // Gold accent bar
  doc.setFillColor(217, 119, 6); // amber-600 gold
  doc.rect(0, 75, pageWidth, 3, 'F');

  // Brand title
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('OX ATELIER • HIGH FASHION', 40, 34);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(210, 210, 210);
  doc.text('CONFIDENTIAL CUSTOMER DIRECTORY & DELIVERY DOSSIER', 40, 52);

  // Date and Meta on top right
  doc.setFontSize(9);
  doc.setTextColor(180, 180, 180);
  const dateStr = new Date().toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  doc.text(`Generated: ${dateStr}`, pageWidth - 40, 34, { align: 'right' });
  doc.text(`Total Active Records: ${customers.length}`, pageWidth - 40, 52, { align: 'right' });

  // Summary Metrics Bar
  doc.setFillColor(245, 245, 247);
  doc.roundedRect(40, 90, pageWidth - 80, 42, 4, 4, 'F');
  doc.setDrawColor(225, 225, 230);
  doc.roundedRect(40, 90, pageWidth - 80, 42, 4, 4, 'S');

  const metricWidth = (pageWidth - 80) / 4;

  const metrics = [
    { label: 'TOTAL CLIENTS', value: stats.totalCustomers.toString() },
    { label: 'REPEAT VIP CLIENTS', value: stats.repeatCustomers.toString() },
    { label: 'LIFETIME REVENUE (INR)', value: `₹${stats.totalRevenueINR.toLocaleString('en-IN')}` },
    { label: 'AVG ORDER VALUE (INR)', value: `₹${stats.avgOrderValueINR.toLocaleString('en-IN')}` },
  ];

  metrics.forEach((m, idx) => {
    const xPos = 40 + idx * metricWidth + 15;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(100, 100, 100);
    doc.text(m.label, xPos, 106);

    doc.setFontSize(11);
    doc.setTextColor(20, 20, 20);
    doc.text(m.value, xPos, 122);
  });

  // Prepare table data
  const tableData = customers.map((c, index) => {
    const fullAddress = [
      c.shippingAddress !== 'N/A' ? c.shippingAddress : '',
      c.city !== 'N/A' ? c.city : '',
      c.postalCode ? c.postalCode : '',
      c.country ? c.country : '',
    ]
      .filter(Boolean)
      .join(', ');

    return [
      (index + 1).toString(),
      c.name || 'Valued Customer',
      c.phone || 'N/A',
      c.email || 'N/A',
      fullAddress || 'N/A',
      c.totalOrders.toString(),
      `₹${c.totalSpentINR.toLocaleString('en-IN')}`,
      c.latestOrderId || 'N/A',
      c.latestStatus || 'RECEIVED',
    ];
  });

  // Generate Table using autoTable
  autoTable(doc, {
    startY: 144,
    head: [
      [
        '#',
        'Customer Name',
        'Mobile Number',
        'Email Address',
        'Complete Delivery Address',
        'Orders',
        'Spend (INR)',
        'Latest Order',
        'Status',
      ],
    ],
    body: tableData,
    theme: 'grid',
    headStyles: {
      fillColor: [24, 24, 27], // zinc-900
      textColor: [255, 255, 255],
      fontSize: 8.5,
      fontStyle: 'bold',
      halign: 'left',
      cellPadding: 6,
    },
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 5,
      valign: 'middle',
      textColor: [30, 30, 30],
      lineColor: [225, 225, 230],
      lineWidth: 0.5,
    },
    columnStyles: {
      0: { cellWidth: 24, halign: 'center' },
      1: { cellWidth: 100, fontStyle: 'bold' },
      2: { cellWidth: 80 },
      3: { cellWidth: 120 },
      4: { cellWidth: 190 }, // Address
      5: { cellWidth: 42, halign: 'center' },
      6: { cellWidth: 70, halign: 'right', fontStyle: 'bold' },
      7: { cellWidth: 70, halign: 'center' },
      8: { cellWidth: 65, halign: 'center' },
    },
    alternateRowStyles: {
      fillColor: [250, 250, 252],
    },
    didDrawPage: (data) => {
      // Footer page numbering
      const totalPages = doc.getNumberOfPages();
      doc.setFontSize(8);
      doc.setTextColor(140, 140, 140);
      doc.text(
        `OX Atelier Client Confidential • Page ${data.pageNumber} of ${totalPages}`,
        pageWidth / 2,
        pageHeight - 20,
        { align: 'center' }
      );
    },
    margin: { left: 40, right: 40, bottom: 35 },
  });

  const filename = `OX_Customer_Directory_${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(filename);
};

/**
 * Generates an individualized Haute Couture Dossier PDF for a single customer
 * including complete personal details, delivery coordinates, and chronological purchase history.
 */
export const generateIndividualCustomerPDF = (
  customer: CustomerProfile,
  currencyRate: number = 83.5
) => {
  if (!customer) return;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Dark Haute Couture Banner
  doc.setFillColor(15, 15, 15);
  doc.rect(0, 0, pageWidth, 90, 'F');

  // Gold accent bar
  doc.setFillColor(217, 119, 6);
  doc.rect(0, 90, pageWidth, 3, 'F');

  // Header Title
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('OX ATELIER', 40, 38);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(200, 200, 200);
  doc.text('INDIVIDUAL CUSTOMER PROFILE & ORDER HISTORY DOSSIER', 40, 56);

  doc.setFontSize(8.5);
  doc.setTextColor(180, 180, 180);
  doc.text(`Generated on ${new Date().toLocaleString('en-US')}`, 40, 74);

  // VIP Badge or Order Count on top right
  if (customer.totalOrders >= 2) {
    doc.setFillColor(217, 119, 6);
    doc.roundedRect(pageWidth - 170, 30, 130, 26, 4, 4, 'F');
    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(`★ VIP CLIENT (${customer.totalOrders} ORDERS)`, pageWidth - 105, 46, { align: 'center' });
  } else {
    doc.setFillColor(40, 40, 40);
    doc.roundedRect(pageWidth - 140, 30, 100, 26, 4, 4, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text('1 ORDER RECORD', pageWidth - 90, 46, { align: 'center' });
  }

  // 1. Customer Information Card
  doc.setFillColor(248, 248, 250);
  doc.roundedRect(40, 110, pageWidth - 80, 135, 6, 6, 'F');
  doc.setDrawColor(220, 220, 225);
  doc.roundedRect(40, 110, pageWidth - 80, 135, 6, 6, 'S');

  // Customer Profile Heading
  doc.setTextColor(20, 20, 20);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(customer.name.toUpperCase(), 55, 134);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(100, 100, 100);
  doc.text(`First Order: ${customer.firstOrderDate}   |   Last Active: ${customer.lastOrderDate}`, 55, 149);

  // Line divider
  doc.setDrawColor(230, 230, 235);
  doc.line(55, 158, pageWidth - 55, 158);

  // Details Columns
  // Column 1: Contact
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(80, 80, 80);
  doc.text('CONTACT DETAILS', 55, 175);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(30, 30, 30);
  doc.text(`Email: ${customer.email}`, 55, 192);
  doc.text(`Mobile: ${customer.phone}`, 55, 207);
  doc.text(`Payment Methods: ${customer.paymentMethods.join(', ') || 'Online / Card'}`, 55, 222);

  // Column 2: Shipping Coordinates
  const col2X = pageWidth / 2 + 10;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(80, 80, 80);
  doc.text('DELIVERY DESTINATION', col2X, 175);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(30, 30, 30);

  const addressLines = doc.splitTextToSize(
    `${customer.shippingAddress}\n${customer.city}${customer.postalCode ? `, ${customer.postalCode}` : ''}\n${customer.country || 'India'}`,
    pageWidth - col2X - 55
  );
  doc.text(addressLines, col2X, 192);

  // Summary Metrics Strip
  doc.setFillColor(20, 20, 20);
  doc.roundedRect(40, 260, pageWidth - 80, 48, 6, 6, 'F');

  doc.setTextColor(200, 200, 200);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('LIFETIME PURCHASES', 60, 280);
  doc.text('TOTAL PLACED ORDERS', pageWidth / 2 - 30, 280);
  doc.text('LATEST ORDER ID', pageWidth - 150, 280);

  doc.setTextColor(245, 158, 11); // Amber gold
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(`₹${customer.totalSpentINR.toLocaleString('en-IN')}`, 60, 298);

  doc.setTextColor(255, 255, 255);
  doc.text(`${customer.totalOrders} Orders`, pageWidth / 2 - 30, 298);
  doc.text(`${customer.latestOrderId || 'N/A'}`, pageWidth - 150, 298);

  // Orders History Section Header
  doc.setTextColor(20, 20, 20);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`ORDER HISTORY & PURCHASED ITEMS (${customer.orders.length})`, 40, 330);

  // Flatten items for table
  const orderItemsData: any[] = [];
  customer.orders.forEach((ord) => {
    const orderTotalINR =
      ord.currency === 'USD'
        ? Math.round(ord.total * currencyRate)
        : Math.round(ord.total);

    ord.items?.forEach((item: any, itemIdx: number) => {
      const itemName = item?.name || item?.product?.name || 'Item';
      const itemUnitPrice = typeof item?.price === 'number' ? item.price : (item?.product?.priceUSD || 0);
      const quantity = item?.quantity || 1;
      const size = item?.size || item?.selectedSize || 'M';
      const color = item?.color || item?.selectedColor || '';

      const itemPriceINR = Math.round(
        itemUnitPrice * (ord.currency === 'USD' ? currencyRate : 1) * quantity
      );

      orderItemsData.push([
        ord.orderId,
        ord.date || 'Recent',
        ord.status || 'RECEIVED',
        itemName,
        `Qty: ${quantity} | Size: ${size}${color ? ` | Color: ${color}` : ''}`,
        `₹${itemPriceINR.toLocaleString('en-IN')}`,
        itemIdx === 0 ? `₹${orderTotalINR.toLocaleString('en-IN')}` : '',
      ]);
    });
  });

  autoTable(doc, {
    startY: 342,
    head: [
      [
        'Order ID',
        'Date',
        'Status',
        'Item Name',
        'Variant & Qty',
        'Item Total',
        'Order Total',
      ],
    ],
    body: orderItemsData,
    theme: 'grid',
    headStyles: {
      fillColor: [24, 24, 27],
      textColor: [255, 255, 255],
      fontSize: 8.5,
      fontStyle: 'bold',
      halign: 'left',
      cellPadding: 6,
    },
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 5,
      valign: 'middle',
      textColor: [30, 30, 30],
      lineColor: [225, 225, 230],
      lineWidth: 0.5,
    },
    columnStyles: {
      0: { cellWidth: 70, fontStyle: 'bold' },
      1: { cellWidth: 65 },
      2: { cellWidth: 65, halign: 'center' },
      3: { cellWidth: 120, fontStyle: 'bold' },
      4: { cellWidth: 100 },
      5: { cellWidth: 55, halign: 'right' },
      6: { cellWidth: 60, halign: 'right', fontStyle: 'bold' },
    },
    alternateRowStyles: {
      fillColor: [250, 250, 252],
    },
    didDrawPage: (data) => {
      const totalPages = doc.getNumberOfPages();
      doc.setFontSize(8);
      doc.setTextColor(140, 140, 140);
      doc.text(
        `OX Atelier Client Dossier • ${customer.name} • Page ${data.pageNumber} of ${totalPages}`,
        pageWidth / 2,
        pageHeight - 20,
        { align: 'center' }
      );
    },
    margin: { left: 40, right: 40, bottom: 35 },
  });

  const cleanName = (customer.name || 'Customer').replace(/[^a-zA-Z0-9]/g, '_');
  const filename = `OX_Customer_${cleanName}_${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(filename);
};
