import { NextRequest, NextResponse } from 'next/server';

import { canUserAccessOrderForShipping, requireSellerOrAdmin } from '@/backend/lib/session';
import { LabelService } from '@/backend/services/shipping/label.service';
import { generateCode128Svg } from '@/shared/utils/barcode-code128';

function renderThermalShippingLabelHtml(data: {
  orderNumber: string;
  vendorOrderNumber?: string;
  awbCode: string;
  courierName: string;
  customerName?: string;
  customerAddress?: string;
  customerCity?: string;
  customerPhone?: string;
  sellerName?: string;
  sellerCity?: string;
  totalAmount?: number;
  paymentMethod?: string;
  itemsCount?: number;
  generatedAt?: string;
}) {
  const customerName = data.customerName || 'Customer';
  const customerAddress = data.customerAddress || 'Delivery Address, India';
  const customerPhone = data.customerPhone || '+91 98765 43210';
  const sellerName = data.sellerName || 'JiivaaKart Partner Store';
  const sellerCity = data.sellerCity || 'Fatehabad, Haryana - 125050';
  const courier = data.courierName || 'BharatShip Partner Courier';
  const rawAwb = String(data.awbCode || '').trim();
  const hasRealAwb = Boolean(rawAwb && rawAwb !== 'N/A');
  const awb = hasRealAwb ? rawAwb : 'AWB-PENDING';
  const orderNum = data.orderNumber || 'JVK-ORDER';
  const subOrderNum = String(data.vendorOrderNumber || orderNum).trim();
  const awbBarcodeSvg = hasRealAwb
    ? generateCode128Svg(awb, { height: 42, ariaLabel: `AWB ${awb}` })
    : '';
  const subOrderBarcodeSvg = generateCode128Svg(subOrderNum, {
    height: 26,
    ariaLabel: `Sub-Order ${subOrderNum}`,
  });
  const payment = (data.paymentMethod || 'PREPAID').toUpperCase();
  const amount = Number(data.totalAmount || 0).toLocaleString('en-IN');
  const items = data.itemsCount || 1;
  const dateStr = data.generatedAt
    ? new Date(data.generatedAt).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : new Date().toLocaleDateString('en-IN');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Shipping Label - ${orderNum}</title>
  <style>
    @page {
      size: auto;
      margin: 0;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    html, body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background: #f8fafc;
      color: #0f172a;
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: 16px 10px;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .print-controls {
      display: flex;
      gap: 10px;
      margin-bottom: 14px;
    }
    .btn {
      padding: 8px 18px;
      font-size: 13px;
      font-weight: 700;
      border-radius: 10px;
      border: none;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      transition: all 0.2s;
    }
    .btn-primary {
      background: #ea580c;
      color: #fff;
      box-shadow: 0 4px 12px rgba(234, 88, 12, 0.25);
    }
    .btn-primary:hover {
      background: #c2410c;
    }
    .btn-secondary {
      background: #0f172a;
      color: #fff;
    }
    .label-wrapper {
      width: 360px;
      max-width: 100%;
      background: #fff;
      border: 2px solid #000;
      padding: 10px 12px;
      box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.1);
      page-break-inside: avoid !important;
      break-inside: avoid !important;
      page-break-before: avoid !important;
      page-break-after: avoid !important;
    }
    .header-bar {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #000;
      padding-bottom: 4px;
    }
    .brand-name {
      font-size: 14px;
      font-weight: 900;
      letter-spacing: 0.5px;
      text-transform: uppercase;
      line-height: 1.1;
    }
    .brand-sub {
      font-size: 7.5px;
      color: #475569;
      font-weight: 600;
      margin-top: 1px;
    }
    .courier-badge {
      font-size: 9.5px;
      font-weight: 900;
      border: 1.5px solid #000;
      padding: 2px 5px;
      border-radius: 4px;
      text-transform: uppercase;
      background: #fff;
      white-space: nowrap;
    }
    .barcode-section {
      text-align: center;
      padding: 3px 0 2px 0;
      border-bottom: 2px solid #000;
    }
    .barcode-graphic {
      font-family: monospace;
      font-size: 20px;
      letter-spacing: 2px;
      font-weight: 900;
      line-height: 1;
    }
    .awb-label {
      font-size: 11px;
      font-weight: 800;
      letter-spacing: 1.2px;
      margin-top: 2px;
    }
    .routing-row {
      display: flex;
      justify-content: space-between;
      padding: 3px 0;
      border-bottom: 1.5px solid #000;
      font-size: 9px;
      font-weight: 800;
    }
    .section-title {
      font-size: 8px;
      font-weight: 900;
      color: #475569;
      text-transform: uppercase;
      margin-bottom: 1px;
    }
    .address-box {
      padding: 3px 0;
      border-bottom: 1.5px solid #000;
    }
    .person-name {
      font-size: 11.5px;
      font-weight: 800;
      margin-bottom: 1px;
    }
    .address-text {
      font-size: 9.5px;
      line-height: 1.2;
      color: #1e293b;
    }
    .phone-text {
      font-size: 9.5px;
      font-weight: 700;
      margin-top: 1px;
    }
    .meta-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 3px;
      padding: 3px 0;
      border-bottom: 1.5px solid #000;
      font-size: 9px;
    }
    .meta-item strong {
      font-weight: 800;
    }
    .payment-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 3px 0 2px 0;
    }
    .payment-pill {
      font-size: 9px;
      font-weight: 900;
      border: 1.5px solid #000;
      padding: 2px 6px;
      text-transform: uppercase;
    }
    .amount-text {
      font-size: 12px;
      font-weight: 900;
    }
    .footer-note {
      font-size: 7px;
      color: #64748b;
      text-align: center;
      margin-top: 3px;
      line-height: 1.2;
      border-top: 1px dashed #94a3b8;
      padding-top: 2px;
    }
    @page {
      size: auto;
      margin: 0;
    }
    @media print {
      html, body {
        background: #fff !important;
        padding: 0 !important;
        margin: 0 !important;
        height: 100% !important;
        width: 100% !important;
        overflow: hidden !important;
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
      }
      .print-controls {
        display: none !important;
      }
      .label-wrapper {
        box-shadow: none !important;
        border: 2px solid #000 !important;
        width: 340px !important;
        max-width: 95vw !important;
        margin: 0 auto !important;
        padding: 6px 8px !important;
        page-break-inside: avoid !important;
        break-inside: avoid !important;
        page-break-before: avoid !important;
        page-break-after: avoid !important;
      }
    }
  </style>
