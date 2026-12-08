import React, { useEffect, useRef, useState } from 'react';
import { useEscape } from '../ui/useEscape';
import { OrgLogo } from '../ui/OrgLogo';
import { useInstitute } from '../../Context/InstituteContext';
import { useAuth } from '../../Context/AuthContext';
import { canManageInstitute } from '../../Context/Access';
import type { FeeTransaction } from '../../types';
import { emailFeeReceipt, flushPending } from '../utils/api';
import { downloadTablePdf } from '../utils/simplePdf';
import { receiptPdfBytes, receiptTable, toBase64 } from '../utils/receiptPdf';
import { TypedSignature, useSignatoryName } from '../ui/TypedSignature';
import { openWhatsApp } from '../utils/helpers';
import { X, Printer, Mail, FileDown, Loader2, CheckCircle2, ShieldCheck } from 'lucide-react';
import { WhatsAppIcon } from '../ui/WhatsAppIcon';
import { Dialog } from '../ui/Dialog';

interface PrintableFeeReceiptModalProps {
  transaction: FeeTransaction | null;
  onClose: () => void;
  // the principal asked, in the form, to send the receipt (PDF) to the parent: it goes at once when the receipt opens
  autoSend?: boolean;
}

type SendState = 'idle' | 'sending' | 'sent' | 'no-email' | 'failed';

