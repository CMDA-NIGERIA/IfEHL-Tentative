'use server';

import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { put } from '@vercel/blob';
import { neon } from '@neondatabase/serverless';
import { Resend } from 'resend';
import Papa from 'papaparse';
import * as XLSX from 'xlsx';

const resend = new Resend(process.env.RESEND_API_KEY);

// Personalization areas on the certificate template (A4 landscape 841.89 x 595.28)
const NAME_AREA = { x: 110, y: 290, width: 390, height: 48, fontSize: 42, baselineY: 300 };
// Sample certificate number "IBC260401" measures 57x12 at x=722, baseline y=29.
const NUMBER_AREA = { x: 722, y: 29, width: 57, height: 12, fontSize: 11.04, baselineY: 28.92 };

/**
 * Generate a personalized certificate PDF from the template.
 */
export async function generateCertificatePdf(
  templateBytes: Uint8Array,
  fullName: string,
  certificateNumber?: string
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.load(templateBytes);
  pdfDoc.registerFontkit(fontkit);

  // Load Palatino Italic font
  const fontBytes = await loadFontBytes();
  const palatinoItalic = await pdfDoc.embedFont(fontBytes, { subset: true });

  const page = pdfDoc.getPage(0);

  // Cover the placeholder name with white
  page.drawRectangle({
    x: NAME_AREA.x,
    y: NAME_AREA.y,
    width: NAME_AREA.width,
    height: NAME_AREA.height,
    color: rgb(1, 1, 1),
  });

  // Center the new name
  const textWidth = palatinoItalic.widthOfTextAtSize(fullName, NAME_AREA.fontSize);
  const centerX = NAME_AREA.x + (NAME_AREA.width - textWidth) / 2;

  page.drawText(fullName, {
    x: Math.max(NAME_AREA.x + 4, centerX),
    y: NAME_AREA.baselineY,
    size: NAME_AREA.fontSize,
    font: palatinoItalic,
    color: rgb(0, 0, 0),
  });

  // Cover the sample certificate number and draw the participant's unique number.
  const numberText = (certificateNumber || '').trim();
  if (numberText) {
    page.drawRectangle({
      x: NUMBER_AREA.x - 18,
      y: NUMBER_AREA.y - 12,
      width: NUMBER_AREA.width + 40,
      height: NUMBER_AREA.height + 24,
      color: rgb(1, 1, 1),
    });

    const numberWidth = palatinoItalic.widthOfTextAtSize(numberText, NUMBER_AREA.fontSize);
    page.drawText(numberText, {
      x: Math.max(NUMBER_AREA.x - 18, NUMBER_AREA.x + NUMBER_AREA.width - numberWidth),
      y: NUMBER_AREA.baselineY,
      size: NUMBER_AREA.fontSize,
      font: palatinoItalic,
      color: rgb(0, 0, 0),
    });
  }

  return pdfDoc.save();
}

async function loadFontBytes(): Promise<Uint8Array> {
  // Font stored in public/fonts/palai.ttf — read from filesystem (works in Vercel serverless)
  const fs = await import('fs');
  const path = await import('path');
  const fontPath = path.join(process.cwd(), 'public', 'fonts', 'palai.ttf');
  return new Uint8Array(fs.readFileSync(fontPath));
}

function certificateFileName(fullName: string, certificateNumber?: string): string {
  const safeName = fullName.replace(/[^a-zA-Z0-9]/g, '-');
  const safeNumber = (certificateNumber || '').replace(/[^a-zA-Z0-9]/g, '-');
  return `IfEHL-Certificate-${safeName}${safeNumber ? `-${safeNumber}` : ''}.pdf`;
}

/**
 * Upload certificate template PDF to Vercel Blob and save reference.
 */
export async function uploadCertificateTemplate(formData: FormData) {
  try {
    const file = formData.get('template') as File;
    if (!file || file.size === 0) return { success: false, message: 'No file uploaded' };

    const blob = await put(`certificates/template-${Date.now()}.pdf`, file, {
      access: 'public',
      contentType: 'application/pdf',
    });

    const sql = neon(process.env.DATABASE_URL!);
    await sql`
      INSERT INTO certificate_templates (name, blob_url, file_name)
      VALUES (${file.name}, ${blob.url}, ${file.name})
    `;

    return { success: true, blobUrl: blob.url, fileName: file.name };
  } catch (error) {
    console.error('Error uploading certificate template:', error);
    return { success: false, message: 'Failed to upload template' };
  }
}

/**
 * Fetch the active certificate template (most recent).
 */
export async function getCertificateTemplate() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const result = await sql`
      SELECT id, name, blob_url, file_name, uploaded_at
      FROM certificate_templates
      ORDER BY id DESC
      LIMIT 1
    `;
    return result[0] || null;
  } catch (error) {
    console.error('Error fetching certificate template:', error);
    return null;
  }
}

/**
 * Download template PDF bytes from Blob.
 */