</head>
<body>
  <div class="print-controls">
    <button class="btn btn-primary" onclick="window.print()">🖨️ Print Label Sticker (Single Page)</button>
    <button class="btn btn-secondary" onclick="window.close()">✕ Close Tab</button>
  </div>

  <div class="label-wrapper">
    <div class="header-bar">
      <div>
        <div class="brand-name">JiivaaKart Logistics</div>
        <div class="brand-sub">JiivaaKart Private Limited • Zero-Touch Logistics</div>
      </div>
      <div class="courier-badge">${courier}</div>
    </div>

    <div class="barcode-section">
      ${
        hasRealAwb
          ? `<div style="padding: 2px 10px 0 10px;">${awbBarcodeSvg}</div>
             <div class="awb-label" style="font-size:11px;font-weight:900;letter-spacing:0.8px;margin-top:2px;">AWB: ${awb}</div>`
          : `<div style="font-size:10px;font-weight:800;padding:4px;border:1px dashed #b45309;color:#92400e;margin:2px 8px;">AWB PENDING COURIER ASSIGNMENT</div>`
      }
      <div style="padding: 4px 18px 0 18px; border-top: 1px dashed #cbd5e1; margin-top: 4px;">
        ${subOrderBarcodeSvg}
      </div>
      <div style="font-size:9px;font-weight:800;letter-spacing:0.5px;margin-top:1px;">SUB-ORDER: ${subOrderNum}</div>
    </div>

    <div class="routing-row">
      <span>ROUTING: DEL / NORTH / HUB-04</span>
      <span>DATE: ${dateStr}</span>
    </div>

    <div class="address-box">
      <div class="section-title">SHIP TO (CONSIGNEE):</div>
      <div class="person-name">${customerName}</div>
      <div class="address-text">${customerAddress}</div>
      <div class="phone-text">Contact: ${customerPhone}</div>
    </div>

    <div class="address-box">
      <div class="section-title">SHIP FROM (BOUTIQUE PARTNER):</div>
      <div class="person-name">${sellerName}</div>
      <div class="address-text">${sellerCity}</div>
      <div class="phone-text">Support: helpdesk@jiivaakart.com</div>
    </div>

    <div class="meta-grid">
      <div class="meta-item"><strong>Sub-Order #:</strong> ${subOrderNum}</div>
      <div class="meta-item"><strong>Shipment #:</strong> ${orderNum}</div>
      <div class="meta-item"><strong>Items Count:</strong> ${items} Qty</div>
      <div class="meta-item"><strong>Mode:</strong> BharatShip Auto</div>
    </div>

    <div class="payment-row">
      <div class="payment-pill">${payment === 'COD' ? '⚠️ CASH ON DELIVERY' : '✓ PREPAID - DO NOT COLLECT CASH'}</div>
      <div class="amount-text">₹${amount}</div>
    </div>

    <div class="footer-note">
      Marketplace operated by JiivaaKart Private Limited under verified boutique partnership agreement.<br />
      Returns Address: JiivaaKart Returns Hub, Sector 12, Urban Estate, Karnal, Haryana - 132001
    </div>
  </div>

  <script>
    window.addEventListener('load', function() {
      setTimeout(function() {
        window.print();
      }, 350);
    });
  </script>
