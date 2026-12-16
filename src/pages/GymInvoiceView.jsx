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
    const doc = new jsPDF();
    doc.setFillColor(30, 35, 48);
    doc.rect(0, 0, 210, 34, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(20);
    doc.text('Seynex Enterprises', 14, 16);
    doc.setFontSize(10);
    doc.text('Gym Management System — Subscription Invoice', 14, 24);
    doc.setFontSize(18);
    doc.text('INVOICE', 196, 18, { align: 'right' });

    doc.setTextColor(30, 35, 48);
    doc.setFontSize(10);
    doc.setFont(undefined, 'bold');
    doc.text('BILL TO:', 14, 46);
    doc.setFont(undefined, 'normal');
    doc.text(data.gym, 14, 52);
    doc.text(`Gym ID: #${data.id}`, 14, 58);
    doc.text(`Address: ${data.addr}`, 14, 64);
    doc.text(`Phone: ${data.phone}`, 14, 70);

    doc.setFont(undefined, 'bold');
    doc.text(`Invoice #: ${data.inv}`, 196, 46, { align: 'right' });
    doc.setFont(undefined, 'normal');
    doc.text(`Period: ${data.cycle === 'annual' ? 'Annual (12 Months)' : 'Monthly (1 Month)'}`, 196, 52, { align: 'right' });

    autoTable(doc, {
      startY: 78,
      head: [['Description', 'Count', 'Monthly Rate', 'Months', 'Amount (LKR)']],
      body: [
        ['Active Gym Members (Non-Expired)', String(data.members), `Rs. ${data.rate.toLocaleString()}`, String(data.months), `Rs. ${data.membersTotal.toLocaleString()}`],
        ['Active Gym Trainers (Non-Pending)', String(data.trainers), `Rs. ${data.rate.toLocaleString()}`, String(data.months), `Rs. ${data.trainersTotal.toLocaleString()}`],
      ],
      foot: [['TOTAL DUE', `${data.members + data.trainers} Users`, '', `${data.months} ${data.months === 1 ? 'Month' : 'Months'}`, `Rs. ${data.total.toLocaleString()}`]],
      headStyles: { fillColor: [30, 35, 48], textColor: [255, 255, 255], fontSize: 9 },
      footStyles: { fillColor: [239, 246, 255], textColor: [30, 58, 138], fontStyle: 'bold', fontSize: 10 },
    });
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
