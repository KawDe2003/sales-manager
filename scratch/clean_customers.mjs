import fs from 'fs';

let s = fs.readFileSync('src/pages/Customers.jsx', 'utf8');
s = s.replace(/[ \t]*const handleImportInvoiceCustomers = \(\) => \{[\s\S]*?\n[ \t]*\};\r?\n\r?\n/g, '');
s = s.replace(/[ \t]*<button[^>]*onClick=\{handleImportInvoiceCustomers\}[\s\S]*?<\/button>\r?\n/g, '');
s = s.replace(/[ \t]*<button[\s\S]*?onClick=\{handleImportInvoiceCustomers\}[\s\S]*?<\/button>\r?\n/g, '');
fs.writeFileSync('src/pages/Customers.jsx', s);
console.log('Remaining refs:', (s.match(/handleImportInvoiceCustomers/g) || []).length);