</body>
</html>`;
}

/**
 * GET /api/v1/shipping/label/[orderId]
 * Generates/Retrieves shipping label PDF / printable thermal sticker for an order.
 * Query Params:
 * - ?refresh=true (forces fresh label generation)
 * - ?download=true (returns attachment / printable label)
 * - ?preview=true (returns HTML thermal sticker)
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ orderId: string }> },
) {
  try {
    const auth = await requireSellerOrAdmin(request);
    if (!auth) {
      return NextResponse.json(
        { success: false, message: 'Forbidden. Seller or Admin access required.', statusCode: 403 },
        { status: 403 },
      );
    }

    const { orderId } = await params;
    const { searchParams } = new URL(request.url);
    const refresh = searchParams.get('refresh') === 'true';
    const download = searchParams.get('download') === 'true';
    const preview = searchParams.get('preview') === 'true';

    if (!orderId) {
      return NextResponse.json(
        {
          success: false,
          message: 'Order ID or Order Number is required.',
          statusCode: 400,
        },
        { status: 400 },
      );
    }

    if (!(await canUserAccessOrderForShipping(auth, orderId))) {
      return NextResponse.json(
        {
          success: false,
          message: 'Forbidden. Order does not belong to your shop.',
          statusCode: 403,
        },
        { status: 403 },
      );
    }

    const result = await LabelService.generateLabelForOrder(orderId, {
      forceRefresh: refresh,
    });

    // If download or preview is requested, or browser requests HTML
    const isHtmlRequested =
      download || preview || request.headers.get('accept')?.includes('text/html');

    if (!result.success || !result.data) {
      if (isHtmlRequested) {
        const safeMsg = String(result.message || 'Shipping label is not available yet.')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
        const htmlErr = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Shipping Label Notice</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f8fafc; color: #0f172a; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 20px; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 20px; max-width: 480px; width: 100%; padding: 28px; box-shadow: 0 10px 30px rgba(15,23,42,0.08); text-align: center; }
    .badge { display: inline-block; background: #fef3c7; color: #92400e; border: 1px solid #fde68a; font-size: 11px; font-weight: 800; padding: 4px 12px; border-radius: 999px; text-transform: uppercase; letter-spacing: 0.05em; }
    h1 { font-size: 18px; color: #183a73; margin: 14px 0 8px; }
    p { font-size: 13px; color: #475569; line-height: 1.5; margin: 0 0 20px; }
    .actions { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; }
    .btn { padding: 10px 16px; border-radius: 12px; font-size: 12px; font-weight: 700; text-decoration: none; cursor: pointer; border: none; }
    .btn-primary { background: #183a73; color: #fff; }
    .btn-secondary { background: #f1f5f9; color: #334155; }
  </style>
</head>
<body>
  <div class="card">
    <span class="badge">Courier Label Pending</span>
    <h1>Courier Shipping Label Ready Nahi Hai</h1>
    <p>${safeMsg}</p>
    <div class="actions">
      <a class="btn btn-primary" href="/seller/orders/${encodeURIComponent(orderId)}/label">Print Address Sticker Anyway</a>
      <button class="btn btn-secondary" onclick="window.close()">Close Tab</button>
    </div>
  </div>
</body>
</html>`;
        return new NextResponse(htmlErr, {
          status: result.statusCode || 400,
          headers: { 'Content-Type': 'text/html; charset=utf-8' },
        });
      }
      return NextResponse.json(result, { status: result.statusCode });
    }

    if (isHtmlRequested) {
      // Support raw PDF base64 data URIs returned directly by carrier APIs
      if (result.data.labelUrl && result.data.labelUrl.startsWith('data:application/pdf;base64,')) {
        const base64Data = result.data.labelUrl.slice('data:application/pdf;base64,'.length);
        const pdfBuffer = Buffer.from(base64Data, 'base64');
        return new NextResponse(pdfBuffer, {
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': `inline; filename="shipping-label-${result.data.orderNumber}.pdf"`,
            'Cache-Control': 'no-store, max-age=0',
          },
        });
      }

      // If external PDF is available and not a dev fallback, redirect to external PDF
      if (
        result.data.labelUrl &&
        result.data.labelUrl.startsWith('http') &&
        !result.data.isDevFallback
      ) {
        const redirectResponse = NextResponse.redirect(result.data.labelUrl, 302);
        redirectResponse.headers.set(
          'Content-Disposition',
          `attachment; filename="shipping-label-${result.data.orderNumber}.pdf"`,
        );
        return redirectResponse;
      }

      // Otherwise render high-resolution printable HTML thermal shipping sticker
      const html = renderThermalShippingLabelHtml(result.data);
      return new NextResponse(html, {
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store, max-age=0',
        },
      });
    }

    return NextResponse.json(result, { status: result.statusCode });
  } catch (error: any) {
    return NextResponse.json(
      {
        success: false,
        message: 'Failed to process shipping label request.',
        statusCode: 500,
        error: {
          code: 'LABEL_API_ERROR',
          details: error.message,
        },
      },
      { status: 500 },
    );
  }
}
