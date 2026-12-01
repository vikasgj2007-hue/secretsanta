import bcrypt from 'bcryptjs';
import { getClient, query } from '../config/db.js';

const EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
const SPC_ID_REGEX = /^[A-Za-z0-9][A-Za-z0-9_/-]{1,31}$/;

/**
 * Detects delimiter (comma vs semicolon) from the first non-empty line
 * to seamlessly support both standard and localized Excel CSV exports.
 */
function detectDelimiter(headerLine) {
  let inQuotes = false;
  let commas = 0;
  let semicolons = 0;

  for (let i = 0; i < headerLine.length; i++) {
    const ch = headerLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === ',') commas++;
      else if (ch === ';') semicolons++;
    }
  }

  return semicolons > commas && commas === 0 ? ';' : ',';
}

/**
 * RFC 4180 compliant CSV parser supporting UTF-8 BOM, CRLF/LF,
 * quoted fields, embedded commas, and escaped double quotes.
 */
export function parseCsvText(rawText) {
  if (typeof rawText !== 'string') {
    throw new Error('Invalid CSV content received.');
  }

  // Strip UTF-8 BOM often added by Excel CSV UTF-8 exports
  const cleaned = rawText.replace(/^\uFEFF/, '');
  if (!cleaned.trim()) {
    throw new Error('The uploaded CSV file is empty.');
  }

  const firstNewline = cleaned.search(/\r?\n|\r/);
  const firstLine = firstNewline === -1 ? cleaned : cleaned.slice(0, firstNewline);
  const delimiter = detectDelimiter(firstLine);

  const rows = [];
  let currentRow = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(currentField.trim());
      currentField = '';
    } else if (ch === '\r' && next === '\n') {
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell !== '')) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell !== '')) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else {
      currentField += ch;
    }
  }

  currentRow.push(currentField.trim());
  if (currentRow.some((cell) => cell !== '')) {
    rows.push(currentRow);
  }

  if (rows.length < 2) {
    throw new Error('CSV file must include a header row and at least one faculty record.');
  }

  return rows;
}

/**
 * Resolves required columns (Faculty Name, Email Address, SPC ID) from header row.
 */
function resolveColumnMap(headerRow) {
  const normalized = headerRow.map((h) =>
    String(h || '')
      .trim()
      .toLowerCase()
      .replace(/[\s_-]+/g, ' ')
  );

  const findIndex = (candidates) =>
    normalized.findIndex((h) => candidates.includes(h));

  const nameIdx = findIndex(['faculty name', 'full name', 'name', 'faculty', 'member name']);
  const emailIdx = findIndex(['email address', 'email', 'gmail', 'gmail address', 'college email', 'mail']);
  const spcIdIdx = findIndex(['spc id', 'spcid', 'official spc id', 'faculty id', 'college id', 'id']);
  const deptIdx = findIndex(['department', 'dept']);

  const missing = [];
  if (nameIdx === -1) missing.push('Faculty Name');
  if (emailIdx === -1) missing.push('Email Address (or Email)');
  if (spcIdIdx === -1) missing.push('SPC ID');

  if (missing.length > 0) {
    throw new Error(
      `Missing required CSV column(s): ${missing.join(', ')}. Expected columns: Faculty Name, Email Address, SPC ID.`
    );
  }

  return {
    nameIdx,
    emailIdx,
    spcIdIdx,
    deptIdx,
    headersDetected: headerRow,
  };
}

/**
 * Parses and validates CSV rows against both intra-file duplicates and live PostgreSQL records.
 */