async function downloadTemplate(blobUrl: string): Promise<Uint8Array> {
  const response = await fetch(blobUrl);
  if (!response.ok) throw new Error('Failed to download certificate template');
  return new Uint8Array(await response.arrayBuffer());
}

type RecipientRow = { full_name: string; email: string; certificate_number: string };

function normalizeHeader(header: string): string {
  return header
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function findColumn(headers: string[], names: string[]): string | undefined {
  return headers.find((header) => names.includes(header));
}

function normalizeRecipientRows(rawRows: Array<Record<string, unknown>>): RecipientRow[] {
  if (rawRows.length === 0) return [];

  const headers = Object.keys(rawRows[0]);
  const nameColumn = findColumn(headers, ['full_name', 'fullname', 'name', 'participant_name']);
  const emailColumn = findColumn(headers, ['email', 'email_address', 'emailaddress']);
  const numberColumn = findColumn(headers, [
    'certificate_number',
    'certificatenumber',
    'certificate_no',
    'cert_no',
    'cert_number',
    'number',
  ]);

  if (!nameColumn || !emailColumn || !numberColumn) return [];

  return rawRows
    .map((row) => ({
      full_name: String(row[nameColumn] ?? '').trim(),
      email: String(row[emailColumn] ?? '').trim().toLowerCase(),
      certificate_number: String(row[numberColumn] ?? '').trim(),
    }))
    .filter(
      (row) =>
        row.full_name &&
        row.certificate_number &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)
    );
}

async function parseRecipientFile(file: File): Promise<RecipientRow[]> {
  const fileName = file.name.toLowerCase();

  if (fileName.endsWith('.csv') || fileName.endsWith('.txt')) {
    const parsed = Papa.parse<Record<string, unknown>>(await file.text(), {
      header: true,
      skipEmptyLines: true,
      transformHeader: normalizeHeader,
    });
    return normalizeRecipientRows(parsed.data);
  }

  if (fileName.endsWith('.xlsx') || fileName.endsWith('.xls')) {
    const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
    if (rows.length < 2) return [];

    const headers = (rows[0] as unknown[]).map((header) => normalizeHeader(String(header ?? '')));
    const rawRows = rows.slice(1).map((values) => {
      const row: Record<string, unknown> = {};
      headers.forEach((header, index) => {
        if (header) row[header] = values[index];
      });
      return row;
    });
    return normalizeRecipientRows(rawRows);
  }

  throw new Error('Unsupported file type');
}

/**
 * Upload a CSV/Excel participant list. Expects full_name, email and certificate_number columns.
 * When replaceExisting is set, current recipients are removed only after the new file
 * has been parsed and validated, so a bad file cannot wipe the list.
 */
export async function uploadCertificateRecipients(formData: FormData) {
  try {
    const file = formData.get('recipients') as File;
    if (!file || file.size === 0) return { success: false, message: 'No file uploaded' };
    const replaceExisting = formData.get('replaceExisting') === 'true';

    const rows = await parseRecipientFile(file);
    if (rows.length === 0) {
      return {
        success: false,
        message: 'No valid recipients found. Use full_name, email and certificate_number columns.',
      };
    }

    const seenNumbers = new Set<string>();
    const duplicates: string[] = [];
    for (const row of rows) {
      if (seenNumbers.has(row.certificate_number)) duplicates.push(row.certificate_number);
      else seenNumbers.add(row.certificate_number);
    }
    if (duplicates.length > 0) {
      return {
        success: false,
        message: `Duplicate certificate numbers: ${duplicates.slice(0, 5).join(', ')}`,
      };
    }

    const sql = neon(process.env.DATABASE_URL!);
    const template = await getCertificateTemplate();

    if (!replaceExisting) {
      for (const row of rows) {
        const existing = await sql`
          SELECT id FROM certificate_recipients WHERE certificate_number = ${row.certificate_number} LIMIT 1
        `;
        if (existing.length > 0) {
          return {
            success: false,
            message: `Certificate number ${row.certificate_number} already exists`,
          };
        }
      }
    } else {
      await sql`DELETE FROM certificate_recipients`;
    }

    let inserted = 0;
    for (const row of rows) {
      await sql`
        INSERT INTO certificate_recipients (full_name, email, certificate_number, template_id)
        VALUES (${row.full_name}, ${row.email}, ${row.certificate_number}, ${template?.id ?? null})
      `;
      inserted++;
    }

    return { success: true, inserted, message: `${inserted} recipient${inserted === 1 ? '' : 's'} added` };
  } catch (error) {
    console.error('Error uploading recipients:', error);
    return { success: false, message: error instanceof Error ? error.message : 'Failed to parse recipients' };
  }
}

/**
 * List all certificate recipients with status.
 */
export async function getCertificateRecipients() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const result = await sql`
      SELECT id, full_name, email, certificate_number, certificate_sent, sent_at, error_message, created_at
      FROM certificate_recipients
      ORDER BY id DESC
    `;
    return JSON.parse(JSON.stringify(result));
  } catch (error) {
    console.error('Error fetching recipients:', error);
    return [];
  }
}

