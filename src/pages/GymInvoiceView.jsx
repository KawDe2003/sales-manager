import React, { useMemo, useEffect, useState } from 'react';
import { useSearchParams, useParams } from 'react-router-dom';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { FileDown } from 'lucide-react';

export default function GymInvoiceView() {
  const [params] = useSearchParams();
  const { code } = useParams();

  const data = useMemo(() => {
    let stored = null;
    if (code) {
      try {
        const map = JSON.parse(localStorage.getItem('gym_short_invoices') || '{}');
        stored = map[code] || null;
      } catch {
        stored = null;
      }
    }
    const gym = stored?.gym || params.get('gym') || 'Gym Customer';
    const id = stored?.id || params.get('id') || '1';
    const addr = stored?.addr || params.get('addr') || 'N/A';
    const phone = stored?.phone || params.get('phone') || 'N/A';
    const members = Number(stored?.members ?? params.get('members') ?? 0);
    const trainers = Number(stored?.trainers ?? params.get('trainers') ?? 0);
    const rate = Number(stored?.rate ?? params.get('rate') ?? 100);
    const cycle = (stored?.cycle || params.get('cycle')) === 'monthly' ? 'monthly' : 'annual';
    const months = cycle === 'annual' ? 12 : 1;
    const inv = stored?.inv || params.get('inv') || `INV-GYM-${id}`;
    const membersTotal = members * rate * months;
    const trainersTotal = trainers * rate * months;
    const total = membersTotal + trainersTotal;
    return { gym, id, addr, phone, members, trainers, rate, cycle, months, inv, membersTotal, trainersTotal, total };
  }, [params, code]);

  const [pdfUrl, setPdfUrl] = useState('');

  const buildPdfDoc = () => {
    let cfg = {};
    try {
      cfg = JSON.parse(localStorage.getItem('gym_sms_config') || '{}');
    } catch {}
    const companyName = cfg.companyName || 'Seynex Technology';
    const companyAddress = cfg.companyAddress || 'No 680/1B, Sapugaskanda Road, Kelaniya';
    const companyEmail = cfg.companyEmail || 'seynextech@gmail.com';
    const companyPhone = cfg.companyPhone || '0728408880';
    const bankDetails = cfg.bankDetails || 'Bank: Sampath Bank PLC | Branch: Ratmalana Branch | A/C Name: B M A P K DE SILVA | Account No: 1018 5281 9432';

    const doc = new jsPDF();
    // Brand Box
    doc.setFillColor(15, 23, 42);
    doc.rect(14, 14, 24, 24, 'F');
    doc.setTextColor(250, 204, 21);
    doc.setFontSize(10);
    doc.setFont(undefined, 'bold');
    doc.text('Seynex', 26, 28, { align: 'center' });

    // Company Info
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(14);
    doc.text(companyName, 44, 20);
    doc.setFont(undefined, 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(companyAddress, 44, 26);
    doc.text(`Email: ${companyEmail} | Phone: ${companyPhone}`, 44, 32);

    // Right Invoice Title
    doc.setTextColor(15, 23, 42);
    doc.setFont(undefined, 'bold');
    doc.setFontSize(20);
    doc.text('INVOICE', 196, 22, { align: 'right' });
    doc.setFontSize(9);
    doc.text(`Invoice #: ${data.inv}`, 196, 29, { align: 'right' });
    doc.setFont(undefined, 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(`Date: ${new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' })}`, 196, 35, { align: 'right' });

    // Divider
    doc.setDrawColor(226, 232, 240);
    doc.line(14, 43, 196, 43);

    // Bill To Box
    doc.setFillColor(248, 250, 252);
    doc.rect(14, 49, 95, 26, 'F');
    doc.setDrawColor(226, 232, 240);
    doc.rect(14, 49, 95, 26, 'S');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('BILL TO:', 18, 55);
    doc.setFontSize(10);
    doc.setFont(undefined, 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(data.gym, 18, 61);
    doc.setFont(undefined, 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`ID: #${data.id} • ${data.addr}`, 18, 67);
    doc.text(`Tel: ${data.phone}`, 18, 72);

    autoTable(doc, {
      startY: 84,
      head: [['#', 'Item / Deliverable', 'Description', 'Unit Price', 'Qty', 'Line Total']],
      body: [
        [
          '1',
          'Active Gym Members',
          `Non-Expired • ${data.cycle === 'annual' ? 'Annual (12 Mo)' : 'Monthly (1 Mo)'}`,
          `LKR ${(data.rate * data.months).toLocaleString()}`,
          String(data.members),
          `LKR ${data.membersTotal.toLocaleString()}`,
        ],
        [
          '2',
          'Active Gym Trainers',
          `Non-Pending • ${data.cycle === 'annual' ? 'Annual (12 Mo)' : 'Monthly (1 Mo)'}`,
          `LKR ${(data.rate * data.months).toLocaleString()}`,
          String(data.trainers),
          `LKR ${data.trainersTotal.toLocaleString()}`,
        ],
      ],
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 8.5 },
      bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
      columnStyles: {
        0: { cellWidth: 10, halign: 'center' },
        3: { halign: 'right' },
        4: { halign: 'center' },
        5: { halign: 'right', fontStyle: 'bold' },
      },
    });

    const finalY = doc.lastAutoTable?.finalY || 130;
    doc.setFontSize(9.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Subtotal:', 150, finalY + 12, { align: 'right' });
    doc.setTextColor(15, 23, 42);
    doc.text(`LKR ${data.total.toLocaleString()}`, 196, finalY + 12, { align: 'right' });

    doc.setFont(undefined, 'bold');
    doc.setFontSize(12);
    doc.text('Total Invoice:', 150, finalY + 21, { align: 'right' });
    doc.text(`LKR ${data.total.toLocaleString()}`, 196, finalY + 21, { align: 'right' });

    // Payment Bank Details
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text('PAYMENT BANK DETAILS:', 14, finalY + 38);
    doc.setFont(undefined, 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text(bankDetails, 14, finalY + 44, { maxWidth: 182 });

    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(`${companyName} • Thank you for your business!`, 14, 285);
    return doc;
  };

  useEffect(() => {
    const doc = buildPdfDoc();
    const url = doc.output('bloburl');
    setPdfUrl(url);
    doc.save(`${data.inv}_${data.gym.replace(/\s+/g, '_')}.pdf`);
  }, [data]);

  const handleDownloadPdf = () => {
    const doc = buildPdfDoc();
    doc.save(`${data.inv}_${data.gym.replace(/\s+/g, '_')}.pdf`);
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: '#0f172a', color: '#f8fafc' }}>
      <div style={{ padding: '12px 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(148,163,184,0.2)' }}>
        <div style={{ fontWeight: 700, fontSize: '15px' }}>
          {data.gym} — Invoice #{data.inv}
        </div>
        <button
          type="button"
          onClick={handleDownloadPdf}
          className="btn btn-primary"
          style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 14px', borderRadius: '8px', cursor: 'pointer', fontSize: '13px' }}
        >
          <FileDown size={15} />
          Download PDF
        </button>
      </div>
      {pdfUrl && (
        <iframe
          src={pdfUrl}
          title="Invoice PDF"
          style={{ flex: 1, width: '100%', minHeight: 'calc(100vh - 56px)', border: 'none' }}
        />
      )}
    </div>
  );
}
