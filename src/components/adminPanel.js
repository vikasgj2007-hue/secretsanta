/* ==========================================================================
   THE EVERGREEN EXPRESS — ADMINISTRATOR CONTROL PORTAL
   Connects to Supabase PostgreSQL via backend /api/admin/... endpoints
   Includes Manage Faculty / Bulk CSV Import, Faculty Editor, Lifecycle & Safety
   ========================================================================== */

import { authService } from '../services/authService.js';
import { databaseService } from '../services/databaseService.js';
import { showToast } from '../main.js';
import { setupPasswordToggle, EYE_ICONS } from './authModals.js';

function escapeHtml(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function renderAdminPanel(container, currentUser) {
  let dashboardData;
  let participants = [];
  try {
    const [dashRes, partsRes] = await Promise.all([
      databaseService.getAdminDashboard(),
      databaseService.getParticipants(),
    ]);
    dashboardData = dashRes;
    participants = partsRes || [];
  } catch (err) {
    showToast(err.message, 'error');
    dashboardData = {
      stats: {
        totalParticipants: 0,
        revealedCount: 0,
        event: { registrationStatus: 'open', eventStatus: 'pending', drawGenerated: false, drawLocked: false },
      },
    };
  }

  const { stats } = dashboardData;
  const event = stats.event || {};

  // Dynamic count from database
  const count = stats.totalParticipants || 0;
  const canCloseReg = event.registrationStatus === 'open' && count >= 2;
  const canGenerateDraw = event.registrationStatus === 'closed' && !event.drawLocked && count >= 2;
  const canLockDraw = event.drawGenerated && !event.drawLocked && count >= 2;
  const canStartEvent = event.drawLocked && event.eventStatus !== 'active' && event.eventStatus !== 'ended';
  const canModifyRoster = !event.drawLocked && event.eventStatus !== 'active';

  container.innerHTML = `
    <div class="admin-section">
      <!-- Admin Header -->
      <div class="admin-header-row">
        <div class="admin-header-title">
          <div style="font-size: 0.85rem; text-transform: uppercase; letter-spacing: 2px; color: var(--color-gold-champagne);">
            🚂 The Evergreen Express • Management Terminal
          </div>
          <h1 style="margin: 0.25rem 0;">Administrator Control Room</h1>
          <span class="admin-shield-badge">Master Conductor • Logged in as ${escapeHtml(currentUser.name || 'Admin')}</span>
        </div>

        <div style="display: flex; gap: 1rem; align-items: center; flex-wrap: wrap;">
          <img src="/images/st-pauls-college-logo.png" alt="ST PAULS COLLEGE" class="college-brand-logo-img" style="height: 38px;" />
          <span style="font-size: 12px; color: #94a3b8;">
            Database: <strong style="color: #22c55e;">Supabase PostgreSQL (Live)</strong>
          </span>
          <button id="btn-admin-logout" class="btn btn-secondary" style="padding: 0.45rem 1rem; font-size: 13px;">
            Exit Admin
          </button>
        </div>
      </div>

      <!-- 4 Live Dynamic Metrics Cards -->
      <div class="metrics-grid">
        <div class="metric-card">
          <div class="metric-label">Approved Faculty Roster</div>
          <div class="metric-value">${count}</div>
          <div style="font-size: 11px; color: ${count >= 2 ? '#86efac' : '#fca5a5'}; margin-top: 4px;">
            ${count >= 2 ? '✓ Minimum 2 met for Secret Santa draw' : '⚠️ Need at least 2 to generate draw'}
          </div>
        </div>

        <div class="metric-card">
          <div class="metric-label">Roster Intake Status</div>
          <div class="metric-value ${event.registrationStatus === 'open' ? 'status-open' : 'status-closed'}">
            ${(event.registrationStatus || 'OPEN').toUpperCase()}
          </div>
          <div style="font-size: 11px; color: #94a3b8; margin-top: 4px;">
            ${event.registrationStatus === 'open' ? 'Step 1: Ready to finalize roster' : 'Step 1: Roster Finalized'}
          </div>
        </div>

        <div class="metric-card">
          <div class="metric-label">Secret Santa Draw</div>
          <div class="metric-value" style="color: ${event.drawLocked ? '#86efac' : (event.drawGenerated ? '#fde047' : '#94a3b8')};">
            ${event.drawLocked ? 'LOCKED' : (event.drawGenerated ? 'UNLOCKED' : 'PENDING')}
          </div>
          <div style="font-size: 11px; color: #94a3b8; margin-top: 4px;">
            ${event.drawLocked ? '✓ Steps 2 & 3 Completed' : (event.drawGenerated ? 'Step 3: Ready to Lock' : 'Step 2: Awaiting Draw')}
          </div>
        </div>

        <div class="metric-card">
          <div class="metric-label">Reveal Progress</div>
          <div class="metric-value" style="color: #60a5fa;">
            ${stats.revealedCount || 0} / ${count}
          </div>
          <div style="font-size: 11px; color: #94a3b8; margin-top: 4px;">
            ${event.eventStatus === 'active' ? '🟢 Event is actively LIVE' : '⚪ Waiting for departure'}
          </div>
        </div>
      </div>

      <!-- EVENT LIFECYCLE AND COORDINATION ACTIONS -->
      <div class="admin-toolbar-card" style="margin-top: 1.5rem; background: rgba(15, 28, 56, 0.95); border: 1px solid rgba(212, 175, 55, 0.35); border-radius: 12px; padding: 1.75rem;">
        <div class="toolbar-info">
          <h3 style="color: var(--color-gold-champagne); margin-bottom: 0.5rem;">
            Event Lifecycle and Coordination Actions
          </h3>
          <p style="font-size: 0.95rem; color: #cbd5e1; line-height: 1.5; margin-bottom: 1.25rem;">
            Execute each stage of the faculty celebration in sequence: import & finalize the faculty roster (min. 2 participants), generate the derangement draw, lock assignments permanently, and start the journey.
          </p>
        </div>

        <!-- 4 Step Sequential Lifecycle Bar -->
        <div style="display: flex; gap: 0.85rem; flex-wrap: wrap; align-items: center;">
          
          <!-- STEP 1: Roster Finalization Control -->
          ${event.registrationStatus === 'open' ? `
            <button id="btn-admin-close-reg" class="btn btn-secondary" ${!canCloseReg ? `disabled title="${count < 2 ? 'At least 2 faculty members required to finalize roster' : 'Roster is closed'}"` : ''}>
              1. Close Registration 🔒
            </button>
          ` : `
            ${!event.drawLocked ? `
              <button id="btn-admin-open-reg" class="btn btn-secondary" style="border-color: #f59e0b; color: #fbbf24;">
                Re-open Registration 🔓
              </button>
            ` : `
              <button class="btn btn-secondary" disabled style="opacity: 0.8; color: #86efac; border-color: #22c55e;">
                ✓ 1. Registration Closed
              </button>
            `}
          `}

          <!-- STEP 2: Generate Secret Santa Draw -->
          ${!event.drawLocked ? `
            <button id="btn-admin-generate-draw" class="btn btn-primary" ${!canGenerateDraw ? `disabled title="${event.registrationStatus !== 'closed' ? 'Close registration first before generating the draw' : (count < 2 ? 'At least 2 faculty members required' : 'Draw is already locked')}"` : ''}>
              ${event.drawGenerated ? '2. Regenerate Draw 🎲' : '2. Generate Secret Santa Draw 🎲'}
            </button>
          ` : `
            <button class="btn btn-secondary" disabled style="opacity: 0.8; color: #86efac; border-color: #22c55e;">
              ✓ 2. Draw Generated (${count} Pairs)
            </button>
          `}

          <!-- STEP 3: Lock Secret Santa Draw -->
          ${!event.drawLocked ? `
            <button id="btn-admin-lock-draw" class="btn btn-gold" ${!canLockDraw ? `disabled title="${!event.drawGenerated ? 'Generate draw first before locking' : 'Ready to lock'}"` : ''} style="box-shadow: 0 0 15px rgba(212, 175, 55, 0.4);">
              3. Lock Secret Santa Draw 🔒
            </button>
          ` : `
            <button class="btn btn-secondary" disabled style="opacity: 0.8; color: #86efac; border-color: #22c55e;">
              ✓ 3. Draw Permanently Locked
            </button>
          `}

          <!-- STEP 4: Start The Evergreen Express -->
          ${event.eventStatus !== 'active' ? `
            <button id="btn-admin-start-event" class="btn btn-crimson" ${!canStartEvent ? `disabled title="${!event.drawLocked ? 'Lock draw first before starting the event' : 'Event ended'}"` : ''} style="font-weight: 700; letter-spacing: 1px;">
              4. ▶ START THE EVERGREEN EXPRESS
            </button>
          ` : `
            <button id="btn-admin-end-event" class="btn btn-secondary" style="border-color: #ef4444; color: #fca5a5;">
              ⏹ End Celebration
            </button>
          `}

          <!-- View Pairings Modal Button -->
          <button id="btn-admin-view-pairings" class="btn btn-secondary" ${!event.drawGenerated ? 'disabled title="Generate draw first to view pairings"' : ''} style="margin-left: auto;">
            View All Secret Pairings 👁️
          </button>
        </div>
      </div>

      <!-- MANAGE FACULTY / IMPORT FACULTY (EXCEL CSV BULK IMPORT) -->
      <div class="roster-card" style="margin-top: 2rem; border-color: rgba(212, 175, 55, 0.35);">
        <div class="roster-header-row" style="margin-bottom: 1rem;">
          <div>
            <h3 style="margin: 0; color: var(--color-gold-champagne); font-family: var(--font-display);">
              Manage Faculty / Import Faculty
            </h3>
            <p style="font-size: 0.88rem; color: #cbd5e1; margin: 0.3rem 0 0 0;">
              Upload an Excel-converted CSV file containing <strong>Faculty Name</strong>, <strong>Email Address</strong>, and <strong>SPC ID</strong> columns.
            </p>
          </div>
          <button type="button" id="btn-download-sample-csv" class="btn btn-secondary" style="padding: 0.5rem 1rem; font-size: 12px;">
            Download Sample CSV ⬇
          </button>
        </div>

        ${event.drawLocked ? `
          <div style="background: rgba(245, 158, 11, 0.14); border: 1px solid rgba(245, 158, 11, 0.4); border-radius: 8px; padding: 0.85rem 1rem; margin-bottom: 1rem; font-size: 12.5px; color: #fde68a;">
            ⚠️ <strong>Draw is Permanently Locked:</strong> New CSV imports are disabled while Secret Santa pairings are locked. You can still inspect and update existing faculty contact details below, or reset the event to import a fresh roster.
          </div>
        ` : ''}

        <div style="display: flex; gap: 0.85rem; flex-wrap: wrap; align-items: center; background: rgba(5, 10, 22, 0.45); border: 1px dashed rgba(212, 175, 55, 0.35); border-radius: 10px; padding: 1.15rem;">
          <div style="flex: 1; min-width: 240px;">
            <label class="form-label" for="faculty-csv-file" style="display: block; margin-bottom: 0.4rem;">
              Select Excel CSV File (.csv)
            </label>
            <input 
              type="file" 
              id="faculty-csv-file" 
              accept=".csv,text/csv" 
              class="form-input" 
              style="padding: 0.55rem 0.85rem; cursor: pointer;" 
            />
          </div>
          <div style="display: flex; gap: 0.65rem; align-items: flex-end; flex-wrap: wrap; margin-top: 1.25rem;">
            <button type="button" id="btn-preview-csv" class="btn btn-primary" style="padding: 0.7rem 1.35rem; font-size: 13px;">
              Preview CSV Import 📋
            </button>
          </div>
        </div>

        <!-- Import Preview Panel -->
        <div id="faculty-import-preview-panel" style="display: none; margin-top: 1.25rem;"></div>

        <!-- Final Import Result Panel -->
        <div id="faculty-import-result-panel" style="display: none; margin-top: 1.25rem;"></div>
      </div>

      <!-- Faculty Management Roster Table Section -->
      <div class="card" style="margin-top: 2rem; padding: 1.5rem;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1rem; flex-wrap: wrap; gap: 0.75rem;">
          <div>
            <h3 style="margin: 0;">Faculty Roster (${participants.length})</h3>
            <span style="font-size: 12px; color: #94a3b8;">Pre-approved faculty stored in PostgreSQL • Official SPC IDs serve as login passwords</span>
          </div>

          <input 
            type="text" 
            id="admin-search-roster" 
            class="form-input" 
            placeholder="Search by Name, Email, or SPC ID..." 
            style="width: 280px; font-size: 13px;" 
          />
        </div>

        <div style="overflow-x: auto;">
          <table class="admin-roster-table" style="width: 100%; border-collapse: collapse; text-align: left; font-size: 13px;">
            <thead>
              <tr style="border-bottom: 2px solid rgba(212, 175, 55, 0.3); color: var(--color-gold-champagne);">
                <th style="padding: 0.75rem;">SPC ID</th>
                <th style="padding: 0.75rem;">Faculty Name</th>
                <th style="padding: 0.75rem;">Email Address</th>
                <th style="padding: 0.75rem;">Department</th>
                <th style="padding: 0.75rem;">Wishlist</th>
                <th style="padding: 0.75rem;">Reveal Status</th>
                <th style="padding: 0.75rem; text-align: right;">Actions</th>
              </tr>
            </thead>
            <tbody id="admin-roster-tbody">
              ${participants.length === 0 ? `
                <tr>
                  <td colspan="7" style="padding: 2rem; text-align: center; color: #94a3b8;">
                    No faculty records added yet. Use <strong>Manage Faculty / Import Faculty</strong> above to upload your CSV file!
                  </td>
                </tr>
              ` : participants.map((p) => {
                const spcId = p.spc_id || p.participant_id;
                const isActive = p.account_status !== 'inactive';
                return `
                  <tr style="border-bottom: 1px solid rgba(255, 255, 255, 0.07);">
                    <td style="padding: 0.75rem; font-family: monospace; font-weight: 700; color: var(--color-gold-champagne); white-space: nowrap;">
                      ${escapeHtml(spcId)}
                      ${!isActive ? '<span style="display:inline-block;margin-left:4px;font-size:10px;color:#fca5a5;">(Inactive)</span>' : ''}
                    </td>
                    <td style="padding: 0.75rem; font-weight: 600; color: #ffffff;">${escapeHtml(p.full_name)}</td>
                    <td style="padding: 0.75rem; color: #cbd5e1;">${escapeHtml(p.email)}</td>
                    <td style="padding: 0.75rem; color: #94a3b8;">${escapeHtml(p.department || 'College Faculty')}</td>
                    <td style="padding: 0.75rem; color: #94a3b8; max-width: 180px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${escapeHtml(p.gift_preference || '')}">
                      ${escapeHtml(p.gift_preference || '—')}
                    </td>
                    <td style="padding: 0.75rem;">
                      ${p.has_revealed ? `
                        <span style="display: inline-block; padding: 2px 8px; border-radius: 12px; background: rgba(34, 197, 94, 0.15); color: #86efac; font-size: 11px;">
                          ✓ Revealed (${p.reveal_count || 1}x)
                        </span>
                      ` : `
                        <span style="display: inline-block; padding: 2px 8px; border-radius: 12px; background: rgba(148, 163, 184, 0.15); color: #94a3b8; font-size: 11px;">
                          Pending
                        </span>
                      `}
                    </td>
                    <td style="padding: 0.75rem; text-align: right; white-space: nowrap;">
                      <button type="button" class="btn-table-action btn-edit-faculty" data-faculty-id="${escapeHtml(p.id)}">
                        Edit ✏️
                      </button>
                      ${canModifyRoster ? `
                        <button type="button" class="btn-table-action btn-delete-faculty" data-faculty-id="${escapeHtml(p.id)}" data-faculty-name="${escapeHtml(p.full_name)}" style="margin-left: 0.35rem; border-color: rgba(239, 68, 68, 0.4); color: #fca5a5;">
                          Remove
                        </button>
                      ` : ''}
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <!-- TASK 4: DEDICATED RESET DATABASE SECTION -->
      <div class="card" style="margin-top: 2rem; padding: 1.75rem; border: 1px solid rgba(239, 68, 68, 0.4); background: radial-gradient(circle at top left, rgba(239, 68, 68, 0.08) 0%, rgba(15, 28, 56, 0.95) 100%); border-radius: 12px;">
        <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 1rem;">
          <div>
            <div style="display: flex; align-items: center; gap: 0.5rem; margin-bottom: 0.35rem;">
              <span style="font-size: 1.25rem;">⚠️</span>
              <h3 style="margin: 0; color: #f87171; font-family: var(--font-display);">Emergency Database & Event Reset</h3>
              <span style="font-size: 11px; text-transform: uppercase; background: rgba(239, 68, 68, 0.2); border: 1px solid rgba(239, 68, 68, 0.5); color: #fca5a5; padding: 2px 8px; border-radius: 4px;">
                Sensitive Action
              </span>
            </div>
            <p style="font-size: 0.88rem; color: #cbd5e1; margin: 0; line-height: 1.5; max-width: 780px;">
              Permanently clears generated Secret Santa pairings and reveal progress, returning the event to intake state. 
              <strong>An automatic, verifiable database snapshot is saved before any deletion.</strong> 
              Administrator credentials, environment configuration, and database structures are never deleted.
            </p>
          </div>

          <button id="btn-admin-reset-trigger" class="btn btn-secondary" style="border-color: #ef4444; color: #f87171; white-space: nowrap; padding: 0.65rem 1.25rem;">
            Open Reset Database Panel ⚙️
          </button>
        </div>
      </div>
    </div>
  `;

  // Attach Admin Handlers
  document.getElementById('btn-admin-logout').onclick = async () => {
    await authService.logout();
    showToast('Administrator logged out.', 'info');
  };

  // Search filter
  const searchInput = document.getElementById('admin-search-roster');
  if (searchInput) {
    searchInput.oninput = (e) => {
      const q = e.target.value.toLowerCase();
      const rows = document.querySelectorAll('#admin-roster-tbody tr');
      rows.forEach((row) => {
        const text = row.textContent.toLowerCase();
        row.style.display = text.includes(q) ? '' : 'none';
      });
    };
  }

  // Sample CSV Template Download
  const sampleCsvBtn = document.getElementById('btn-download-sample-csv');
  if (sampleCsvBtn) {
    sampleCsvBtn.onclick = () => {
      const sample = [
        'Faculty Name,Email Address,SPC ID',
        'Anandhu,anandhu@college.edu,SPC001',
        'Rahul,rahul@college.edu,SPC002',
        'Anjali,anjali@college.edu,SPC003',
      ].join('\r\n');
      const blob = new Blob(['\uFEFF' + sample], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'faculty_import_template.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    };
  }

  // CSV Import Preview & Confirm Handlers
  let stagedCsvText = null;
  let stagedFileName = '';
  const csvFileInput = document.getElementById('faculty-csv-file');
  const previewCsvBtn = document.getElementById('btn-preview-csv');
  const previewPanel = document.getElementById('faculty-import-preview-panel');
  const resultPanel = document.getElementById('faculty-import-result-panel');

  const runCsvPreview = async () => {
    const file = csvFileInput?.files?.[0];
    if (!file) {
      showToast('Please select an Excel CSV file (.csv) first.', 'error');
      return;
    }

    try {
      previewCsvBtn.disabled = true;
      previewCsvBtn.innerHTML = '<span class="button-spinner"></span> Parsing CSV...';
      if (resultPanel) resultPanel.style.display = 'none';

      const text = await file.text();
      stagedCsvText = text;
      stagedFileName = file.name;

      const preview = await databaseService.previewFacultyCsv(text, file.name);
      renderImportPreviewPanel(previewPanel, preview, file.name, event.drawLocked, async () => {
        const confirmBtn = document.getElementById('btn-confirm-csv-import');
        if (!confirmBtn) return;
        try {
          confirmBtn.disabled = true;
          confirmBtn.innerHTML = '<span class="button-spinner"></span> Saving Valid Faculty...';
          const result = await databaseService.confirmFacultyCsv(stagedCsvText, stagedFileName);
          showToast(result.message, 'success');
          previewPanel.style.display = 'none';
          renderImportResultPanel(resultPanel, result);
          // Refresh panel roster after slight pause or directly keep result visible
          const [updatedDash, updatedParts] = await Promise.all([
            databaseService.getAdminDashboard(),
            databaseService.getParticipants(),
          ]);
          const tbody = document.getElementById('admin-roster-tbody');
          if (tbody) {
            renderAdminPanel(container, currentUser).then(() => {
              const postResultPanel = document.getElementById('faculty-import-result-panel');
              if (postResultPanel) renderImportResultPanel(postResultPanel, result);
            });
          } else if (updatedDash || updatedParts) {
            renderAdminPanel(container, currentUser);
          }
        } catch (err) {
          showToast(err.message, 'error');
          confirmBtn.disabled = false;
          confirmBtn.textContent = `Confirm & Save ${preview.validCount} Valid Record(s) ✓`;
        }
      }, () => {
        stagedCsvText = null;
        if (csvFileInput) csvFileInput.value = '';
        previewPanel.style.display = 'none';
      });
    } catch (err) {
      showToast(err.message, 'error');
      previewPanel.style.display = 'block';
      previewPanel.innerHTML = `
        <div style="background: rgba(220, 38, 38, 0.16); border: 1px solid rgba(239, 68, 68, 0.45); border-radius: 8px; padding: 0.9rem 1rem; color: #fecaca; font-size: 13px;">
          ⚠️ <strong>CSV Parse Error:</strong> ${escapeHtml(err.message)}
        </div>
      `;
    } finally {
      if (previewCsvBtn) {
        previewCsvBtn.disabled = false;
        previewCsvBtn.textContent = 'Preview CSV Import 📋';
      }
    }
  };

  if (previewCsvBtn) {
    previewCsvBtn.onclick = runCsvPreview;
  }
  if (csvFileInput) {
    csvFileInput.onchange = () => {
      if (csvFileInput.files && csvFileInput.files[0]) {
        runCsvPreview();
      }
    };
  }

  // Edit Faculty Row Buttons
  const participantById = new Map(participants.map((p) => [String(p.id), p]));
  document.querySelectorAll('.btn-edit-faculty').forEach((btn) => {
    btn.onclick = () => {
      const id = btn.getAttribute('data-faculty-id');
      const faculty = participantById.get(String(id));
      if (faculty) {
        showEditFacultyModal(faculty, () => renderAdminPanel(container, currentUser));
      }
    };
  });

  // Remove Faculty Row Buttons (when unlocked & not live)
  document.querySelectorAll('.btn-delete-faculty').forEach((btn) => {
    btn.onclick = async () => {
      const id = btn.getAttribute('data-faculty-id');
      const name = btn.getAttribute('data-faculty-name') || 'this faculty member';
      if (!confirm(`Remove ${name} from the faculty roster?`)) return;
      try {
        btn.disabled = true;
        const res = await databaseService.deleteFaculty(id);
        showToast(res.message, 'success');
        renderAdminPanel(container, currentUser);
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
      }
    };
  });

  // STEP 1: Close Registration
  const closeRegBtn = document.getElementById('btn-admin-close-reg');
  if (closeRegBtn) {
    closeRegBtn.onclick = async () => {
      if (!confirm(`Close registration / finalize faculty roster for The Evergreen Express? Current eligible participants: ${count}. Once closed, you can generate the Secret Santa draw.`)) {
        return;
      }
      try {
        closeRegBtn.disabled = true;
        closeRegBtn.textContent = 'Closing Registration...';
        const res = await databaseService.closeRegistration();
        showToast(res.message, 'success');
        renderAdminPanel(container, currentUser);
      } catch (err) {
        showToast(err.message, 'error');
        closeRegBtn.disabled = false;
        closeRegBtn.textContent = '1. Close Registration 🔒';
      }
    };
  }

  // STEP 1 (Alt): Re-open Registration
  const openRegBtn = document.getElementById('btn-admin-open-reg');
  if (openRegBtn) {
    openRegBtn.onclick = async () => {
      try {
        openRegBtn.disabled = true;
        openRegBtn.textContent = 'Opening...';
        const res = await databaseService.openRegistration();
        showToast(res.message, 'success');
        renderAdminPanel(container, currentUser);
      } catch (err) {
        showToast(err.message, 'error');
        openRegBtn.disabled = false;
        openRegBtn.textContent = 'Re-open Registration 🔓';
      }
    };
  }

  // STEP 2: Generate Draw
  const generateDrawBtn = document.getElementById('btn-admin-generate-draw');
  if (generateDrawBtn) {
    generateDrawBtn.onclick = async () => {
      if (!confirm(`Generate Secret Santa assignments for all ${count} approved faculty participants? Every participant will be assigned exactly one recipient in a full derangement cycle with zero self-assignments.`)) {
        return;
      }
      try {
        generateDrawBtn.disabled = true;
        generateDrawBtn.textContent = 'Generating Derangement...';
        const res = await databaseService.generateDraw();
        showToast(res.message, 'success');
        renderAdminPanel(container, currentUser);
      } catch (err) {
        showToast(err.message, 'error');
        generateDrawBtn.disabled = false;
        generateDrawBtn.textContent = '2. Generate Secret Santa Draw 🎲';
      }
    };
  }

  // STEP 3: Lock Draw
  const lockDrawBtn = document.getElementById('btn-admin-lock-draw');
  if (lockDrawBtn) {
    lockDrawBtn.onclick = async () => {
      if (!confirm('Lock the Secret Santa draw permanently? Once locked, assignments cannot be regenerated and participants will receive these pairings when the journey begins.')) {
        return;
      }
      try {
        lockDrawBtn.disabled = true;
        lockDrawBtn.textContent = 'Locking Assignments...';
        const res = await databaseService.lockDraw();
        showToast(res.message, 'success');
        renderAdminPanel(container, currentUser);
      } catch (err) {
        showToast(err.message, 'error');
        lockDrawBtn.disabled = false;
        lockDrawBtn.textContent = '3. Lock Secret Santa Draw 🔒';
      }
    };
  }

  // STEP 4: Start Event
  const startEventBtn = document.getElementById('btn-admin-start-event');
  if (startEventBtn) {
    startEventBtn.onclick = async () => {
      if (!confirm('Start THE EVERGREEN EXPRESS? The event will become LIVE immediately and all imported faculty members will be able to log in and reveal their recipient.')) {
        return;
      }
      try {
        startEventBtn.disabled = true;
        startEventBtn.textContent = 'Departing Station...';
        const res = await databaseService.startEvent();
        showToast(res.message, 'success');
        renderAdminPanel(container, currentUser);
      } catch (err) {
        showToast(err.message, 'error');
        startEventBtn.disabled = false;
        startEventBtn.textContent = '4. ▶ START THE EVERGREEN EXPRESS';
      }
    };
  }

  // End Event
  const endEventBtn = document.getElementById('btn-admin-end-event');
  if (endEventBtn) {
    endEventBtn.onclick = async () => {
      if (!confirm('Conclude the Secret Santa celebration?')) return;
      try {
        endEventBtn.disabled = true;
        endEventBtn.textContent = 'Ending Event...';
        const res = await databaseService.endEvent();
        showToast(res.message, 'info');
        renderAdminPanel(container, currentUser);
      } catch (err) {
        showToast(err.message, 'error');
        endEventBtn.disabled = false;
        endEventBtn.textContent = '⏹ End Celebration';
      }
    };
  }

  // View Pairings Modal
  const viewPairingsBtn = document.getElementById('btn-admin-view-pairings');
  if (viewPairingsBtn) {
    viewPairingsBtn.onclick = async () => {
      try {
        viewPairingsBtn.disabled = true;
        const data = await databaseService.getAssignments();
        viewPairingsBtn.disabled = false;
        showPairingsModal(data.assignments);
      } catch (err) {
        viewPairingsBtn.disabled = false;
        showToast(err.message, 'error');
      }
    };
  }

  // Reset Trigger Modal
  const resetBtn = document.getElementById('btn-admin-reset-trigger');
  if (resetBtn) {
    resetBtn.onclick = () => {
      showResetModal(event, () => renderAdminPanel(container, currentUser));
    };
  }
}

/**
 * Renders the CSV import preview panel before saving to PostgreSQL
 */
function renderImportPreviewPanel(panel, preview, fileName, drawLocked, onConfirm, onCancel) {
  if (!panel) return;
  panel.style.display = 'block';

  const validRows = preview.validRows || [];
  const rejectedRows = preview.rejectedRows || [];

  panel.innerHTML = `
    <div style="background: rgba(10, 18, 38, 0.85); border: 1px solid rgba(212, 175, 55, 0.4); border-radius: 10px; padding: 1.25rem;">
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.75rem; margin-bottom: 1rem;">
        <div>
          <h4 style="margin: 0; color: var(--color-gold-champagne); font-family: var(--font-display);">
            CSV Import Preview — ${escapeHtml(fileName)}
          </h4>
          <div style="font-size: 12px; color: #cbd5e1; margin-top: 4px;">
            Total Rows: <strong>${preview.totalRows}</strong> •
            <span style="color: #86efac;">Ready to Import: <strong>${preview.validCount}</strong></span> •
            <span style="color: ${preview.rejectedCount > 0 ? '#fca5a5' : '#94a3b8'};">Rejected: <strong>${preview.rejectedCount}</strong></span>
          </div>
        </div>
        <div style="display: flex; gap: 0.65rem; flex-wrap: wrap;">
          <button type="button" id="btn-cancel-csv-preview" class="btn btn-secondary" style="padding: 0.55rem 1rem; font-size: 12px;">
            Clear Preview
          </button>
          <button type="button" id="btn-confirm-csv-import" class="btn btn-primary" style="padding: 0.55rem 1.25rem; font-size: 12px;" ${validRows.length === 0 || drawLocked ? 'disabled' : ''}>
            Confirm & Save ${validRows.length} Valid Record(s) ✓
          </button>
        </div>
      </div>

      ${validRows.length > 0 ? `
        <div style="margin-bottom: ${rejectedRows.length > 0 ? '1rem' : '0'};">
          <div style="font-size: 12px; font-weight: 600; color: #86efac; margin-bottom: 0.45rem;">
            ✓ Valid Records Ready to Save (${validRows.length})
          </div>
          <div style="max-height: 220px; overflow: auto; border: 1px solid rgba(34, 197, 94, 0.25); border-radius: 8px;">
            <table style="width: 100%; border-collapse: collapse; font-size: 12.5px; text-align: left;">
              <thead>
                <tr style="background: rgba(34, 197, 94, 0.1); color: #86efac;">
                  <th style="padding: 0.5rem 0.65rem;">Row</th>
                  <th style="padding: 0.5rem 0.65rem;">Faculty Name</th>
                  <th style="padding: 0.5rem 0.65rem;">Email Address</th>
                  <th style="padding: 0.5rem 0.65rem;">SPC ID</th>
                </tr>
              </thead>
              <tbody>
                ${validRows.map((r) => `
                  <tr style="border-top: 1px solid rgba(255, 255, 255, 0.06);">
                    <td style="padding: 0.45rem 0.65rem; color: #94a3b8;">#${r.rowNumber}</td>
                    <td style="padding: 0.45rem 0.65rem; color: #ffffff; font-weight: 600;">${escapeHtml(r.fullName)}</td>
                    <td style="padding: 0.45rem 0.65rem; color: #cbd5e1;">${escapeHtml(r.email)}</td>
                    <td style="padding: 0.45rem 0.65rem; font-family: monospace; color: var(--color-gold-champagne); font-weight: 700;">${escapeHtml(r.spcId)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      ` : ''}

      ${rejectedRows.length > 0 ? `
        <div>
          <div style="font-size: 12px; font-weight: 600; color: #fca5a5; margin-bottom: 0.45rem;">
            ⚠️ Rejected Records (${rejectedRows.length}) — Will Be Skipped
          </div>
          <div style="max-height: 220px; overflow: auto; border: 1px solid rgba(239, 68, 68, 0.3); border-radius: 8px;">
            <table style="width: 100%; border-collapse: collapse; font-size: 12.5px; text-align: left;">
              <thead>
                <tr style="background: rgba(239, 68, 68, 0.12); color: #fca5a5;">
                  <th style="padding: 0.5rem 0.65rem;">Row</th>
                  <th style="padding: 0.5rem 0.65rem;">Faculty Name</th>
                  <th style="padding: 0.5rem 0.65rem;">Email Address</th>
                  <th style="padding: 0.5rem 0.65rem;">SPC ID</th>
                  <th style="padding: 0.5rem 0.65rem;">Reason</th>
                </tr>
              </thead>
              <tbody>
                ${rejectedRows.map((r) => `
                  <tr style="border-top: 1px solid rgba(255, 255, 255, 0.06);">
                    <td style="padding: 0.45rem 0.65rem; color: #94a3b8;">#${r.rowNumber}</td>
                    <td style="padding: 0.45rem 0.65rem; color: #e2e8f0;">${escapeHtml(r.fullName || '—')}</td>
                    <td style="padding: 0.45rem 0.65rem; color: #cbd5e1;">${escapeHtml(r.email || '—')}</td>
                    <td style="padding: 0.45rem 0.65rem; font-family: monospace; color: #fde047;">${escapeHtml(r.spcId || '—')}</td>
                    <td style="padding: 0.45rem 0.65rem; color: #fca5a5;">${escapeHtml(r.reason)}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      ` : ''}
    </div>
  `;

  document.getElementById('btn-cancel-csv-preview').onclick = onCancel;
  const confirmBtn = document.getElementById('btn-confirm-csv-import');
  if (confirmBtn) confirmBtn.onclick = onConfirm;
}

/**
 * Renders final import summary showing saved and rejected rows with reasons
 */
function renderImportResultPanel(panel, result) {
  if (!panel) return;
  panel.style.display = 'block';

  const rejected = result.rejectedRecords || [];
  panel.innerHTML = `
    <div style="background: rgba(15, 28, 56, 0.9); border: 1px solid ${result.importedCount > 0 ? 'rgba(34, 197, 94, 0.45)' : 'rgba(245, 158, 11, 0.45)'}; border-radius: 10px; padding: 1.15rem;">
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; margin-bottom: ${rejected.length > 0 ? '0.85rem' : '0'};">
        <div style="font-size: 13.5px; color: #ffffff;">
          <strong style="color: #86efac;">✓ Import Complete:</strong>
          Saved <strong>${result.importedCount}</strong> faculty member(s) • Rejected <strong>${result.rejectedCount}</strong> record(s).
        </div>
        <button type="button" id="btn-dismiss-import-result" class="btn btn-secondary" style="padding: 0.3rem 0.7rem; font-size: 11px;">
          Dismiss
        </button>
      </div>
      ${rejected.length > 0 ? `
        <div style="max-height: 180px; overflow: auto; border: 1px solid rgba(239, 68, 68, 0.3); border-radius: 8px;">
          <table style="width: 100%; border-collapse: collapse; font-size: 12px; text-align: left;">
            <thead>
              <tr style="background: rgba(239, 68, 68, 0.12); color: #fca5a5;">
                <th style="padding: 0.45rem 0.65rem;">Row</th>
                <th style="padding: 0.45rem 0.65rem;">Faculty</th>
                <th style="padding: 0.45rem 0.65rem;">SPC ID</th>
                <th style="padding: 0.45rem 0.65rem;">Rejection Reason</th>
              </tr>
            </thead>
            <tbody>
              ${rejected.map((r) => `
                <tr style="border-top: 1px solid rgba(255, 255, 255, 0.06);">
                  <td style="padding: 0.4rem 0.65rem; color: #94a3b8;">#${r.rowNumber}</td>
                  <td style="padding: 0.4rem 0.65rem; color: #e2e8f0;">${escapeHtml(r.fullName || r.email || '—')}</td>
                  <td style="padding: 0.4rem 0.65rem; font-family: monospace; color: #fde047;">${escapeHtml(r.spcId || '—')}</td>
                  <td style="padding: 0.4rem 0.65rem; color: #fca5a5;">${escapeHtml(r.reason)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      ` : ''}
    </div>
  `;

  document.getElementById('btn-dismiss-import-result').onclick = () => {
    panel.style.display = 'none';
  };
}

/**
 * Edit Faculty Details Modal (Admin Only)
 */
function showEditFacultyModal(faculty, onUpdated) {
  let modal = document.getElementById('edit-faculty-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'edit-faculty-modal';
    modal.className = 'modal-backdrop active';
    document.body.appendChild(modal);
  }

  const spcIdVal = faculty.spc_id || faculty.participant_id || '';
  modal.classList.add('active');
  modal.innerHTML = `
    <div class="modal-window" style="max-width: 500px;">
      <button id="btn-close-edit-faculty" class="modal-close-btn">&times;</button>
      <div class="modal-header" style="margin-bottom: 1.25rem;">
        <div style="font-size: 1.75rem; margin-bottom: 0.35rem;">✏️</div>
        <h2>Update Faculty Details</h2>
        <p class="modal-subtitle">Modify approved faculty record in PostgreSQL</p>
      </div>
      <form id="form-edit-faculty">
        <div class="form-group">
          <label class="form-label" for="edit-faculty-name">Faculty Name</label>
          <input type="text" id="edit-faculty-name" class="form-input" value="${escapeHtml(faculty.full_name)}" required />
        </div>
        <div class="form-group">
          <label class="form-label" for="edit-faculty-email">Email Address</label>
          <input type="email" id="edit-faculty-email" class="form-input" value="${escapeHtml(faculty.email)}" required />
        </div>
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem;">
          <div class="form-group">
            <label class="form-label" for="edit-faculty-spc-id">Official SPC ID</label>
            <input type="text" id="edit-faculty-spc-id" class="form-input" value="${escapeHtml(spcIdVal)}" required style="font-family: monospace; text-transform: uppercase;" />
          </div>
          <div class="form-group">
            <label class="form-label" for="edit-faculty-status">Account Status</label>
            <select id="edit-faculty-status" class="form-select">
              <option value="active" ${faculty.account_status !== 'inactive' ? 'selected' : ''}>Active</option>
              <option value="inactive" ${faculty.account_status === 'inactive' ? 'selected' : ''}>Inactive</option>
            </select>
          </div>
        </div>
        <div class="form-group">
          <label class="form-label" for="edit-faculty-dept">Department</label>
          <input type="text" id="edit-faculty-dept" class="form-input" value="${escapeHtml(faculty.department || 'College Faculty')}" />
        </div>
        <div style="display: flex; gap: 0.75rem; justify-content: flex-end; margin-top: 1.25rem;">
          <button type="button" id="btn-cancel-edit-faculty" class="btn btn-secondary">Cancel</button>
          <button type="submit" id="btn-save-edit-faculty" class="btn btn-primary">Save Changes ✓</button>
        </div>
      </form>
    </div>
  `;

  const close = () => modal.classList.remove('active');
  document.getElementById('btn-close-edit-faculty').onclick = close;
  document.getElementById('btn-cancel-edit-faculty').onclick = close;

  document.getElementById('form-edit-faculty').onsubmit = async (e) => {
    e.preventDefault();
    const saveBtn = document.getElementById('btn-save-edit-faculty');
    const payload = {
      fullName: document.getElementById('edit-faculty-name').value.trim(),
      email: document.getElementById('edit-faculty-email').value.trim().toLowerCase(),
      spcId: document.getElementById('edit-faculty-spc-id').value.trim().toUpperCase(),
      accountStatus: document.getElementById('edit-faculty-status').value,
      department: document.getElementById('edit-faculty-dept').value.trim() || 'College Faculty',
    };

    try {
      saveBtn.disabled = true;
      saveBtn.innerHTML = '<span class="button-spinner"></span> Saving...';
      const res = await databaseService.updateFaculty(faculty.id, payload);
      showToast(res.message, 'success');
      close();
      if (onUpdated) onUpdated();
    } catch (err) {
      showToast(err.message, 'error');
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save Changes ✓';
    }
  };
}

/**
 * Confidential Pairings Inspector Modal (Admin Only)
 */
function showPairingsModal(assignments) {
  let modal = document.getElementById('pairings-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'pairings-modal';
    modal.className = 'modal-backdrop active';
    document.body.appendChild(modal);
  }

  modal.classList.add('active');
  modal.innerHTML = `
    <div class="modal-window" style="max-width: 760px; max-height: 85vh; display: flex; flex-direction: column;">
      <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid rgba(212, 175, 55, 0.3); padding-bottom: 0.75rem; margin-bottom: 1rem;">
        <div>
          <h2 style="font-family: var(--font-display); color: var(--color-gold-champagne); margin: 0;">Secret Santa Assignments List</h2>
          <span style="font-size: 12px; color: #f87171;">CONFIDENTIAL • Strictly for Administration</span>
        </div>
        <button id="btn-close-pairings" class="modal-close-btn">&times;</button>
      </div>

      <div style="overflow-y: auto; flex: 1;">
        <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
          <thead>
            <tr style="border-bottom: 2px solid rgba(212, 175, 55, 0.3); color: var(--color-gold-champagne);">
              <th style="padding: 0.6rem;">Giver (Secret Santa)</th>
              <th style="padding: 0.6rem; text-align: center;">→</th>
              <th style="padding: 0.6rem;">Recipient</th>
              <th style="padding: 0.6rem;">Status</th>
            </tr>
          </thead>
          <tbody>
            ${assignments.length === 0 ? `
              <tr><td colspan="4" style="text-align: center; padding: 2rem; color: #94a3b8;">No assignments generated yet.</td></tr>
            ` : assignments.map(a => `
              <tr style="border-bottom: 1px solid rgba(255,255,255,0.06);">
                <td style="padding: 0.6rem;">
                  <strong>${escapeHtml(a.giver_name)}</strong> <span style="font-family: monospace; color: var(--color-gold-champagne);">(${escapeHtml(a.giver_id)})</span>
                </td>
                <td style="padding: 0.6rem; text-align: center; color: var(--color-gold-champagne);">➔</td>
                <td style="padding: 0.6rem;">
                  <strong>${escapeHtml(a.recipient_name)}</strong> <span style="font-family: monospace; color: var(--color-gold-champagne);">(${escapeHtml(a.recipient_id)})</span>
                </td>
                <td style="padding: 0.6rem;">
                  ${a.is_revealed ? '<span style="color: #4ade80;">✓ Revealed</span>' : '<span style="color: #94a3b8;">Unrevealed</span>'}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>

      <div style="margin-top: 1rem; border-top: 1px solid rgba(255,255,255,0.1); padding-top: 0.75rem; text-align: right;">
        <button id="btn-print-pairings" class="btn btn-secondary" style="margin-right: 0.5rem;">Print Roster 🖨️</button>
        <button id="btn-dismiss-pairings" class="btn btn-primary">Done</button>
      </div>
    </div>
  `;

  document.getElementById('btn-close-pairings').onclick = () => modal.classList.remove('active');
  document.getElementById('btn-dismiss-pairings').onclick = () => modal.classList.remove('active');
  document.getElementById('btn-print-pairings').onclick = () => window.print();
}

/**
 * Protected Emergency Database Reset Modal (Task 4)
 */
function showResetModal(eventState, onResetSuccess) {
  let modal = document.getElementById('reset-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'reset-modal';
    modal.className = 'modal-backdrop active';
    document.body.appendChild(modal);
  }

  const isLive = eventState && eventState.eventStatus === 'active';

  modal.classList.add('active');
  modal.innerHTML = `
    <div class="modal-window" style="max-width: 520px; border: 2px solid #ef4444; background: radial-gradient(circle at top, #1e1b2e 0%, #0c0a17 100%);">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.75rem;">
        <h2 style="color: #ef4444; margin: 0; font-size: 1.4rem;">⚠️ Reset Database & Event</h2>
        <button id="btn-close-reset-modal" class="modal-close-btn">&times;</button>
      </div>

      ${isLive ? `
        <div style="background: rgba(239, 68, 68, 0.2); border-left: 4px solid #ef4444; padding: 12px 14px; border-radius: 6px; margin-bottom: 1.25rem;">
          <strong style="color: #fca5a5;">⛔ RESET NOT PERMITTED WHILE EVENT IS LIVE</strong>
          <p style="margin: 4px 0 0 0; font-size: 12px; color: #fecaca;">
            The Evergreen Express is currently active. To prevent accidental disruption to participants, you must first click <strong>"End Celebration"</strong> before performing a reset.
          </p>
        </div>
      ` : `
        <div style="background: rgba(245, 158, 11, 0.15); border-left: 4px solid #f59e0b; padding: 10px 12px; border-radius: 6px; margin-bottom: 1.25rem;">
          <strong style="color: #fde047; font-size: 13px;">🛡️ Automated Safety Snapshot Enabled</strong>
          <p style="margin: 2px 0 0 0; font-size: 12px; color: #cbd5e1;">
            A verified backup snapshot of the database will be created and saved in the <code>system_backups</code> table before any records are cleared.
          </p>
        </div>
      `}

      <p style="font-size: 13px; color: #cbd5e1; line-height: 1.5; margin-bottom: 1.25rem;">
        This action will permanently delete all generated Secret Santa pairings, reset reveal progress, and return the event to <strong>Open & Pending</strong>.
      </p>

      <div style="margin-bottom: 1.25rem; background: rgba(0,0,0,0.25); border: 1px solid rgba(255,255,255,0.1); border-radius: 8px; padding: 12px;">
        <label style="display: flex; align-items: center; gap: 0.5rem; font-size: 13px; color: #ffffff; cursor: pointer;">
          <input type="checkbox" id="reset-include-participants" />
          <span>Also delete imported faculty accounts (Full Reset)</span>
        </label>
        <span style="display: block; font-size: 11px; color: #94a3b8; margin-top: 4px; margin-left: 24px;">
          Unchecked (Recommended): Preserves faculty SPC ID records. Checked: Deletes faculty records too.
        </span>
      </div>

      <div class="form-group" style="margin-bottom: 1rem;">
        <label class="form-label" style="font-size: 12px;">Administrator Password</label>
        <div class="password-field-wrapper">
          <input type="password" id="reset-admin-pwd" class="form-input" placeholder="Enter admin password to authorize" ${isLive ? 'disabled' : ''} />
          <button type="button" class="password-toggle-btn" id="toggle-reset-admin-pwd" aria-label="Show password" title="Show password" ${isLive ? 'disabled' : ''}>
            ${EYE_ICONS.show}
          </button>
        </div>
      </div>

      <div class="form-group" style="margin-bottom: 1.5rem;">
        <label class="form-label" style="font-size: 12px;">
          Type confirmation phrase <code style="color: #f87171; background: rgba(239, 68, 68, 0.2); padding: 2px 6px; border-radius: 4px;">RESET_CONFIRM_EVERGREEN</code>:
        </label>
        <input type="text" id="reset-confirm-code" class="form-input" placeholder="RESET_CONFIRM_EVERGREEN" ${isLive ? 'disabled' : ''} />
      </div>

      <div style="display: flex; gap: 0.75rem; justify-content: flex-end;">
        <button id="btn-cancel-reset" class="btn btn-secondary">Cancel</button>
        <button id="btn-execute-reset" class="btn btn-crimson" ${isLive ? 'disabled' : ''}>
          Confirm & Execute Safe Reset ⚠️
        </button>
      </div>

      <!-- Verified Snapshots & Restoration Store -->
      <div id="reset-backups-container"></div>
    </div>
  `;

  document.getElementById('btn-close-reset-modal').onclick = () => modal.classList.remove('active');
  document.getElementById('btn-cancel-reset').onclick = () => modal.classList.remove('active');
  setupPasswordToggle('toggle-reset-admin-pwd', 'reset-admin-pwd');

  // Load and display recent snapshots
  const loadSnapshots = async () => {
    try {
      const backups = await databaseService.getBackups();
      const backupListContainer = document.getElementById('reset-backups-container');
      if (!backupListContainer) return;

      backupListContainer.innerHTML = `
        <div style="margin-top: 1.25rem; border-top: 1px solid rgba(255,255,255,0.1); padding-top: 1rem;">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.65rem;">
            <div style="font-size: 12px; text-transform: uppercase; letter-spacing: 1px; color: var(--color-gold-champagne); font-weight: 600;">
              📦 Available Verified Snapshots (${backups.length})
            </div>
            <button id="btn-save-manual-snapshot" class="btn btn-secondary" style="padding: 3px 8px; font-size: 11px;" ${isLive ? 'disabled' : ''}>
              + Save New Snapshot 💾
            </button>
          </div>
          ${backups.length === 0 ? `
            <div style="font-size: 12px; color: #94a3b8; text-align: center; padding: 0.75rem; background: rgba(0,0,0,0.2); border-radius: 6px;">
              No snapshots saved yet. Click "+ Save New Snapshot" to capture current database state.
            </div>
          ` : `
            <div style="max-height: 150px; overflow-y: auto; display: flex; flex-direction: column; gap: 0.5rem;">
              ${backups.map(b => {
                const pairsText = b.total_assignments !== null ? `${b.total_assignments} pairs` : 'Pairs not included';
                const facultyText = b.total_participants !== null ? `${b.total_participants} faculty` : 'Faculty not included';
                return `
                  <div style="background: rgba(0,0,0,0.3); border: 1px solid rgba(255,255,255,0.08); border-radius: 6px; padding: 8px 10px; display: flex; justify-content: space-between; align-items: center; font-size: 11.5px;">
                    <div>
                      <span style="font-family: monospace; color: var(--color-gold-light); font-weight: 700;">#${b.id.slice(0, 8)}</span>
                      <span style="color: #94a3b8; margin-left: 6px;">${new Date(b.created_at).toLocaleString()}</span>
                      <span style="color: #cbd5e1; margin-left: 6px;">(${pairsText}, ${facultyText})</span>
                    </div>
                    <button class="btn btn-secondary btn-restore-snapshot" data-backup-id="${b.id}" style="padding: 3px 8px; font-size: 11px;" ${isLive ? 'disabled' : ''}>
                      Restore 🔄
                    </button>
                  </div>
                `;
              }).join('')}
            </div>
          `}
        </div>
      `;

      // Attach manual snapshot save handler
      const saveBtn = document.getElementById('btn-save-manual-snapshot');
      if (saveBtn) {
        saveBtn.onclick = async () => {
          try {
            saveBtn.disabled = true;
            saveBtn.textContent = 'Saving Snapshot...';
            const res = await databaseService.createBackup();
            showToast(res.message, 'success');
            await loadSnapshots();
          } catch (e) {
            showToast(e.message, 'error');
            saveBtn.disabled = false;
            saveBtn.textContent = '+ Save New Snapshot 💾';
          }
        };
      }

      // Attach restore handlers
      backupListContainer.querySelectorAll('.btn-restore-snapshot').forEach(btn => {
        btn.onclick = async () => {
          const backupId = btn.getAttribute('data-backup-id');
          const pwd = prompt('Enter your Administrator Password to confirm restoring snapshot #' + backupId.slice(0, 8) + ':');
          if (!pwd) return;

          try {
            btn.disabled = true;
            btn.textContent = 'Restoring...';
            const res = await databaseService.restoreBackup(backupId, pwd);
            showToast(res.message, 'success');
            modal.classList.remove('active');
            if (onResetSuccess) onResetSuccess();
          } catch (e) {
            showToast(e.message, 'error');
            btn.disabled = false;
            btn.textContent = 'Restore 🔄';
          }
        };
      });
    } catch (e) {
      console.warn('Backup fetch notice:', e);
    }
  };

  loadSnapshots();

  const executeBtn = document.getElementById('btn-execute-reset');
  if (executeBtn && !isLive) {
    executeBtn.onclick = async () => {
      const pwd = document.getElementById('reset-admin-pwd').value.trim();
      const code = document.getElementById('reset-confirm-code').value.trim();
      const resetParticipants = document.getElementById('reset-include-participants').checked;

      if (!pwd) {
        showToast('Please enter your administrator password.', 'error');
        return;
      }

      if (code !== 'RESET_CONFIRM_EVERGREEN') {
        showToast('Please type RESET_CONFIRM_EVERGREEN exactly to confirm.', 'error');
        return;
      }

      try {
        executeBtn.disabled = true;
        executeBtn.textContent = 'Executing Safe Reset...';
        const res = await databaseService.confirmReset(pwd, code, resetParticipants);
        showToast(res.message, 'success');
        modal.classList.remove('active');
        if (onResetSuccess) onResetSuccess();
      } catch (err) {
        showToast(err.message, 'error');
        executeBtn.disabled = false;
        executeBtn.textContent = 'Confirm & Execute Safe Reset ⚠️';
      }
    };
  }
}