export async function analyzeFacultyCsv(csvText, dbClient = null) {
  const rows = parseCsvText(csvText);
  const colMap = resolveColumnMap(rows[0]);
  const dataRows = rows.slice(1);

  const execQuery = dbClient ? dbClient.query.bind(dbClient) : query;
  const existingRes = await execQuery(
    `SELECT LOWER(email) AS email_lower,
            UPPER(COALESCE(spc_id, participant_id)) AS spc_upper
     FROM participants`
  );

  const dbEmails = new Set();
  const dbSpcIds = new Set();
  for (const r of existingRes.rows) {
    if (r.email_lower) dbEmails.add(r.email_lower);
    if (r.spc_upper) dbSpcIds.add(r.spc_upper);
  }

  const csvEmailFirstRow = new Map();
  const csvSpcIdFirstRow = new Map();
  const validRows = [];
  const rejectedRows = [];

  for (let i = 0; i < dataRows.length; i++) {
    const raw = dataRows[i];
    const rowNumber = i + 2; // 1-indexed matching Excel row numbers (header = row 1)

    const rawName = String(raw[colMap.nameIdx] || '').trim();
    const rawEmail = String(raw[colMap.emailIdx] || '').trim();
    const rawSpcId = String(raw[colMap.spcIdIdx] || '').trim();
    const rawDept =
      colMap.deptIdx !== -1 && raw[colMap.deptIdx]
        ? String(raw[colMap.deptIdx]).trim()
        : 'College Faculty';

    const cleanEmail = rawEmail.toLowerCase();
    const cleanSpcId = rawSpcId.toUpperCase();
    const reasons = [];

    if (!rawName) {
      reasons.push('Faculty Name is required');
    } else if (rawName.length < 2 || rawName.length > 255) {
      reasons.push('Faculty Name must be between 2 and 255 characters');
    }

    if (!rawEmail) {
      reasons.push('Email Address is required');
    } else if (!EMAIL_REGEX.test(cleanEmail)) {
      reasons.push('Invalid email address format');
    }

    if (!rawSpcId) {
      reasons.push('SPC ID is required');
    } else if (!SPC_ID_REGEX.test(cleanSpcId)) {
      reasons.push('Invalid SPC ID format (use 2-32 letters, numbers, - or _)');
    }

    if (cleanEmail && EMAIL_REGEX.test(cleanEmail)) {
      if (dbEmails.has(cleanEmail)) {
        reasons.push('Email address already exists in database');
      } else if (csvEmailFirstRow.has(cleanEmail)) {
        reasons.push(`Duplicate email address in CSV (first seen at row ${csvEmailFirstRow.get(cleanEmail)})`);
      }
    }

    if (cleanSpcId && SPC_ID_REGEX.test(cleanSpcId)) {
      if (dbSpcIds.has(cleanSpcId)) {
        reasons.push('SPC ID already exists in database');
      } else if (csvSpcIdFirstRow.has(cleanSpcId)) {
        reasons.push(`Duplicate SPC ID in CSV (first seen at row ${csvSpcIdFirstRow.get(cleanSpcId)})`);
      }
    }

    if (reasons.length > 0) {
      rejectedRows.push({
        rowNumber,
        fullName: rawName,
        email: rawEmail,
        spcId: rawSpcId,
        reasons,
        reason: reasons.join('; '),
      });
    } else {
      csvEmailFirstRow.set(cleanEmail, rowNumber);
      csvSpcIdFirstRow.set(cleanSpcId, rowNumber);
      validRows.push({
        rowNumber,
        fullName: rawName,
        email: cleanEmail,
        spcId: cleanSpcId,
        department: rawDept || 'College Faculty',
      });
    }
  }

  return {
    totalRows: dataRows.length,
    validCount: validRows.length,
    rejectedCount: rejectedRows.length,
    validRows,
    rejectedRows,
    headersDetected: colMap.headersDetected,
  };
}

/**
 * Previews an uploaded faculty CSV without modifying the database.
 */
export async function previewFacultyImport(csvText) {
  return analyzeFacultyCsv(csvText);
}

/**
 * Validates and commits approved faculty CSV records inside a PostgreSQL transaction.
 * Rejects duplicates and incomplete rows cleanly while preserving existing records.
 */
