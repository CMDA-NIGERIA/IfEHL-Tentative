import Papa from 'papaparse';
import * as XLSX from 'xlsx';

export type RecipientRow = { full_name: string; email: string; certificate_number: string };

// Exact header matches, most specific first.
const NAME_COLUMNS = ['full_name', 'fullname', 'name', 'participant_name', 'student_name', 'attendee_name'];
const EMAIL_COLUMNS = ['email', 'email_address', 'emailaddress', 'email_addr'];
const NUMBER_COLUMNS = [
  'certificate_number',
  'certificatenumber',
  'certificate_no',
  'cert_no',
  'cert_number',
  'certificate_#',
  'number',
];

function normalizeHeader(header: string): string {
  return header
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

function findColumn(headers: string[], names: string[]): string | undefined {
  // Prefer the specific aliases in the order they are listed.
  for (const name of names) {
    const hit = headers.find((header) => header === name);
    if (hit) return hit;
  }
  return undefined;
}

// Fuzzy fallback for headers we did not anticipate, e.g. "Name of Participant",
// "Certificate #", "E-mail Address", "Participant".
function fuzzyColumn(headers: string[], match: (header: string) => boolean): string | undefined {
  return headers.find(match);
}

// Match ignoring underscores so "e_mail" still reads as "email".
function loose(header: string): string {
  return header.replace(/_/g, '');
}

function detectColumns(headers: string[]) {
  const nameColumn =
    findColumn(headers, NAME_COLUMNS) ??
    fuzzyColumn(
      headers,
      (h) => (loose(h).includes('name') && !loose(h).includes('email')) || loose(h) === 'participant'
    );
  const emailColumn =
    findColumn(headers, EMAIL_COLUMNS) ?? fuzzyColumn(headers, (h) => loose(h).includes('email') || loose(h) === 'mail');
  const numberColumn =
    findColumn(headers, NUMBER_COLUMNS) ??
    fuzzyColumn(
      headers,
      (h) => loose(h).includes('certificate') || loose(h).startsWith('cert') || loose(h) === 'number'
    );
  return { nameColumn, emailColumn, numberColumn };
}

function rowIsEmpty(values: unknown[]): boolean {
  return values.every((value) => String(value ?? '').trim() === '');
}

export type ParseOptions = {
  /**
   * Regular certificates carry a unique number; CME certificates show a name only.
   * Defaults to true so the existing certificate flow is unchanged.
   */
  requireCertificateNumber?: boolean;
};

/**
 * Real sheets often have a title or logo row above the headers, so scan the
 * first rows for the one that actually looks like a header row.
 */
function detectHeaderRow(
  rows: unknown[][],
  options: Required<ParseOptions>
): { index: number; headers: string[] } | null {
  const limit = Math.min(rows.length, 20);
  for (let i = 0; i < limit; i++) {
    const headers = (rows[i] || []).map((value) => normalizeHeader(String(value ?? '')));
    const { nameColumn, emailColumn, numberColumn } = detectColumns(headers);
    if (nameColumn && emailColumn && (numberColumn || !options.requireCertificateNumber)) {
      return { index: i, headers };
    }
  }
  return null;
}

function buildRecipients(
  rows: unknown[][],
  header: { index: number; headers: string[] },
  options: Required<ParseOptions>
): RecipientRow[] {
  const { nameColumn, emailColumn, numberColumn } = detectColumns(header.headers);
  if (!nameColumn || !emailColumn || (options.requireCertificateNumber && !numberColumn)) return [];

  const indexOf: Record<string, number> = {};
  header.headers.forEach((h, i) => {
    if (h && !(h in indexOf)) indexOf[h] = i;
  });

  const recipients: RecipientRow[] = [];
  for (let i = header.index + 1; i < rows.length; i++) {
    const values = rows[i] || [];
    if (rowIsEmpty(values)) continue;
    const row: RecipientRow = {
      full_name: String(values[indexOf[nameColumn]] ?? '').trim(),
      email: String(values[indexOf[emailColumn]] ?? '').trim().toLowerCase(),
      certificate_number: numberColumn ? String(values[indexOf[numberColumn]] ?? '').trim() : '',
    };
    // A certificate number is only mandatory when the certificate actually shows one.
    const numberOk = !options.requireCertificateNumber || !!row.certificate_number;
    if (row.full_name && numberOk && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) {
      recipients.push(row);
    }
  }
  return recipients;
}

function describeRows(rows: unknown[][]): string {
  return (
    rows
      .slice(0, 3)
      .map((r) => r.map((v) => String(v ?? '').trim()).filter(Boolean).join(', '))
      .filter(Boolean)
      .join('  |  ') || 'no readable rows'
  );
}

export async function parseRecipientFile(file: File, options: ParseOptions = {}): Promise<RecipientRow[]> {
  const opts: Required<ParseOptions> = { requireCertificateNumber: options.requireCertificateNumber ?? true };
  const fileName = file.name.toLowerCase();
  let rows: unknown[][] = [];

  if (fileName.endsWith('.csv') || fileName.endsWith('.txt')) {
    const parsed = Papa.parse<unknown[]>(await file.text(), {
      header: false,
      skipEmptyLines: 'greedy',
    });
    rows = parsed.data as unknown[][];
  } else if (fileName.endsWith('.xlsx') || fileName.endsWith('.xls')) {
    const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '', blankrows: false });
  } else {
    throw new Error('Unsupported file type. Use CSV, XLSX or XLS.');
  }

  if (rows.length < 2) throw new Error('The file appears to be empty.');

  const header = detectHeaderRow(rows, opts);
  if (!header) {
    throw new Error(
      opts.requireCertificateNumber
        ? `Could not find the name, email and certificate number columns. ` +
            `Expected headers such as "name", "email" and "Certificate number". ` +
            `Found: ${describeRows(rows)}`
        : `Could not find the name and email columns. ` +
            `Expected headers such as "name" and "email". ` +
            `Found: ${describeRows(rows)}`
    );
  }

  const recipients = buildRecipients(rows, header, opts);
  if (recipients.length === 0) {
    throw new Error(
      opts.requireCertificateNumber
        ? `Found the columns but no valid rows. Each row needs a name, a valid email address ` +
            `and a certificate number. First rows: ${describeRows(rows.slice(header.index + 1))}`
        : `Found the columns but no valid rows. Each row needs a name and a valid email address. ` +
            `First rows: ${describeRows(rows.slice(header.index + 1))}`
    );
  }
  return recipients;
}
