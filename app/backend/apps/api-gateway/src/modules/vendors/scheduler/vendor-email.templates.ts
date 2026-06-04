function baseLayout(title: string, body: string): string {
  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
  <style>
    body { font-family: Arial, sans-serif; background: #f5f5f5; margin: 0; padding: 0; }
    .wrapper { max-width: 600px; margin: 32px auto; background: #ffffff; border-radius: 8px;
               overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,.08); }
    .header  { background: #1a56db; padding: 28px 32px; }
    .header h1 { color: #ffffff; margin: 0; font-size: 20px; font-weight: 700; }
    .body    { padding: 32px; color: #374151; line-height: 1.6; }
    .body h2 { margin-top: 0; font-size: 18px; color: #111827; }
    .highlight { background: #fef3c7; border-left: 4px solid #f59e0b;
                 padding: 12px 16px; border-radius: 4px; margin: 20px 0; }
    .expired-highlight { background: #fee2e2; border-left: 4px solid #ef4444;
                         padding: 12px 16px; border-radius: 4px; margin: 20px 0; }
    .detail-table { width: 100%; border-collapse: collapse; margin: 20px 0; }
    .detail-table td { padding: 8px 12px; border-bottom: 1px solid #e5e7eb; font-size: 14px; }
    .detail-table td:first-child { color: #6b7280; width: 40%; }
    .footer  { background: #f9fafb; padding: 20px 32px; font-size: 12px; color: #9ca3af;
                border-top: 1px solid #e5e7eb; }
  </style>
</head>
<body>
  <div class="wrapper">
    <div class="header"><h1>Travel ERP — Vendor Notifications</h1></div>
    <div class="body">${body}</div>
    <div class="footer">
      This is an automated message from Travel ERP. Please do not reply to this email.
    </div>
  </div>
</body>
</html>
  `.trim();
}

// ── 1. Contract Expiring Soon (2 days before) ─────────────────────────────────

export function contractExpiringSoonHtml(params: {
  vendorName: string;
  vendorCode: string;
  contractEnd: string;   // formatted date string
}): string {
  const body = `
    <h2>⚠️ Vendor Contract Expiring Soon</h2>
    <div class="highlight">
      The contract for <strong>${params.vendorName}</strong> is expiring in
      <strong>2 days</strong>. Please take action to renew or review it.
    </div>
    <table class="detail-table">
      <tr><td>Vendor Name</td><td><strong>${params.vendorName}</strong></td></tr>
      <tr><td>Vendor Code</td><td>${params.vendorCode}</td></tr>
      <tr><td>Contract Expiry Date</td><td><strong>${params.contractEnd}</strong></td></tr>
    </table>
    <p>Please log in to the Vendor Management portal to renew the contract or contact the vendor directly.</p>
  `;
  return baseLayout(`Contract Expiring Soon – ${params.vendorName}`, body);
}

export function contractExpiringSoonText(params: {
  vendorName: string;
  vendorCode: string;
  contractEnd: string;
}): string {
  return [
    `VENDOR CONTRACT EXPIRING SOON`,
    ``,
    `Vendor: ${params.vendorName} (${params.vendorCode})`,
    `Contract Expiry: ${params.contractEnd}`,
    ``,
    `This contract expires in 2 days. Please log in to Travel ERP to take action.`,
  ].join('\n');
}

// ── 2. Contract Expired (on expiry date) ──────────────────────────────────────

export function contractExpiredHtml(params: {
  vendorName: string;
  vendorCode: string;
  contractEnd: string;
}): string {
  const body = `
    <h2>🔴 Vendor Contract Has Expired</h2>
    <div class="expired-highlight">
      The contract for <strong>${params.vendorName}</strong> has
      <strong>expired today</strong> (${params.contractEnd}).
      Continued operations with this vendor may require a renewed agreement.
    </div>
    <table class="detail-table">
      <tr><td>Vendor Name</td><td><strong>${params.vendorName}</strong></td></tr>
      <tr><td>Vendor Code</td><td>${params.vendorCode}</td></tr>
      <tr><td>Expiry Date</td><td><strong>${params.contractEnd}</strong></td></tr>
    </table>
    <p>Please log in to Travel ERP to renew the contract, deactivate the vendor, or update the contract dates.</p>
  `;
  return baseLayout(`Contract Expired – ${params.vendorName}`, body);
}

export function contractExpiredText(params: {
  vendorName: string;
  vendorCode: string;
  contractEnd: string;
}): string {
  return [
    `VENDOR CONTRACT EXPIRED`,
    ``,
    `Vendor: ${params.vendorName} (${params.vendorCode})`,
    `Expiry Date: ${params.contractEnd}`,
    ``,
    `Your contract with this vendor has expired as of today. Please log in to Travel ERP to take action.`,
  ].join('\n');
}