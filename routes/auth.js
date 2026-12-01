import express from 'express';
import { query } from '../config/db.js';
import { getEmailStatus } from '../services/emailService.js';

const router = express.Router();

/**
 * GET /api/auth/status
 * Public non-PII event summary for landing page status badge
 */
router.get('/status', async (req, res) => {
  try {
    const [eventRes, countRes] = await Promise.all([
      query("SELECT registration_status, event_status, draw_locked FROM events WHERE id = 'evergreen_2026'"),
      query("SELECT COUNT(*) as total FROM participants WHERE account_status = 'active'"),
    ]);

    const event = eventRes.rows[0] || {
      registration_status: 'open',
      event_status: 'pending',
      draw_locked: false,
    };

    return res.json({
      success: true,
      registrationStatus: event.registration_status,
      eventStatus: event.event_status,
      drawLocked: !!event.draw_locked,
      facultyCount: parseInt(countRes.rows[0].total, 10) || 0,
    });
  } catch (error) {
    console.error('Public auth status error:', error);
    return res.status(500).json({ success: false, message: 'Failed to retrieve event status.' });
  }
});

/**
 * POST /api/auth/login
 * Simplified Faculty Login:
 * - Identifier: Registered Faculty Name OR Registered Email Address
 * - Password: Corresponding Official SPC ID
 * Only faculty pre-imported into PostgreSQL by the administrator can log in.
 */
router.post('/login', async (req, res) => {
  try {
    const { identifier, nameOrEmail, email, participantId, password } = req.body || {};
    const rawIdentifier = String(identifier || nameOrEmail || email || participantId || '').trim();
    const rawPassword = String(password || '').trim();

    if (!rawIdentifier || !rawPassword) {
      return res.status(400).json({
        success: false,
        message: 'Please enter both your Faculty Name (or Email Address) and your official SPC ID as password.',
      });
    }

    // Match against approved faculty records by registered email OR faculty full name
    const userRes = await query(
      `SELECT id,
              participant_id,
              COALESCE(spc_id, participant_id) AS spc_id,
              full_name,
              email,
              department,
              gift_preference,
              account_status
       FROM participants
       WHERE LOWER(TRIM(email)) = LOWER($1)
          OR LOWER(TRIM(full_name)) = LOWER($1)`,
      [rawIdentifier]
    );

    if (userRes.rowCount === 0) {
      return res.status(401).json({
        success: false,
        message: 'No approved faculty record found for this Name or Email Address. Please contact the administrator.',
      });
    }

    // Verify password strictly matches the participant's official SPC ID (case-insensitive)
    const upperPassword = rawPassword.toUpperCase();
    let matchedParticipant = null;
    let inactiveMatch = false;

    for (const row of userRes.rows) {
      const expectedSpcId = String(row.spc_id || row.participant_id || '').trim().toUpperCase();
      if (expectedSpcId && upperPassword === expectedSpcId) {
        if (row.account_status !== 'active') {
          inactiveMatch = true;
        } else {
          matchedParticipant = row;
          break;
        }
      }
    }

    if (!matchedParticipant) {
      if (inactiveMatch) {
        return res.status(403).json({
          success: false,
          message: 'This faculty account has been deactivated. Please contact the administrator.',
        });
      }

      return res.status(401).json({
        success: false,
        message: 'Invalid credentials. Please verify your Name/Email and your official SPC ID password.',
      });
    }

    const officialSpcId = matchedParticipant.spc_id || matchedParticipant.participant_id;

    // Establish server-side session
    req.session.participantId = matchedParticipant.id;
    req.session.publicId = officialSpcId;
    req.session.fullName = matchedParticipant.full_name;
    req.session.role = 'participant';

    // Audit log (non-blocking)
    query(
      `INSERT INTO audit_logs (actor_type, actor_id, action, ip_address, details)
       VALUES ('participant', $1, 'LOGIN', $2, $3)`,
      [
        matchedParticipant.id,
        req.ip || 'unknown',
        JSON.stringify({ spcId: officialSpcId, via: rawIdentifier.includes('@') ? 'email' : 'name' }),
      ]
    ).catch((err) => console.warn('Could not record login audit log:', err.message));

    return res.json({
      success: true,
      message: `Welcome aboard, ${matchedParticipant.full_name}!`,
      user: {
        id: matchedParticipant.id,
        participantId: officialSpcId,
        spcId: officialSpcId,
        fullName: matchedParticipant.full_name,
        email: matchedParticipant.email,
        department: matchedParticipant.department,
        giftPreference: matchedParticipant.gift_preference,
      },
    });
  } catch (error) {
    console.error('Participant login error:', error);
    return res.status(500).json({
      success: false,
      message: 'Login failed due to a server error. Please try again.',
    });
  }
});

/**
 * GET /api/auth/me
 */
router.get('/me', async (req, res) => {
  try {
    if (!req.session || !req.session.participantId || req.session.role !== 'participant') {
      return res.status(401).json({
        success: false,
        authenticated: false,
        message: 'No active participant session.',
      });
    }

    const userRes = await query(
      `SELECT id,
              COALESCE(spc_id, participant_id) AS participant_id,
              COALESCE(spc_id, participant_id) AS spc_id,
              full_name,
              email,
              department,
              gift_preference
       FROM participants
       WHERE id = $1 AND account_status = 'active'`,
      [req.session.participantId]
    );

    if (userRes.rowCount === 0) {
      req.session.destroy();
      return res.status(401).json({
        success: false,
        authenticated: false,
        message: 'Participant account not found.',
      });
    }

    return res.json({
      success: true,
      authenticated: true,
      user: userRes.rows[0],
    });
  } catch (error) {
    console.error('Session retrieval error:', error);
    return res.status(500).json({ success: false, message: 'Server error retrieving session.' });
  }
});

/**
 * POST /api/auth/logout
 */
router.post('/logout', (req, res) => {
  req.session.destroy((err) => {
    if (err) {
      return res.status(500).json({ success: false, message: 'Could not log out.' });
    }
    res.clearCookie('evergreen_session');
    return res.json({ success: true, message: 'Logged out successfully.' });
  });
});

/**
 * GET /api/auth/email-status
 * Diagnostic endpoint for email configuration verification
 */
router.get('/email-status', (req, res) => {
  res.json({
    success: true,
    email: getEmailStatus(),
  });
});

export default router;
