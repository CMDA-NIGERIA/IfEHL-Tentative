'use server';

import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { put } from '@vercel/blob';
import { neon } from '@neondatabase/serverless';
import { Resend } from 'resend';
import { parseRecipientFile } from './certificate-parse';
import { buildCertificateEmailHtml } from './emails/certificate-email';

const resend = new Resend(process.env.RESEND_API_KEY);

// Measured from public/CME CERTIFICATES SAMPLE.pdf (US Letter portrait 612x792).
// The sample name sits centred at x=285.80 with baseline y=651.16 at 10.81pt.
const CME_NAME = { centerX: 285.8, baselineY: 651.16, fontSize: 10.81 };

// White cover over the sample name. Verified against the background artwork:
// this rectangle contains zero dark pixels and sits between the two horizontal
// rules at yFromTop 118..122 and yFromTop 144..146.
const CME_COVER = { x: 185, y: 649, width: 205, height: 18 };

// Keep names inside the clean white band (x180..520 at this y).
const CME_MAX_NAME_WIDTH = 205;

/**
 * Generate a personalised CME certificate. CME certificates show a name only —
 * there is no certificate number.
 */
export async function generateCmeCertificatePdf(
  templateBytes: Uint8Array,
  fullName: string
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(templateBytes);
  pdfDoc.registerFontkit(fontkit);

  const fontBytes = await loadCmeFontBytes();
  const sans = await pdfDoc.embedFont(fontBytes, { subset: true });

  const page = pdfDoc.getPage(0);

  // Hide the sample name printed on the template.
  page.drawRectangle({
    x: CME_COVER.x,
    y: CME_COVER.y,
    width: CME_COVER.width,
    height: CME_COVER.height,
    color: rgb(1, 1, 1),
  });

  const name = fullName.trim();
  let size = CME_NAME.fontSize;
  let width = sans.widthOfTextAtSize(name, size);

  // Shrink unusually long names so they stay on the white band.
  if (width > CME_MAX_NAME_WIDTH) {
    size = Number(((size * CME_MAX_NAME_WIDTH) / width).toFixed(2));
    width = sans.widthOfTextAtSize(name, size);
  }

  page.drawText(name, {
    x: CME_NAME.centerX - width / 2,
    y: CME_NAME.baselineY,
    size,
    font: sans,
    color: rgb(0, 0, 0),
  });

  return pdfDoc.save();
}

async function loadCmeFontBytes(): Promise<Uint8Array> {
  // Embedded base64 font: public/ files are not bundled into Vercel functions.
  const { CME_SANS_BASE64 } = await import('./cme-font');
  return Buffer.from(CME_SANS_BASE64, 'base64');
}

function cmeFileName(fullName: string): string {
  const safeName = fullName.replace(/[^a-zA-Z0-9]/g, '-');
  return `IfEHL-CME-Certificate-${safeName}.pdf`;
}

/**
 * Upload the CME certificate template PDF to Vercel Blob and save the reference.
 */
export async function uploadCmeTemplate(formData: FormData) {
  try {
    const file = formData.get('template') as File;
    if (!file || file.size === 0) return { success: false, message: 'No file uploaded' };

    const blob = await put(`cme-certificates/template-${Date.now()}.pdf`, file, {
      access: 'public',
      contentType: 'application/pdf',
    });

    const sql = neon(process.env.DATABASE_URL!);
    await sql`
      INSERT INTO cme_certificate_templates (name, blob_url, file_name)
      VALUES (${file.name}, ${blob.url}, ${file.name})
    `;

    return { success: true, blobUrl: blob.url, fileName: file.name };
  } catch (error) {
    console.error('Error uploading CME template:', error);
    return { success: false, message: 'Failed to upload template' };
  }
}

/** Fetch the active CME template (most recent). */
export async function getCmeTemplate() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const result = await sql`
      SELECT id, name, blob_url, file_name, uploaded_at
      FROM cme_certificate_templates
      ORDER BY id DESC
      LIMIT 1
    `;
    return result[0] || null;
  } catch (error) {
    console.error('Error fetching CME template:', error);
    return null;
  }
}

async function downloadTemplate(blobUrl: string): Promise<Uint8Array> {
  const response = await fetch(blobUrl);
  if (!response.ok) throw new Error('Failed to download CME certificate template');
  return new Uint8Array(await response.arrayBuffer());
}

/**
 * Upload a CSV/Excel participant list. CME sheets carry name and email only —
 * no certificate number column is required.
 * When replaceExisting is set, current recipients are removed only after the
 * new file has been parsed and validated, so a bad file cannot wipe the list.
 */
export async function uploadCmeRecipients(formData: FormData) {
  try {
    const file = formData.get('recipients') as File;
    if (!file || file.size === 0) return { success: false, message: 'No file uploaded' };
    const replaceExisting = formData.get('replaceExisting') === 'true';

    const rows = await parseRecipientFile(file, { requireCertificateNumber: false });
    if (rows.length === 0) {
      return {
        success: false,
        message: 'No valid recipients found. Use name and email columns.',
      };
    }

    const sql = neon(process.env.DATABASE_URL!);
    const template = await getCmeTemplate();

    if (!replaceExisting) {
      for (const row of rows) {
        const existing = await sql`
          SELECT id FROM cme_certificate_recipients WHERE email = ${row.email} LIMIT 1
        `;
        if (existing.length > 0) {
          return { success: false, message: `Email ${row.email} already exists` };
        }
      }
    } else {
      await sql`DELETE FROM cme_certificate_recipients`;
    }

    let inserted = 0;
    for (const row of rows) {
      await sql`
        INSERT INTO cme_certificate_recipients (full_name, email, template_id)
        VALUES (${row.full_name}, ${row.email}, ${template?.id ?? null})
      `;
      inserted++;
    }

    return { success: true, inserted, message: `${inserted} recipient${inserted === 1 ? '' : 's'} added` };
  } catch (error) {
    console.error('Error uploading CME recipients:', error);
    return { success: false, message: error instanceof Error ? error.message : 'Failed to parse recipients' };
  }
}

