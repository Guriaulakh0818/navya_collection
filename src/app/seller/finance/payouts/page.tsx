'use client';

import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  IndianRupee,
  PieChart,
  Receipt,
  ShieldCheck,
  ShoppingBag,
  TrendingUp,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';

function getCurrentYearMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export default function SellerPayoutLedgerPage() {
  const [data, setData] = useState<any | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentYearMonth);
  const [gstReport, setGstReport] = useState<any | null>(null);
  const [isLoadingReport, setIsLoadingReport] = useState(true);

  const fetchPayoutLedger = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/v1/seller/finance/payouts', { cache: 'no-store' });
      const json = await res.json();
      if (json.success) {
        setData(json.data);
      }
    } catch (err) {
      console.error('Failed to load seller payout ledger:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const fetchMonthlyGstReport = useCallback(async (month: string) => {
    setIsLoadingReport(true);
    try {
      const res = await fetch(
        `/api/v1/seller/finance/gst-report?month=${encodeURIComponent(month)}`,
        { cache: 'no-store' },
      );
      const json = await res.json();
      if (json.success) {
        setGstReport(json.data);
      }
    } catch (err) {
      console.error('Failed to load monthly GST report:', err);
    } finally {
      setIsLoadingReport(false);
    }
  }, []);

  useEffect(() => {
    fetchPayoutLedger();
  }, [fetchPayoutLedger]);

  useEffect(() => {
    fetchMonthlyGstReport(selectedMonth);
  }, [selectedMonth, fetchMonthlyGstReport]);

  const summary = data?.summary || {};
  const orders = data?.orders || [];
  const isGstSeller = Boolean(data?.shop?.isGstSeller);

  const handleDownloadStatementCsv = () => {
    const header = [
      'Vendor Order #',
      'Date',
      'MRP (INR)',
      'Selling Price Incl GST (INR)',
      'Commission (INR)',
      'Commission GST 18% (INR)',
      'Customer GST Included (INR)',
      'TCS 0.5% Base Value (INR)',
      'Net Bank Payout (INR)',
      'Status',
    ];
    const rows = orders.map((order: any) => {
      const mrp = Number(order.totalMrp || order.totalAmount || 0);
      const sp = Number(order.totalAmount || 0);
      const comm = Number(order.commissionAmount || 0);
      const commGst = Math.round(comm * 0.18 * 100) / 100;
      const itemsGst = (order.items || []).reduce(
        (s: number, it: any) => s + Number(it.sellerGstAmount || it.taxAmount || 0),
        0,
      );
      const gst = isGstSeller ? Number(order.sellerGstAmount || itemsGst || 0) : 0;
      const taxableBase = Math.max(0, Math.round((sp - gst) * 100) / 100);
      const tcs = isGstSeller ? Math.round(taxableBase * 0.005 * 100) / 100 : 0;
      const netPayout = Math.max(
        0,
        Math.round((Number(order.vendorPayoutAmount ?? sp - comm) - commGst - tcs) * 100) / 100,
      );
      return [
        order.vendorOrderNumber,
        new Date(order.createdAt).toLocaleDateString('en-IN'),
        mrp.toFixed(2),
        sp.toFixed(2),
        comm.toFixed(2),
        commGst.toFixed(2),
        gst.toFixed(2),
        tcs.toFixed(2),
        netPayout.toFixed(2),
        order.settlement?.status || 'READY_FOR_PAYOUT',
      ].join(',');
    });
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jiivaakart-payout-statement-${selectedMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadMonthlyGstrCsv = () => {
    const invoices = gstReport?.invoices || [];
    const header = [
      'Invoice Number',
      'Order Number',
      'Date',
      'Place of Supply (State)',
      'Supply Type',
      'Document Type',
      'HSN Codes',
      'Taxable Base Value (INR)',
      'CGST (INR)',
      'SGST (INR)',
      'IGST (INR)',
      'Total GST (INR)',
      'Gross Invoice Value (INR)',
      'TCS 0.5% GSTR-8 (INR)',
      'Marketplace Commission (INR)',
      'Commission GST 18% (INR)',
      'Net Bank Payout (INR)',
    ];
    const rows = invoices.map((inv: any) =>
      [
        inv.invoiceNumber,
        inv.orderNumber,
        new Date(inv.date).toLocaleDateString('en-IN'),
        `"${inv.customerState}"`,
        inv.supplyType,
        inv.documentType,
        `"${inv.hsnCodes}"`,
        Number(inv.taxableValue).toFixed(2),
        Number(inv.cgst).toFixed(2),
        Number(inv.sgst).toFixed(2),
        Number(inv.igst).toFixed(2),
        Number(inv.totalGst).toFixed(2),
        Number(inv.grossAmount).toFixed(2),
        Number(inv.tcsAmount).toFixed(2),
        Number(inv.commissionAmount).toFixed(2),
        Number(inv.commissionGst18).toFixed(2),
        Number(inv.netBankPayout).toFixed(2),
      ].join(','),
    );
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `jiivaakart-gstr1-monthly-report-${selectedMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 sm:space-y-8 font-sans text-slate-900">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 sm:pb-6 border-b border-slate-200">
        <div>
          <h1 className="text-xl sm:text-2xl md:text-3xl font-extrabold text-navy tracking-tight flex items-center gap-2.5 sm:gap-3">
            <IndianRupee className="w-6 h-6 sm:w-7 sm:h-7 text-orange shrink-0" />
            <span>Merchant Earnings &amp; GST Settlement Ledger</span>
          </h1>
          <p className="text-[11px] sm:text-xs text-slate-500 mt-1 leading-relaxed">
            Selling Price is GST-Inclusive | Net Bank Payout = Selling Price − Commission − 18%
            Commission GST − 0.5% TCS (Base Value). Customer GST remains inside your payout to file
            in GSTR-1.
          </p>
        </div>

        <button
          onClick={handleDownloadStatementCsv}
          className="w-full sm:w-auto px-4 py-2 bg-white hover:bg-slate-100 border border-slate-200 text-navy font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition-all shadow-xs cursor-pointer shrink-0"
        >
          <Download className="w-4 h-4 text-navy shrink-0" /> Download Statement CSV
        </button>
      </div>

      {/* METRIC CARDS */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 space-y-1 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider truncate">
              Total MRP
            </span>
            <TrendingUp className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-600 shrink-0" />
          </div>
          <p className="text-lg sm:text-xl font-extrabold text-navy font-mono truncate">
            ₹{Number(summary.totalMrp || 0).toLocaleString('en-IN')}
          </p>
          <span className="text-[9px] sm:text-[10px] text-slate-400 truncate block">
            Commission Base
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 space-y-1 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider truncate">
              Gross Sales
            </span>
            <ShoppingBag className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-blue-600 shrink-0" />
          </div>
          <p className="text-lg sm:text-xl font-extrabold text-blue-700 font-mono truncate">
            ₹{Number(summary.sellingPrice || 0).toLocaleString('en-IN')}
          </p>
          <span className="text-[9px] sm:text-[10px] text-slate-400 truncate block">
            Incl. Customer GST
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 space-y-1 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider truncate">
              Comm. + 18% GST
            </span>
            <PieChart className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-orange shrink-0" />
          </div>
          <p className="text-lg sm:text-xl font-extrabold text-orange font-mono truncate">
            - ₹
            {(
              Number(summary.commissionAmount || 0) + Number(summary.commissionGst18 || 0)
            ).toLocaleString('en-IN')}
          </p>
          <span className="text-[9px] sm:text-[10px] text-slate-400 truncate block">
            Comm ₹{Number(summary.commissionAmount || 0).toFixed(0)} + GST ₹
            {Number(summary.commissionGst18 || 0).toFixed(0)}
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 space-y-1 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider truncate">
              GST TCS (0.5%)
            </span>
            <Receipt className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-indigo-600 shrink-0" />
          </div>
          <p className="text-lg sm:text-xl font-extrabold text-indigo-700 font-mono truncate">
            - ₹{Number(summary.gstTcsAmount || 0).toLocaleString('en-IN')}
          </p>
          <span className="text-[9px] sm:text-[10px] text-slate-400 truncate block">
            0.5% on Base (GSTR-8)
          </span>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 space-y-1 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider truncate">
              Customer GST
            </span>
            <ShieldCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-teal-600 shrink-0" />
          </div>
          <p className="text-lg sm:text-xl font-extrabold text-teal-700 font-mono truncate">
            ₹{Number(summary.sellerGstAmount || 0).toLocaleString('en-IN')}
          </p>
          <span className="text-[9px] sm:text-[10px] text-slate-400 truncate block">
            {isGstSeller ? 'Included in Payout (GSTR-1)' : 'Non-GST (Bill of Supply)'}
          </span>
        </div>

        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 space-y-1 shadow-sm">
          <div className="flex items-center justify-between text-emerald-700">
            <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider truncate">
              Net Bank Payout
            </span>
            <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-600 shrink-0" />
          </div>
          <p className="text-lg sm:text-xl font-extrabold text-emerald-700 font-mono truncate">
            ₹{Number(summary.sellerTotalPayout || 0).toLocaleString('en-IN')}
          </p>
          <span className="text-[9px] sm:text-[10px] text-emerald-600 truncate block">
            After Comm., GST &amp; TCS
          </span>
        </div>
      </div>

      {/* MONTHLY GST SALES REPORT (GSTR-1 & GSTR-8) */}
      <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm sm:text-base md:text-lg font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-600 shrink-0" />
              <span>Monthly GST Sales Report (GSTR-1 State-Wise CGST/SGST &amp; IGST)</span>
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Same-state orders split 50/50 into CGST + SGST; inter-state orders show full IGST.
              Marketplace deposits 0.5% TCS (GSTR-8) and 18% GST on Commission.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="px-3 py-1.5 text-xs font-bold text-navy bg-slate-50 border border-slate-200 rounded-xl focus:outline-none"
            />
            <button
              type="button"
              onClick={handleDownloadMonthlyGstrCsv}
              disabled={!gstReport?.invoices?.length}
              className="px-3 py-2 bg-navy hover:bg-navy/90 disabled:opacity-50 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> GSTR-1 CSV
            </button>
          </div>
        </div>

        {isLoadingReport ? (
          <div className="py-8 text-center text-xs text-slate-500">
            Generating monthly state-wise GST summary...
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 bg-slate-50 border border-slate-100 rounded-2xl p-3.5 text-xs">
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase">Taxable Base</p>
                <p className="font-mono font-extrabold text-navy text-sm">
                  ₹{Number(gstReport?.summary?.taxableBaseValue || 0).toLocaleString('en-IN')}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase">CGST (Intra)</p>
                <p className="font-mono font-extrabold text-slate-800 text-sm">
                  ₹{Number(gstReport?.summary?.cgst || 0).toLocaleString('en-IN')}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase">SGST (Intra)</p>
                <p className="font-mono font-extrabold text-slate-800 text-sm">
                  ₹{Number(gstReport?.summary?.sgst || 0).toLocaleString('en-IN')}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase">IGST (Inter)</p>
                <p className="font-mono font-extrabold text-slate-800 text-sm">
                  ₹{Number(gstReport?.summary?.igst || 0).toLocaleString('en-IN')}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-bold text-slate-400 uppercase">TCS 0.5% (GSTR-8)</p>
                <p className="font-mono font-extrabold text-indigo-700 text-sm">
                  ₹{Number(gstReport?.summary?.tcsAmount || 0).toLocaleString('en-IN')}
                </p>
              </div>
            </div>

            {gstReport?.stateWiseSummary?.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left text-slate-700">
                  <thead className="bg-slate-50 text-slate-700 uppercase font-mono border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2.5">Place of Supply (State)</th>
                      <th className="px-3 py-2.5">Supply Type</th>
                      <th className="px-3 py-2.5 text-center">Invoices</th>
                      <th className="px-3 py-2.5 text-right">Taxable Base</th>
                      <th className="px-3 py-2.5 text-right">CGST</th>
                      <th className="px-3 py-2.5 text-right">SGST</th>
                      <th className="px-3 py-2.5 text-right">IGST</th>
                      <th className="px-3 py-2.5 text-right">Gross Sales</th>
                      <th className="px-3 py-2.5 text-right">TCS (0.5%)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {gstReport.stateWiseSummary.map((row: any) => (
                      <tr key={`${row.state}-${row.supplyType}`}>
                        <td className="px-3 py-2.5 font-bold text-navy">{row.state}</td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              row.supplyType === 'INTRA_STATE'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-blue-50 text-blue-700'
                            }`}
                          >
                            {row.supplyType === 'INTRA_STATE'
                              ? 'Intra-State (CGST+SGST)'
                              : 'Inter-State (IGST)'}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-center font-mono">{row.invoiceCount}</td>
                        <td className="px-3 py-2.5 text-right font-mono">
                          ₹{Number(row.taxableValue).toFixed(2)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono">
                          ₹{Number(row.cgst).toFixed(2)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono">
                          ₹{Number(row.sgst).toFixed(2)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono">
                          ₹{Number(row.igst).toFixed(2)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold">
                          ₹{Number(row.grossSales).toFixed(2)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono text-indigo-700">
                          ₹{Number(row.tcsAmount).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-xs text-slate-500 text-center py-4">
                No invoices recorded in {selectedMonth}.
              </p>
            )}
          </>
        )}
      </div>

      {/* ORDERS SETTLEMENT LEDGER */}
      <div className="bg-white border border-slate-200 rounded-2xl sm:rounded-3xl p-4 sm:p-6 shadow-sm space-y-4">
        <h2 className="text-sm sm:text-base md:text-lg font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
          <FileText className="w-4 h-4 sm:w-5 sm:h-5 text-navy shrink-0" />
          <span>Vendor Sub-Orders Settlement Ledger</span>
        </h2>

        {isLoading ? (
          <div className="p-12 text-center text-slate-600 flex items-center justify-center gap-2">
            <div className="w-5 h-5 border-2 border-orange border-t-transparent rounded-full animate-spin" />
            <span className="font-semibold text-xs">Loading payout ledger...</span>
          </div>
        ) : orders.length === 0 ? (
          <div className="p-8 text-center text-slate-500 font-medium">
            No vendor orders in settlement ledger yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left text-slate-700">
              <thead className="bg-slate-50 text-slate-700 uppercase font-mono border-b border-slate-200">
                <tr>
                  <th className="px-3 py-3">Vendor Order #</th>
                  <th className="px-3 py-3">Date</th>
                  <th className="px-3 py-3 text-right">Selling (Incl. GST)</th>
                  <th className="px-3 py-3 text-right">Cust. GST (GSTR-1)</th>
                  <th className="px-3 py-3 text-right">Comm. + 18% GST</th>
                  <th className="px-3 py-3 text-right">TCS (0.5%)</th>
                  <th className="px-3 py-3 text-right">Net Payout</th>
                  <th className="px-3 py-3 text-center">Invoice</th>
                  <th className="px-3 py-3 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((order: any) => {
                  const sp = Number(order.totalAmount || 0);
                  const comm = Number(order.commissionAmount || 0);
                  const commGst = Math.round(comm * 0.18 * 100) / 100;
                  const itemsGst = (order.items || []).reduce(
                    (s: number, it: any) => s + Number(it.sellerGstAmount || it.taxAmount || 0),
                    0,
                  );
                  const gst = isGstSeller ? Number(order.sellerGstAmount || itemsGst || 0) : 0;
                  const taxableBase = Math.max(0, Math.round((sp - gst) * 100) / 100);
                  const tcs = isGstSeller ? Math.round(taxableBase * 0.005 * 100) / 100 : 0;
                  const netPayout = Math.max(
                    0,
                    Math.round(
                      (Number(order.vendorPayoutAmount ?? sp - comm) - commGst - tcs) * 100,
                    ) / 100,
                  );

                  return (
                    <tr key={order.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-3 py-4 font-mono font-bold text-navy">
                        {order.vendorOrderNumber}
                      </td>
                      <td className="px-3 py-4 text-slate-500">
                        {new Date(order.createdAt).toLocaleDateString('en-IN')}
                      </td>
                      <td className="px-3 py-4 text-right font-extrabold text-slate-900 font-mono">
                        ₹{sp.toLocaleString('en-IN')}
                      </td>
                      <td className="px-3 py-4 text-right font-medium text-teal-700 font-mono">
                        {gst > 0 ? `₹${gst.toLocaleString('en-IN')}` : '₹0 (Non-GST)'}
                      </td>
                      <td className="px-3 py-4 text-right font-bold text-orange font-mono">
                        - ₹{(comm + commGst).toLocaleString('en-IN')}
                      </td>
                      <td className="px-3 py-4 text-right font-medium text-indigo-700 font-mono">
                        - ₹{tcs.toLocaleString('en-IN')}
                      </td>
                      <td className="px-3 py-4 text-right font-extrabold text-emerald-700 font-mono">
                        ₹{netPayout.toLocaleString('en-IN')}
                      </td>
                      <td className="px-3 py-4 text-center">
                        <Link
                          href={`/seller/orders/${order.id}/invoice`}
                          className="text-[11px] font-bold text-navy underline hover:text-orange"
                        >
                          {isGstSeller ? 'Tax Invoice' : 'Bill of Supply'}
                        </Link>
                      </td>
                      <td className="px-3 py-4 text-center">
                        <span className="px-2.5 py-1 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          {order.settlement?.status || 'READY_FOR_PAYOUT'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
