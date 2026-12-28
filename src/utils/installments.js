/**
 * Computes FIFO payment status ('Paid' | 'Partially Paid' | 'Overdue' | 'Pending')
 * for every row of an invoice's installment schedule.
 */
export function computeInstallmentStatus(invoice, payments = []) {
  const plan = invoice?.installmentPlan;
  const rawRows = Array.isArray(plan?.installments)
    ? plan.installments
    : Array.isArray(plan?.schedule)
      ? plan.schedule
      : Array.isArray(plan?.schedule?.installments)
        ? plan.schedule.installments
        : [];
  if (!plan?.enabled || rawRows.length === 0) {
    return { rows: [], paidCount: 0, totalCount: 0, nextDue: null, totalRemaining: 0 };
  }

  const invoiceTotal = Number(invoice?.amount || invoice?.totalAmount || 0);
  const allPaidForInv = (payments || [])
    .filter(p => String(p.documentId) === String(invoice.id))
    .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

  // If plan was built on a remainingBase (partially paid invoice), only payments
  // exceeding what had already been paid when the plan started apply to the schedule.
  const prePlanPaid = plan.remainingBase != null
    ? Math.max(0, invoiceTotal - (Number(plan.remainingBase) || 0))
    : Math.max(0, Number(plan.downPayment) || 0);

  let pool = Math.max(0, allPaidForInv - prePlanPaid);
  if (invoice?.status === 'Paid') {
    pool = Infinity;
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  let paidCount = 0;
  let nextDue = null;
  let totalRemaining = 0;

  const rows = rawRows.map((row, idx) => {
    const dueAmt = Math.max(0, Number(row.amount) || 0);
    const dueDateStr = row.dueDate || row.date || '';
    const dueDateObj = dueDateStr ? new Date(dueDateStr) : null;
    if (dueDateObj) dueDateObj.setHours(0, 0, 0, 0);

    const applied = pool === Infinity ? dueAmt : Math.min(dueAmt, pool);
    if (pool !== Infinity) pool = Math.max(0, pool - applied);

    const remainingAmount = Math.max(0, dueAmt - applied);
    let status = 'Pending';
    if (remainingAmount === 0 && dueAmt > 0) {
      status = 'Paid';
      paidCount += 1;
    } else if (applied > 0) {
      status = 'Partially Paid';
    } else if (dueDateObj && !isNaN(dueDateObj.getTime()) && dueDateObj < today) {
      status = 'Overdue';
    }

    totalRemaining += remainingAmount;
    if (!nextDue && status !== 'Paid') {
      nextDue = { installmentNo: idx + 1, dueDate: dueDateStr, remainingAmount, status };
    }

    return {
      ...row,
      installmentNo: idx + 1,
      dueDate: dueDateStr,
      amount: dueAmt,
      paidAmount: applied,
      remainingAmount,
      status
    };
  });

  return {
    rows,
    paidCount,
    totalCount: rows.length,
    nextDue,
    totalRemaining
  };
}

export function getInstallmentStatusColor(status) {
  if (status === 'Paid') return '#10b981';
  if (status === 'Partially Paid') return '#0284c7';
  if (status === 'Overdue') return '#ef4444';
  return '#64748b';
}
