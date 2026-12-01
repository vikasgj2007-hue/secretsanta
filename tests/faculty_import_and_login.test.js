process.env.SKIP_SERVER_LISTEN = 'true';

import http from 'http';
import bcrypt from 'bcryptjs';
const { default: app } = await import('../server.js');
import { query, pool } from '../config/db.js';
import { parseCsvText } from '../services/facultyImportService.js';

function request(port, method, path, body = null, cookie = '') {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const headers = { 'Content-Type': 'application/json' };
    if (payload) headers['Content-Length'] = Buffer.byteLength(payload);
    if (cookie) headers['Cookie'] = cookie;

    const req = http.request({ hostname: '127.0.0.1', port, path, method, headers }, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        let parsed = data;
        try {
          parsed = JSON.parse(data);
        } catch (e) {
          // keep text
        }
        const setCookie = res.headers['set-cookie']
          ? res.headers['set-cookie'].map((c) => c.split(';')[0]).join('; ')
          : '';
        resolve({ status: res.statusCode, body: parsed, cookie: setCookie });
      });
    });

    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function runTests() {
  console.log('\n=============================================================');
  console.log('   FACULTY BULK IMPORT, SPC ID & SIMPLIFIED LOGIN TESTS      ');
  console.log('=============================================================\n');

  let passed = 0;
  let failed = 0;
  let testFacultyId = null;

  function check(cond, msg) {
    if (cond) {
      console.log(`  ✅ PASS: ${msg}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${msg}`);
      failed++;
    }
  }

  const server = app.listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  const port = server.address().port;

  try {
    // 1. CSV Parser unit tests (UTF-8 BOM, CRLF, quoted commas, escaped quotes, semicolon)
    const bomCsv = '\uFEFFFaculty Name,Email Address,SPC ID\r\n"Vance, Dr. Robert",rvance@college.edu,SPC801\r\n"Alice ""Al"" Joy",alice@college.edu,spc802';
    const parsedRows = parseCsvText(bomCsv);
    check(parsedRows.length === 3, 'parseCsvText strips BOM, parses CRLF & header + 2 rows');
    check(parsedRows[1][0] === 'Vance, Dr. Robert', 'parseCsvText handles quoted fields containing commas');
    check(parsedRows[2][0] === 'Alice "Al" Joy', 'parseCsvText handles escaped double quotes inside fields');

    const semiCsv = 'Faculty Name;Email;SPC ID\nBob Smith;bob@college.edu;SPC803';
    const parsedSemi = parseCsvText(semiCsv);
    check(parsedSemi.length === 2 && parsedSemi[1][2] === 'SPC803', 'parseCsvText supports semicolon-delimited Excel CSV');

    // 2. Old registration endpoints eliminated
    const r1 = await request(port, 'POST', '/api/auth/register', { fullName: 'X', email: 'x@test.edu', password: '123', confirmPassword: '123' });
    const r2 = await request(port, 'POST', '/api/auth/register-request-otp', { fullName: 'X', email: 'x@test.edu' });
    const r3 = await request(port, 'POST', '/api/auth/verify-otp', { email: 'x@test.edu', otp: '123456' });
    check(r1.status === 404 && r2.status === 404 && r3.status === 404, 'Old registration & OTP API endpoints return 404 (eliminated)');

    // 3. Public status endpoint
    const statusRes = await request(port, 'GET', '/api/auth/status');
    check(statusRes.status === 200 && statusRes.body.success === true && typeof statusRes.body.facultyCount === 'number', 'GET /api/auth/status returns public event status and faculty count without PII');

    // 4. Insert temporary isolated test faculty record directly in DB
    const testHash = await bcrypt.hash('TESTSPC999', 10);
    const ins = await query(
      `INSERT INTO participants (participant_id, spc_id, full_name, email, password_hash, department, account_status, email_verified)
       VALUES ('TESTSPC999', 'TESTSPC999', 'Dr. Test Faculty', 'testspc999@stpaulscollege.edu.in', $1, 'Computer Science', 'active', TRUE)
       RETURNING id`,
      [testHash]
    );
    testFacultyId = ins.rows[0].id;

    // 5. Simplified Login tests (Name OR Email + Official SPC ID password)
    const loginByName = await request(port, 'POST', '/api/auth/login', {
      identifier: 'dr. test faculty',
      password: 'testspc999',
    });
    check(
      loginByName.status === 200 && loginByName.body.success === true && loginByName.body.user.spcId === 'TESTSPC999',
      'Faculty can log in using Faculty Name (case-insensitive) + Official SPC ID password'
    );

    const meRes = await request(port, 'GET', '/api/auth/me', null, loginByName.cookie);
    check(meRes.status === 200 && meRes.body.user.spc_id === 'TESTSPC999', 'Authenticated /api/auth/me returns official SPC ID');

    const loginByEmail = await request(port, 'POST', '/api/auth/login', {
      identifier: 'TestSPC999@stpaulscollege.edu.in',
      password: 'TESTSPC999',
    });
    check(
      loginByEmail.status === 200 && loginByEmail.body.success === true,
      'Faculty can log in using Email Address + Official SPC ID password'
    );

    const loginBadPwd = await request(port, 'POST', '/api/auth/login', {
      identifier: 'testspc999@stpaulscollege.edu.in',
      password: 'WRONGBADPASSWORD',
    });
    check(loginBadPwd.status === 401 && loginBadPwd.body.success === false, 'Rejects login when password does not match official SPC ID');

    const loginUnknown = await request(port, 'POST', '/api/auth/login', {
      identifier: 'nonexistent.user@college.edu',
      password: 'SPC001',
    });
    check(loginUnknown.status === 401 && loginUnknown.body.success === false, 'Rejects login for non-imported / unapproved user');

    // 6. Unauthorized protection check on admin import route
    const unauthPreview = await request(port, 'POST', '/api/admin/faculty/import/preview', { csvContent: bomCsv });
    check(unauthPreview.status === 403, 'Non-admin request to /api/admin/faculty/import/preview is rejected with 403');

    // 7. Authenticate Admin and test CSV preview + Faculty Update API
    const adminPwd = process.env.ADMIN_DEFAULT_PASSWORD || 'ChristmasAdmin2026!';
    const adminUsername = process.env.ADMIN_DEFAULT_USERNAME || 'admin';
    const adminLogin = await request(port, 'POST', '/api/admin/login', {
      username: adminUsername,
      password: adminPwd,
    });
    check(adminLogin.status === 200 && adminLogin.body.success === true, 'Admin authenticates successfully');

    const facultyList = await request(port, 'GET', '/api/admin/faculty', null, adminLogin.cookie);
    check(
      facultyList.status === 200 && Array.isArray(facultyList.body.participants) && facultyList.body.participants.some((p) => p.spc_id === 'TESTSPC999'),
      'GET /api/admin/faculty returns approved faculty roster including SPC IDs'
    );

    const mixedCsv = [
      'Faculty Name,Email Address,SPC ID',
      'Anandhu,anandhu.test@college.edu,SPC901', // valid
      'Rahul,rahul.test@college.edu,SPC902', // valid
      'Dup Email In CSV,anandhu.test@college.edu,SPC903', // duplicate email in CSV
      'Dup SPC In CSV,unique904@college.edu,spc902', // duplicate SPC ID in CSV
      ',missingname@college.edu,SPC905', // missing name
      'Bad Email,not-an-email,SPC906', // invalid email
      'Missing SPC,missing.spc@college.edu,', // missing SPC ID
      'Already In DB,testspc999@stpaulscollege.edu.in,SPC907', // DB duplicate email
      'Already DB SPC,unique908@college.edu,TESTSPC999', // DB duplicate SPC ID
    ].join('\n');

    const previewRes = await request(
      port,
      'POST',
      '/api/admin/faculty/import/preview',
      { csvContent: mixedCsv, fileName: 'test_faculty.csv' },
      adminLogin.cookie
    );
    check(
      previewRes.status === 200 && previewRes.body.validCount === 2 && previewRes.body.rejectedCount === 7,
      `CSV preview accurately accepts 2 valid rows and rejects 7 invalid/duplicate rows (got ${previewRes.body.validCount}/${previewRes.body.rejectedCount})`
    );

    const reasons = (previewRes.body.rejectedRows || []).map((r) => r.reason).join(' | ');
    check(
      reasons.includes('Duplicate email address in CSV') &&
        reasons.includes('Duplicate SPC ID in CSV') &&
        reasons.includes('Faculty Name is required') &&
        reasons.includes('Invalid email address format') &&
        reasons.includes('SPC ID is required') &&
        reasons.includes('Email address already exists in database') &&
        reasons.includes('SPC ID already exists in database'),
      'All 7 rejection reasons accurately reported (intra-CSV dupes, missing fields, invalid email, DB dupes)'
    );

    // 8. Admin Update Faculty Details & re-verify login
    const updateRes = await request(
      port,
      'PUT',
      `/api/admin/faculty/${testFacultyId}`,
      {
        fullName: 'Dr. Updated Faculty',
        email: 'updated998@stpaulscollege.edu.in',
        spcId: 'TESTSPC998',
        department: 'AI & ML',
        accountStatus: 'active',
      },
      adminLogin.cookie
    );
    check(
      updateRes.status === 200 && updateRes.body.faculty.spc_id === 'TESTSPC998',
      'PUT /api/admin/faculty/:id updates faculty name, email, and SPC ID'
    );

    const loginUpdated = await request(port, 'POST', '/api/auth/login', {
      identifier: 'Dr. Updated Faculty',
      password: 'TESTSPC998',
    });
    check(loginUpdated.status === 200 && loginUpdated.body.user.spcId === 'TESTSPC998', 'Updated faculty can log in with new Name + new SPC ID');

    console.log('\n=============================================================');
    console.log(` RESULTS: ${passed} PASSED, ${failed} FAILED`);
    console.log('=============================================================\n');

    if (failed > 0) process.exitCode = 1;
  } catch (err) {
    console.error('Test error:', err);
    process.exitCode = 1;
  } finally {
    if (testFacultyId) {
      await query('DELETE FROM audit_logs WHERE actor_id = $1', [String(testFacultyId)]).catch(() => {});
      await query('DELETE FROM participants WHERE id = $1', [testFacultyId]).catch(() => {});
    }
    server.close();
    await pool.end();
  }
}

runTests();
