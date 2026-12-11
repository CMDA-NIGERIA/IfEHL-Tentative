// Shared HTML builder for certificate emails (regular + CME).
// The message is plain text, so paragraphs are split on blank lines.
import { emailFooterHtml, emailHeaderHtml } from './branding';

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildCertificateEmailHtml(message: string): string {
  const paragraphs = message
    .split(/\n{2,}/)
    .map((block) => escapeHtml(block).replace(/\n/g, '<br />'))
    .filter(Boolean)
    .map((block) => `<p style="margin:0 0 16px 0;">${block}</p>`)
    .join('');

  return `
<div style="font-family:Arial,Helvetica,sans-serif;max-width:600px;margin:0 auto;padding:20px;color:#333;">
  ${emailHeaderHtml}
  <div style="background-color:#ffffff;padding:30px;border:1px solid #e1e1e1;border-radius:0 0 8px 8px;">
    ${paragraphs}
    <p style="margin:0;font-weight:bold;">IfEHL Team</p>
  </div>
  ${emailFooterHtml}
</div>`.trim();
}