/**
 * Get certificate email settings.
 */
export async function getCertificateSettings() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const result = await sql`SELECT email_subject, email_message FROM certificate_settings WHERE id = 1`;
    return result[0] || { email_subject: '', email_message: '' };
  } catch (error) {
    console.error('Error fetching certificate settings:', error);
    return { email_subject: '', email_message: '' };
  }
}

/**
 * Update certificate email settings.
 */
export async function updateCertificateSettings(subject: string, message: string) {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    await sql`
      UPDATE certificate_settings SET email_subject = ${subject}, email_message = ${message}, updated_at = NOW()
      WHERE id = 1
    `;
    return { success: true };
  } catch (error) {
    console.error('Error updating certificate settings:', error);
    return { success: false };
  }
}

/**
 * Clear all recipients (before a new upload).
 */
export async function clearCertificateRecipients() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    await sql`DELETE FROM certificate_recipients`;
    return { success: true };
  } catch (error) {
    console.error('Error clearing recipients:', error);
    return { success: false };
  }
}

/**
 * Delete a single recipient.
 */
export async function deleteCertificateRecipient(id: number) {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    await sql`DELETE FROM certificate_recipients WHERE id = ${id}`;
    return { success: true };
  } catch (error) {
    console.error('Error deleting recipient:', error);
    return { success: false };
  }
}

/**
 * Generate and send a single certificate email.
 */
export async function sendCertificateEmail(recipientId: number) {
  try {
    const sql = neon(process.env.DATABASE_URL!);

    const recipients = await sql`
      SELECT id, full_name, email, certificate_number, certificate_sent FROM certificate_recipients WHERE id = ${recipientId}
    `;
    const recipient = recipients[0];
    if (!recipient) return { success: false, message: 'Recipient not found' };

    if (recipient.certificate_sent) return { success: false, message: 'Certificate already sent' };

    const template = await getCertificateTemplate();
    if (!template) return { success: false, message: 'No certificate template uploaded' };

    const settings = await getCertificateSettings();
    const templateBytes = await downloadTemplate(template.blob_url);
    const pdfBytes = await generateCertificatePdf(templateBytes, recipient.full_name, recipient.certificate_number);

    const firstName = recipient.full_name.split(' ')[0];
    const personalMessage = (settings.email_message || '').replace(/\{\{name\}\}/g, firstName);
    const subject = settings.email_subject || 'Your IfEHL Certificate of Participation';

    // Resend attachment format: base64 content
    const base64 = Buffer.from(pdfBytes).toString('base64');
    const fileName = certificateFileName(recipient.full_name, recipient.certificate_number);

    const result = await resend.emails.send({
      from: `IfEHL <${process.env.RESEND_FROM_EMAIL}>`,
      to: [recipient.email],
      subject,
      text: personalMessage,
      attachments: [{ filename: fileName, content: base64, contentType: 'application/pdf' }],
    });

    if (result.error) throw result.error;

    await sql`
      UPDATE certificate_recipients
      SET certificate_sent = TRUE, sent_at = NOW(), error_message = NULL
      WHERE id = ${recipientId}
    `;

    return { success: true, message: `Certificate sent to ${recipient.email}` };
  } catch (error: any) {
    console.error('Error sending certificate email:', error);
    const sql = neon(process.env.DATABASE_URL!);
    await sql`
      UPDATE certificate_recipients SET error_message = ${error.message || String(error)} WHERE id = ${recipientId}
    `.catch(() => {});
    return { success: false, message: error.message || 'Failed to send certificate' };
  }
}

/**
 * Send certificates to all unsent recipients (bulk).
 */
export async function sendAllCertificates() {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const unsent = await sql`SELECT id FROM certificate_recipients WHERE certificate_sent = FALSE`;

    let sent = 0;
    let failed = 0;
    for (const row of unsent) {
      const result = await sendCertificateEmail(row.id);
      if (result.success) sent++; else failed++;
    }

    return { success: true, sent, failed, message: `Sent ${sent}, failed ${failed}` };
  } catch (error) {
    console.error('Error sending all certificates:', error);
    return { success: false, message: 'Bulk send failed' };
  }
}

/**
 * Generate a certificate for preview and return it as base64.
 */
export async function downloadCertificate(recipientId: number) {
  try {
    const sql = neon(process.env.DATABASE_URL!);
    const recipient = (
      await sql`SELECT full_name, certificate_number FROM certificate_recipients WHERE id = ${recipientId}`
    )[0];
    if (!recipient) return null;

    const template = await getCertificateTemplate();
    if (!template) return null;

    const templateBytes = await downloadTemplate(template.blob_url);
    const pdfBytes = await generateCertificatePdf(templateBytes, recipient.full_name, recipient.certificate_number);

    return {
      fileName: certificateFileName(recipient.full_name, recipient.certificate_number),
      base64: Buffer.from(pdfBytes).toString('base64'),
    };
  } catch (error) {
    console.error('Error generating certificate:', error);
    return null;
  }
}