export const PrintableFeeReceiptModal: React.FC<PrintableFeeReceiptModalProps> = ({ transaction, onClose, autoSend = false }) => {
  useEscape(onClose);
  const { profile, students, sendNotification } = useInstitute();
  const { user } = useAuth();
  const office = canManageInstitute(user?.role); // a parent or a student only prints or saves the receipt
  const [sendState, setSendState] = useState<SendState>('idle');
  const signatory = useSignatoryName(transaction?.issuedBy);
  const autoDone = useRef<string | null>(null);

  // The PDF of this receipt goes to the parent by email. The receipt may not be on the server yet (it is saved a moment after the form): try a few times.
  const sendToParent = async () => {
    if (!transaction) return;
    const st = students.find(s => s.id === transaction.studentId);
    const bal = typeof transaction.balanceAfter === 'number' ? transaction.balanceAfter : Math.max(0, (st ? st.totalFees - st.discount - st.feePaid : 0));
    setSendState('sending');
    try {
      await flushPending(); // (what the form just saved, the receipt and a new parent email, has to be on the server first)
      const pdf = toBase64(receiptPdfBytes(transaction, st, profile.name, bal, { name: signatory, title: profile.signatoryTitle }));
      for (let i = 0; i < 6; i++) {
        try {
          const r = await emailFeeReceipt(transaction.id, pdf);
          setSendState(r.sent ? 'sent' : r.reason === 'no-email' ? 'no-email' : 'failed');
          return;
        } catch (err) {
          if (!/not found/i.test(err instanceof Error ? err.message : '')) throw err;
          await flushPending();
          await new Promise(res => setTimeout(res, 500));
        }
      }
      setSendState('failed');
    } catch {
      setSendState('failed');
    }
  };

  useEffect(() => {
    if (autoSend && office && transaction && autoDone.current !== transaction.id) {
      autoDone.current = transaction.id;
      void sendToParent();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSend, office, transaction?.id]);

  if (!transaction) return null;

  const student = students.find(s => s.id === transaction.studentId);

  const totalCourseFees = student ? student.totalFees : 0;
  const discount = student ? student.discount : 0;
  const netPayable = Math.max(0, totalCourseFees - discount);
  // Receipts issued after this update store the balance at the time of payment.
  // Older receipts fall back to the student's current figures.
  const hasSnapshot = typeof transaction.balanceAfter === 'number';
  const outstandingBalance = hasSnapshot
    ? (transaction.balanceAfter as number)
    : Math.max(0, netPayable - (student ? student.feePaid : transaction.amount));
  const totalPaid = hasSnapshot ? Math.max(0, netPayable - outstandingBalance) : student ? student.feePaid : transaction.amount;

  const handlePrint = () => {
    window.print();
  };

  // When the principal has no email of the parent: the receipt goes to the phone number of the parent on WhatsApp (the message with the details; the PDF can be
  // downloaded here and attached in WhatsApp)
  const handleShareWhatsApp = () => {
    if (!student) return;
    const message = `Official Fee Receipt: ${profile.name}
Receipt No: ${transaction.receiptNo}
Date: ${transaction.date}
Student: ${student.name} (${student.rollNo})
Batch: ${transaction.batchName}
Amount Paid: ${profile.currencySymbol}${transaction.amount.toLocaleString()} via ${transaction.paymentMethod}
Outstanding Balance: ${profile.currencySymbol}${outstandingBalance.toLocaleString()}
Thank you for choosing ${profile.name}.`;
    sendNotification({
      type: 'fee_due',
      channel: 'whatsapp',
      recipientName: student.parentName,
      recipientPhone: student.parentPhone,
      studentName: student.name,
      studentId: student.id,
      content: `Fee Receipt ${transaction.receiptNo} sent for ${profile.currencySymbol}${transaction.amount}`
    });
    openWhatsApp(student.parentPhone, message);
  };

  // the receipt as a PDF file (to keep, or to send by any way)
  const handleDownloadPdf = () => {
    void downloadTablePdf(`Receipt-${transaction.receiptNo}.pdf`, receiptTable(transaction, student, profile.name, outstandingBalance, { name: signatory, title: profile.signatoryTitle }));
  };

  return (
    <Dialog label="Fee receipt" className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto">
      <div className="relative w-full max-w-2xl bg-white border border-slate-200 rounded-xl shadow-2xl overflow-hidden my-8 text-slate-900 print:m-0 print:border-none print:shadow-none print:w-full">
        {/* Top bar (Hidden when printing): the title and Close on the first line, the buttons (small, one line each) under it */}
        <div className="px-4 sm:px-6 py-3 border-b border-slate-200 bg-slate-50 print:hidden">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-emerald-600 font-semibold text-sm flex items-center gap-1.5 whitespace-nowrap">
                <CheckCircle2 className="w-4 h-4" />
                {transaction.status === 'cancelled' ? 'Receipt Cancelled' : 'Receipt Ready'}
              </span>
              <span className="text-slate-300">·</span>
              <span className="text-xs text-slate-500 font-mono truncate">{transaction.receiptNo}</span>
            </div>
            <button aria-label="Close"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {office && transaction.status !== 'cancelled' && (
              <button
                onClick={() => void sendToParent()}
                disabled={sendState === 'sending'}
                title="Email the receipt (PDF) to the parent"
                className="px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg flex items-center gap-1.5 transition-colors disabled:opacity-60"
              >
                {sendState === 'sending' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
                {sendState === 'sent' ? 'Email again' : 'Email PDF'}
              </button>
            )}
            {office && transaction.status !== 'cancelled' && (
              <button
                onClick={handleShareWhatsApp}
                title="Send the receipt to the phone number of the parent on WhatsApp (when the email of the parent is not known)"
                className="px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg flex items-center gap-1.5 transition-colors"
              >
                <WhatsAppIcon className="w-3.5 h-3.5" />
                WhatsApp
              </button>
            )}
            <button
              onClick={handleDownloadPdf}
              className="ui-btn ui-btn-secondary"
            >
              <FileDown className="w-3.5 h-3.5" />
              Download PDF
            </button>
            <button
              onClick={handlePrint}
              className="ui-btn ui-btn-primary"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
          </div>
        </div>

        {office && sendState !== 'idle' && (
          <div
            role="status"
            className={`px-6 py-2.5 text-xs border-b print:hidden ${
              sendState === 'sent' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' : sendState === 'sending' ? 'bg-slate-50 text-slate-600 border-slate-200' : 'bg-amber-50 text-amber-900 border-amber-200'
            }`}
          >
            {sendState === 'sending' && 'Sending the receipt (PDF) to the parent...'}
            {sendState === 'sent' && `The receipt (PDF) was emailed to ${student?.parentEmail || 'the parent'}.`}
            {sendState === 'no-email' && 'This student has no parent email, so no email was sent. Use the WhatsApp button to send the receipt to the phone number of the parent, or download the PDF.'}
            {sendState === 'failed' && 'The email could not be sent (check that email is connected). Use the WhatsApp button, or download the PDF and send it yourself.'}
          </div>
        )}

        {/* Printable Voucher Sheet */}
        <div className="relative p-4 sm:p-8 print:p-6" id="printable-receipt">
          {transaction.status === 'cancelled' && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
              <span className="text-4xl sm:text-7xl print:text-7xl font-black tracking-widest text-rose-600/25 -rotate-24 border-8 border-rose-600/25 px-6 py-2 rounded-xl">
                CANCELLED
              </span>
            </div>
          )}
          {/* Institute Header */}
          <div className="border-b-2 border-slate-900 pb-5 mb-5 flex flex-col sm:flex-row print:flex-row justify-between items-start gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <OrgLogo className="w-8 h-8 rounded-lg" fallbackClass="bg-blue-700 text-white font-bold text-sm" />
                <div>
                  <h1 className="text-xl font-bold tracking-tight text-slate-900 uppercase">
                    {profile.name}
                  </h1>
                  <p className="text-xs text-slate-500 font-medium">{profile.tagline}</p>
                </div>
              </div>
              <p className="text-xs text-slate-500 mt-2 max-w-sm leading-relaxed">
                {profile.address} · Contact: {profile.phone} · Reg: {profile.registrationNo}
              </p>
            </div>

            <div className="sm:text-right print:text-right shrink-0">
              <span className="inline-block px-2.5 py-1 text-xs font-bold uppercase tracking-wider bg-indigo-600 text-white rounded">
                Official Fee Receipt
              </span>
              <p className="text-sm font-mono font-bold text-slate-900 mt-2">{transaction.receiptNo}</p>
              <p className="text-xs text-slate-500 mt-0.5">Date: {transaction.date}</p>
            </div>
          </div>

          {/* Student & Payment Info Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-1.5 sm:gap-6 print:gap-6 p-3 sm:p-4 rounded-lg bg-slate-50 border border-slate-200 mb-6 text-xs break-words">
            <div className="space-y-1.5">
              <div>
                <span className="text-slate-500">Student Name:</span>{' '}
                <span className="font-semibold text-slate-900">{transaction.studentName}</span>
              </div>
              <div>
                <span className="text-slate-500">Roll Number:</span>{' '}
                <span className="font-mono font-semibold text-slate-900">{transaction.studentRollNo}</span>
              </div>
              <div>
                <span className="text-slate-500">Parent / Guardian:</span>{' '}
                <span className="font-medium text-slate-800">{student?.parentName || 'N/A'}</span>
              </div>
              <div>
                <span className="text-slate-500">Parent Phone:</span>{' '}
                <span className="text-slate-800">{student?.parentPhone || 'N/A'}</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div>
                <span className="text-slate-500">Enrolled Batch:</span>{' '}
                <span className="font-medium text-slate-800">{transaction.batchName}</span>
              </div>
              <div>
                <span className="text-slate-500">Payment Mode:</span>{' '}
                <span className="font-semibold text-slate-900">{transaction.paymentMethod}</span>
              </div>
              <div>
                <span className="text-slate-500">Ref / Tx ID:</span>{' '}
                <span className="font-mono text-slate-700">{transaction.referenceNo || 'CASH-COUNTER'}</span>
              </div>
              <div>
                <span className="text-slate-500">Installment Number:</span>{' '}
                <span className="text-slate-800">Term {transaction.installmentNo}</span>
              </div>
            </div>
          </div>

          {/* Ledger Table */}
          <table className="w-full text-xs text-left border border-slate-200 rounded-lg mb-6 overflow-hidden">
            <thead className="bg-slate-100 text-slate-700 uppercase font-semibold">
              <tr>
                <th className="p-2 sm:p-3 print:p-3 border-b border-slate-200">Fee Particulars</th>
                <th className="p-2 sm:p-3 print:p-3 border-b border-slate-200 text-right">Amount ({profile.currencySymbol})</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="p-2 sm:p-3 print:p-3 text-slate-800">
                  Total Prescribed Course Fee (Academic Year {profile.academicYear})
                </td>
                <td className="p-2 sm:p-3 print:p-3 text-right font-mono text-slate-800">
                  {totalCourseFees.toLocaleString()}
                </td>
              </tr>
              {discount > 0 && (
                <tr>
                  <td className="p-2 sm:p-3 print:p-3 text-emerald-700">
                    Less: Merit Scholarship / Concession Applied
                  </td>
                  <td className="p-2 sm:p-3 print:p-3 text-right font-mono text-emerald-700">
                    - {discount.toLocaleString()}
                  </td>
                </tr>
              )}
              <tr className="bg-slate-50/50 font-medium">
                <td className="p-2 sm:p-3 print:p-3 text-slate-900">Net Adjusted Course Fee</td>
                <td className="p-2 sm:p-3 print:p-3 text-right font-mono text-slate-900">
                  {netPayable.toLocaleString()}
                </td>
              </tr>
              <tr className="bg-blue-50/50 font-bold text-blue-900">
                <td className="p-3">Current Payment Received (This Receipt)</td>
                <td className="p-2 sm:p-3 print:p-3 text-right font-mono text-sm">
                  {profile.currencySymbol}{transaction.amount.toLocaleString()}
                </td>
              </tr>
              <tr>
                <td className="p-2 sm:p-3 print:p-3 text-slate-600">Total Cumulative Fees Paid to Date</td>
                <td className="p-2 sm:p-3 print:p-3 text-right font-mono text-slate-700">
                  {profile.currencySymbol}{totalPaid.toLocaleString()}
                </td>
              </tr>
              <tr className="bg-slate-50">
                <td className="p-2 sm:p-3 print:p-3 font-semibold text-slate-900">Outstanding Fee Balance</td>
                <td className="p-2 sm:p-3 print:p-3 text-right font-mono font-bold text-rose-700">
                  {profile.currencySymbol}{outstandingBalance.toLocaleString()}
                </td>
              </tr>
            </tbody>
          </table>

          {transaction.notes && (
            <p className="text-xs text-slate-500 italic mb-6">
              Voucher Notes: {transaction.notes}
            </p>
          )}

          {/* Footer Signature & Seal */}
          <div className="pt-6 sm:pt-8 border-t border-slate-200 flex flex-col sm:flex-row print:flex-row justify-between sm:items-end print:items-end gap-4 text-xs">
            <div className="text-slate-400 space-y-1">
              <div className="flex items-center gap-1.5 text-slate-600 font-medium">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                Computer Generated Digital Audit Receipt
              </div>
              <p>Fees once deposited are subject to institute refund terms & conditions.</p>
              <p>Keep this receipt safe for course material and admit card issuance.</p>
            </div>

            <div className="self-end text-right">
              {/* the signature: the name written as text (no pen is needed) */}
              <TypedSignature name={signatory} title={profile.signatoryTitle || 'Authorized Signatory'} institute={profile.name} />
            </div>
          </div>
        </div>
      </div>
    </Dialog>
  );
};