/** List all CME recipients with status. */
export async function getCmeRecipients() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const result = await sql`
      SELECT id, full_name, email, certificate_sent, sent_at, error_message, created_at
      FROM cme_certificate_recipients
      ORDER BY id DESC
    `;
    return JSON.parse(JSON.stringify(result));
  } catch (error) {
    console.error('Error fetching CME recipients:', error);
    return [];
  }
}

/** Get CME certificate email settings. */
export async function getCmeSettings() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const result = await sql`SELECT email_subject, email_message FROM cme_certificate_settings WHERE id = 1`;
    return result[0] || { email_subject: '', email_message: '' };
  } catch (error) {
    console.error('Error fetching CME settings:', error);
    return { email_subject: '', email_message: '' };
  }
}

/** Update CME certificate email settings. */
export async function updateCmeSettings(subject: string, message: string) {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    await sql`
      UPDATE cme_certificate_settings
      SET email_subject = ${subject}, email_message = ${message}, updated_at = NOW()
      WHERE id = 1
    `;
    return { success: true };
  } catch (error) {
    console.error('Error updating CME settings:', error);
    return { success: false };
  }
}

/** Delete a single CME recipient. */
export async function deleteCmeRecipient(id: number) {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    await sql`DELETE FROM cme_certificate_recipients WHERE id = ${id}`;
    return { success: true };
  } catch (error) {
    console.error('Error deleting CME recipient:', error);
    return { success: false };
  }
}

/** Generate and send a single CME certificate email. */
export async function sendCmeCertificateEmail(recipientId: number) {
  try {
    const sql = neon(process.env.DATABASE_URL!);

    const recipients = await sql`
      SELECT id, full_name, email, certificate_sent
      FROM cme_certificate_recipients WHERE id = ${recipientId}
    `;
    const recipient = recipients[0];
    if (!recipient) return { success: false, message: 'Recipient not found' };
    if (recipient.certificate_sent) return { success: false, message: 'Certificate already sent' };

    const template = await getCmeTemplate();
    if (!template) return { success: false, message: 'No CME certificate template uploaded' };

    const settings = await getCmeSettings();
    const templateBytes = await downloadTemplate(template.blob_url);
    const pdfBytes = await generateCmeCertificatePdf(templateBytes, recipient.full_name);

    const firstName = recipient.full_name.split(' ')[0];
    const personalMessage = (settings.email_message || '').replace(/\{\{name\}\}/g, firstName);
    const subject = settings.email_subject || 'Your IfEHL CME Certificate';

    const base64 = Buffer.from(pdfBytes).toString('base64');
    const fileName = cmeFileName(recipient.full_name);

    const result = await resend.emails.send({
      from: `IfEHL <${process.env.RESEND_FROM_EMAIL}>`,
      to: [recipient.email],
      subject,
      text: personalMessage,
      html: buildCertificateEmailHtml(personalMessage),
      attachments: [{ filename: fileName, content: base64, contentType: 'application/pdf' }],
    });

    if (result.error) throw result.error;

    await sql`
      UPDATE cme_certificate_recipients
      SET certificate_sent = TRUE, sent_at = NOW(), error_message = NULL
      WHERE id = ${recipientId}
    `;

    return { success: true, message: `Certificate sent to ${recipient.email}` };
  } catch (error: any) {
    console.error('Error sending CME certificate email:', error);
    const sql = neon(process.env.DATABASE_URL!);
    await sql`
      UPDATE cme_certificate_recipients SET error_message = ${error.message || String(error)} WHERE id = ${recipientId}
    `.catch(() => {});
    return { success: false, message: error.message || 'Failed to send certificate' };
  }
}

/** Send CME certificates to all unsent recipients (bulk). */
export async function sendAllCmeCertificates() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const unsent = await sql`SELECT id FROM cme_certificate_recipients WHERE certificate_sent = FALSE`;

    let sent = 0;
    let failed = 0;
    for (const row of unsent) {
      const result = await sendCmeCertificateEmail(row.id);
      if (result.success) sent++;
      else failed++;
    }

    return { success: true, sent, failed, message: `Sent ${sent}, failed ${failed}` };
  } catch (error) {
    console.error('Error sending all CME certificates:', error);
    return { success: false, message: 'Bulk send failed' };
  }
}

/** Generate a CME certificate for preview and return it as base64. */
export async function downloadCmeCertificate(recipientId: number) {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const recipient = (
      await sql`SELECT full_name FROM cme_certificate_recipients WHERE id = ${recipientId}`
    )[0];
    if (!recipient) return null;

    const template = await getCmeTemplate();
    if (!template) return null;

    const templateBytes = await downloadTemplate(template.blob_url);
    const pdfBytes = await generateCmeCertificatePdf(templateBytes, recipient.full_name);

    return {
      fileName: cmeFileName(recipient.full_name),
      base64: Buffer.from(pdfBytes).toString('base64'),
    };
  } catch (error) {
    console.error('Error generating CME certificate:', error);
    return null;
  }
}