export async function commitFacultyImport(csvText, adminId) {
  // First check event lock status before doing work
  const eventState = await query("SELECT draw_locked, draw_generated, event_status FROM events WHERE id = 'evergreen_2026'");
  if (eventState.rowCount > 0 && eventState.rows[0].draw_locked) {
    throw new Error(
      'Cannot import new faculty while the Secret Santa draw is permanently locked. End or reset the celebration first if starting a new roster.'
    );
  }

  // Pre-analyze and hash SPC IDs before opening DB transaction lock
  const initialAnalysis = await analyzeFacultyCsv(csvText);
  const passwordHashMap = new Map();
  for (const row of initialAnalysis.validRows) {
    passwordHashMap.set(row.spcId, await bcrypt.hash(row.spcId, 10));
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');

    // Re-check event lock state under row lock
    const lockedEvent = await client.query(
      "SELECT draw_locked, draw_generated FROM events WHERE id = 'evergreen_2026' FOR UPDATE"
    );
    if (lockedEvent.rowCount > 0 && lockedEvent.rows[0].draw_locked) {
      throw new Error(
        'Cannot import new faculty while the Secret Santa draw is permanently locked.'
      );
    }

    // Re-validate inside transaction to prevent race duplicates
    const analysis = await analyzeFacultyCsv(csvText, client);
    const importedRecords = [];
    const rejectedRecords = [...analysis.rejectedRows];

    for (const row of analysis.validRows) {
      const passwordHash = passwordHashMap.get(row.spcId) || (await bcrypt.hash(row.spcId, 10));

      const insertRes = await client.query(
        `INSERT INTO participants (
          participant_id, spc_id, full_name, email, password_hash, department, gift_preference, account_status, email_verified
        ) VALUES ($1, $2, $3, $4, $5, $6, 'Holiday surprise', 'active', TRUE)
        ON CONFLICT DO NOTHING
        RETURNING id, participant_id, spc_id, full_name, email, department`,
        [row.spcId, row.spcId, row.fullName, row.email, passwordHash, row.department]
      );

      if (insertRes.rowCount === 0) {
        rejectedRecords.push({
          rowNumber: row.rowNumber,
          fullName: row.fullName,
          email: row.email,
          spcId: row.spcId,
          reasons: ['Duplicate email or SPC ID detected during save'],
          reason: 'Duplicate email or SPC ID detected during save',
        });
      } else {
        importedRecords.push({
          rowNumber: row.rowNumber,
          ...insertRes.rows[0],
        });
      }
    }

    // If an unlocked draw had already been generated before importing more faculty, clear stale unlocked pairs
    if (
      importedRecords.length > 0 &&
      lockedEvent.rowCount > 0 &&
      lockedEvent.rows[0].draw_generated &&
      !lockedEvent.rows[0].draw_locked
    ) {
      await client.query("DELETE FROM assignments WHERE event_id = 'evergreen_2026' AND is_locked = FALSE");
      await client.query(
        "UPDATE events SET draw_generated = FALSE, updated_at = NOW() WHERE id = 'evergreen_2026'"
      );
    }

    await client.query(
      `INSERT INTO audit_logs (actor_type, actor_id, action, details)
       VALUES ('admin', $1, 'FACULTY_BULK_IMPORT', $2)`,
      [
        adminId,
        JSON.stringify({
          totalRows: analysis.totalRows,
          importedCount: importedRecords.length,
          rejectedCount: rejectedRecords.length,
        }),
      ]
    );

    await client.query('COMMIT');

    rejectedRecords.sort((a, b) => a.rowNumber - b.rowNumber);

    return {
      totalRows: analysis.totalRows,
      importedCount: importedRecords.length,
      rejectedCount: rejectedRecords.length,
      importedRecords,
      rejectedRecords,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export { EMAIL_REGEX, SPC_ID_REGEX };
