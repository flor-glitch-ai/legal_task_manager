const fs = require('node:fs');
const path = require('node:path');
const { db, UPLOADS_DIR } = require('./database');
const { hashPassword } = require('../lib/auth');

function seedIfEmpty() {
  const roleCount = db.prepare('SELECT COUNT(*) AS cnt FROM roles').get().cnt;
  if (roleCount > 0) return;

  const insertRole = db.prepare(`
    INSERT INTO roles (name, slug, description, permissions_json)
    VALUES (?, ?, ?, ?)
  `);

  const roles = [
    [
      'Administrator',
      'admin',
      'Full system access, user & role management, system settings, and all firm records.',
      JSON.stringify({
        matters: ['create', 'read_all', 'update', 'archive', 'assign'],
        clients: ['create', 'read', 'update', 'delete'],
        documents: ['upload', 'read_all', 'download', 'delete'],
        tasks: ['create', 'read_all', 'update', 'delete'],
        calendar: ['create', 'read', 'update', 'delete'],
        team: ['create', 'read', 'update', 'deactivate'],
        reports: ['read'],
        settings: ['read', 'update'],
      }),
    ],
    [
      'Managing Partner',
      'managing_partner',
      'Monitor firm operations, view all matters and clients, assign lawyers, review reports.',
      JSON.stringify({
        matters: ['create', 'read_all', 'update', 'archive', 'assign'],
        clients: ['create', 'read', 'update'],
        documents: ['upload', 'read_all', 'download', 'delete'],
        tasks: ['create', 'read_all', 'update', 'delete'],
        calendar: ['create', 'read', 'update', 'delete'],
        team: ['read', 'update'],
        reports: ['read'],
        settings: ['read'],
      }),
    ],
    [
      'Lawyer',
      'lawyer',
      'View and manage assigned matters, upload legal documents, manage tasks and schedules.',
      JSON.stringify({
        matters: ['create', 'read_assigned', 'update_assigned'],
        clients: ['create', 'read', 'update'],
        documents: ['upload', 'read_assigned', 'download'],
        tasks: ['create', 'read_assigned', 'update'],
        calendar: ['create', 'read', 'update'],
        team: ['read'],
        reports: ['read_limited'],
        settings: [],
      }),
    ],
    [
      'Legal Assistant / Staff',
      'staff',
      'Assist with document organization, manage assigned tasks, schedules, and permitted matter info.',
      JSON.stringify({
        matters: ['read_permitted', 'update_permitted'],
        clients: ['read', 'update'],
        documents: ['upload', 'read_firm', 'download'],
        tasks: ['create', 'read_assigned', 'update'],
        calendar: ['create', 'read', 'update'],
        team: ['read'],
        reports: [],
        settings: [],
      }),
    ],
  ];

  for (const r of roles) insertRole.run(...r);

  const roleMap = {};
  for (const row of db.prepare('SELECT id, slug FROM roles').all()) {
    roleMap[row.slug] = row.id;
  }

  const defaultPass = hashPassword('LawFirm2026!');

  const insertUser = db.prepare(`
    INSERT INTO users (full_name, email, password_hash, role_id, title, department, phone, avatar_initials, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Active')
  `);

  const users = [
    ['Jordan Miller', 'jordan.miller@harborstone.law', defaultPass, roleMap.managing_partner, 'Managing Partner', 'Corporate & M&A', '+1 (415) 555-0101', 'JM'],
    ['Priya Shah', 'priya.shah@harborstone.law', defaultPass, roleMap.lawyer, 'Senior Litigation Counsel', 'Commercial Litigation', '+1 (415) 555-0102', 'PS'],
    ['Alex Chen', 'alex.chen@harborstone.law', defaultPass, roleMap.lawyer, 'Partner', 'Real Estate & Leasing', '+1 (415) 555-0103', 'AC'],
    ['Sam Rivera', 'sam.rivera@harborstone.law', defaultPass, roleMap.lawyer, 'Intellectual Property Counsel', 'IP & Technology', '+1 (415) 555-0104', 'SR'],
    ['Elena Vance', 'elena.vance@harborstone.law', defaultPass, roleMap.admin, 'Firm Administrator', 'Operations & IT', '+1 (415) 555-0105', 'EV'],
    ['Marcus Cole', 'marcus.cole@harborstone.law', defaultPass, roleMap.staff, 'Senior Paralegal', 'Litigation Support', '+1 (415) 555-0106', 'MC'],
  ];
  for (const u of users) insertUser.run(...u);

  const insertClient = db.prepare(`
    INSERT INTO clients (name, company_name, client_type, email, phone, address, tax_id, primary_contact, notes, status, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const clients = [
    ['Anderson Holdings', 'Anderson Holdings Inc.', 'Corporate', 'legal@andersonholdings.com', '+1 (415) 890-2100', '450 Market St, Suite 1800, San Francisco, CA', 'EIN 94-3829102', 'David Anderson (GC)', 'Key commercial litigation & corporate retainer client.', 'Active', 1],
    ['Oakridge Partners', 'Oakridge Capital Partners LLC', 'Corporate', 'counsel@oakridgepartners.com', '+1 (415) 890-3340', '101 California St, Floor 24, San Francisco, CA', 'EIN 82-1940221', 'Claire Bennett (VP)', 'Private equity M&A advisory.', 'Active', 1],
    ['Meridian Properties', 'Meridian Commercial Properties', 'Corporate', 'leasing@meridianprop.com', '+1 (650) 412-9080', '2000 University Ave, Palo Alto, CA', 'EIN 77-4029184', 'Robert Sterling', 'Commercial real estate portfolio.', 'Active', 3],
    ['Summit Health Group', 'Summit Health Systems', 'Corporate', 'hr-legal@summithealth.org', '+1 (415) 774-5520', '550 Parnassus Ave, San Francisco, CA', 'EIN 61-9920134', 'Dr. Nadia Patel', 'Employment and regulatory compliance.', 'Active', 2],
    ['Lumen Technologies', 'Lumen Technologies Corp.', 'Corporate', 'ip@lumentech.io', '+1 (408) 555-7810', '3900 Freedom Circle, Santa Clara, CA', 'EIN 91-3340192', 'Kevin Zhang (CTO)', 'Patent prosecution & trademark portfolio.', 'Active', 4],
    ['Vanguard Logistics', 'Vanguard Freight & Logistics', 'Corporate', 'compliance@vanguardlogistics.com', '+1 (510) 442-1190', '1200 Harbor Way, Oakland, CA', 'EIN 45-8812093', 'Teresa Morales', 'Supply chain & maritime contracts.', 'Active', 1],
    ['Dr. Arthur Pendelton', 'Individual', 'Individual', 'arthur.pendelton@gmail.com', '+1 (415) 332-8841', '88 Pacific Ave, San Francisco, CA', 'SSN-XXX-4419', 'Arthur Pendelton', 'Estate & executive compensation counsel.', 'Active', 1],
    ['Bayview Municipal Authority', 'City of Bayview', 'Government', 'attorney@bayview.gov', '+1 (415) 600-7100', '1 Civic Center Plaza, Bayview, CA', 'GOV-0921-CA', 'Hon. Sarah Jenkins', 'Public infrastructure procurement.', 'Prospect', 3],
  ];
  for (const c of clients) insertClient.run(...c);

  // Relative dates around current date (2026-11-29)
  const insertMatter = db.prepare(`
    INSERT INTO matters (title, reference_number, client_id, practice_area, case_type, status, priority, court_name, judge_name, opposing_counsel, description, next_hearing_date, opened_date, lead_lawyer_id, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const matters = [
    ['Anderson v. Northstar', 'LIT-2026-041', 1, 'Commercial Litigation', 'Litigation', 'Active', 'Urgent', 'U.S. District Court, N.D. Cal.', 'Hon. Patricia Vance', 'Morrison & Foerster LLP', 'Breach of commercial supply agreement and trade secret misappropriation claim.', '2026-11-27', '2026-08-14', 2, 1],
    ['Oakridge acquisition', 'COR-2026-038', 2, 'Corporate & M&A', 'Corporate', 'In Review', 'High', 'Delaware Court of Chancery', 'N/A (Transactional)', 'Skadden Arps', 'Cross-border asset purchase and equity rollover for Oakridge Capital Partners.', '2026-12-03', '2026-09-02', 1, 1],
    ['Meridian lease review', 'REA-2026-035', 3, 'Real Estate', 'Real Estate', 'Active', 'Medium', 'San Francisco Superior Court', 'N/A (Transactional)', 'Allen Matkins', 'Master commercial lease negotiation for 120,000 sq ft Class-A office space.', '2026-12-05', '2026-09-18', 3, 3],
    ['Summit employment', 'EMP-2026-031', 4, 'Employment Law', 'Employment', 'Active', 'High', 'California Labor Commissioner', 'ALJ Thomas Grant', 'Littler Mendelson', 'Executive severance dispute and multi-state wage & hour compliance audit.', '2026-12-08', '2026-09-25', 2, 2],
    ['Lumen IP portfolio', 'IP-2026-029', 5, 'Intellectual Property', 'IP & Patent', 'In Review', 'Medium', 'USPTO / PTAB', 'Examiner R. Holloway', 'Fish & Richardson', 'PCT patent prosecution and European trademark opposition defense.', '2026-12-12', '2026-10-01', 4, 4],
    ['Vanguard maritime dispute', 'LIT-2026-024', 6, 'Commercial Litigation', 'Litigation', 'Pending', 'High', 'U.S. District Court, E.D. Cal.', 'Hon. Marcus Webb', 'K&L Gates', 'Bill of lading demurrage dispute involving port delays in Oakland.', '2026-12-15', '2026-10-10', 2, 1],
    ['Pendelton executive trust', 'EST-2026-019', 7, 'Trusts & Estates', 'Advisory', 'Completed', 'Low', 'San Francisco Probate Court', 'N/A', 'None', 'Restructuring of family revocable living trust and equity grant planning.', '2026-11-10', '2026-07-05', 1, 1],
    ['Oakridge Series C financing', 'COR-2026-015', 2, 'Corporate & M&A', 'Corporate', 'On Hold', 'Medium', 'N/A', 'N/A', 'Cooley LLP', 'Preferred stock purchase agreement and investor rights amendment.', '2026-12-22', '2026-08-22', 1, 1],
    ['Anderson trademark renewal', 'IP-2026-011', 1, 'Intellectual Property', 'IP & Patent', 'Closed', 'Low', 'USPTO', 'N/A', 'None', 'Section 8 & 15 declaration of incontestability filed and accepted.', '2026-10-15', '2026-06-12', 4, 4],
  ];
  for (const m of matters) insertMatter.run(...m);

  const insertAssign = db.prepare(`
    INSERT INTO matter_assignments (matter_id, user_id, role_in_matter) VALUES (?, ?, ?)
  `);
  const assignments = [
    [1, 2, 'Lead Counsel'],
    [1, 6, 'Case Paralegal'],
    [1, 1, 'Supervising Partner'],
    [2, 1, 'Lead Partner'],
    [2, 3, 'Tax & Real Estate Support'],
    [3, 3, 'Lead Counsel'],
    [3, 6, 'Document Coordinator'],
    [4, 2, 'Lead Counsel'],
    [5, 4, 'Lead IP Counsel'],
    [6, 2, 'Lead Counsel'],
    [7, 1, 'Lead Partner'],
    [8, 1, 'Lead Partner'],
    [9, 4, 'Lead IP Counsel'],
  ];
  for (const a of assignments) insertAssign.run(...a);

  // Create real sample files in uploads/
  const sampleFiles = [
    {
      title: 'Motion to compel discovery.pdf',
      file_name: 'Motion to compel discovery.pdf',
      stored_name: 'seed-motion-compel.pdf',
      ext: 'pdf',
      mime: 'application/pdf',
      category: 'Court Filing',
      matter_id: 1,
      client_id: 1,
      uploaded_by: 2,
      access_level: 'Firm',
      content: '%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n4 0 obj << /Length 120 >> stream\nBT /F1 14 Tf 50 720 Td (HARBOR & STONE LLP - MOTION TO COMPEL DISCOVERY) Tj 0 -24 Td (Matter: Anderson v. Northstar | Ref: LIT-2026-041) Tj ET\nendstream endobj\n5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000241 00000 n \n0000000411 00000 n \ntrailer << /Size 6 /Root 1 0 R >>\nstartxref\n479\n%%EOF\n',
    },
    {
      title: 'Asset purchase agreement.docx',
      file_name: 'Asset purchase agreement.docx',
      stored_name: 'seed-asset-purchase.txt',
      ext: 'docx',
      mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      category: 'Contract',
      matter_id: 2,
      client_id: 2,
      uploaded_by: 1,
      access_level: 'Assigned Only',
      content: 'ASSET PURCHASE AGREEMENT\nBetween Oakridge Capital Partners LLC ("Buyer") and Target Holdings ("Seller")\nReference: COR-2026-038\n\nArticle I - Definitions\n1.1 Purchased Assets...\nArticle II - Purchase Price and Closing...\n',
    },
    {
      title: 'Lease agreement - final.pdf',
      file_name: 'Lease agreement - final.pdf',
      stored_name: 'seed-lease-final.pdf',
      ext: 'pdf',
      mime: 'application/pdf',
      category: 'Contract',
      matter_id: 3,
      client_id: 3,
      uploaded_by: 3,
      access_level: 'Firm',
      content: '%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n4 0 obj << /Length 115 >> stream\nBT /F1 14 Tf 50 720 Td (COMMERCIAL LEASE AGREEMENT - FINAL EXECUTION COPY) Tj 0 -24 Td (Matter: Meridian lease review | Ref: REA-2026-035) Tj ET\nendstream endobj\n5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000241 00000 n \n0000000406 00000 n \ntrailer << /Size 6 /Root 1 0 R >>\nstartxref\n474\n%%EOF\n',
    },
    {
      title: 'Witness list and notes.docx',
      file_name: 'Witness list and notes.docx',
      stored_name: 'seed-witness-list.txt',
      ext: 'docx',
      mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      category: 'Discovery',
      matter_id: 1,
      client_id: 1,
      uploaded_by: 6,
      access_level: 'Firm',
      content: 'WITNESS LIST AND DEPOSITION NOTES\nCase: Anderson v. Northstar (LIT-2026-041)\n\n1. David Anderson - CEO, Anderson Holdings\n2. Sarah Lin - Former VP Supply Chain\n3. Dr. Alan Meyers - Forensic Accounting Expert\n',
    },
    {
      title: 'Executive severance memo.pdf',
      file_name: 'Executive severance memo.pdf',
      stored_name: 'seed-severance-memo.pdf',
      ext: 'pdf',
      mime: 'application/pdf',
      category: 'Legal Memo',
      matter_id: 4,
      client_id: 4,
      uploaded_by: 2,
      access_level: 'Confidential',
      content: '%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n4 0 obj << /Length 110 >> stream\nBT /F1 14 Tf 50 720 Td (CONFIDENTIAL LEGAL MEMORANDUM - SUMMIT HEALTH) Tj 0 -24 Td (Matter: Summit employment | Ref: EMP-2026-031) Tj ET\nendstream endobj\n5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\nxref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000241 00000 n \n0000000401 00000 n \ntrailer << /Size 6 /Root 1 0 R >>\nstartxref\n469\n%%EOF\n',
    },
    {
      title: 'PCT Patent Claims Draft.docx',
      file_name: 'PCT Patent Claims Draft.docx',
      stored_name: 'seed-patent-claims.txt',
      ext: 'docx',
      mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      category: 'IP Filing',
      matter_id: 5,
      client_id: 5,
      uploaded_by: 4,
      access_level: 'Firm',
      content: 'PCT PATENT APPLICATION CLAIMS DRAFT\nClient: Lumen Technologies Corp.\nMatter: Lumen IP portfolio (IP-2026-029)\n\nClaim 1. A distributed optical switching architecture comprising...\n',
    },
  ];

  const insertDoc = db.prepare(`
    INSERT INTO documents (title, file_name, stored_name, file_ext, mime_type, file_size, category, matter_id, client_id, uploaded_by, access_level, description, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  sampleFiles.forEach((f, idx) => {
    const filePath = path.join(UPLOADS_DIR, f.stored_name);
    fs.writeFileSync(filePath, f.content, 'utf8');
    const size = Buffer.byteLength(f.content, 'utf8');
    const daysAgo = idx;
    const createdAt = new Date(Date.now() - daysAgo * 86400000).toISOString().replace('T', ' ').slice(0, 19);
    insertDoc.run(
      f.title,
      f.file_name,
      f.stored_name,
      f.ext,
      f.mime,
      size,
      f.category,
      f.matter_id,
      f.client_id,
      f.uploaded_by,
      f.access_level,
      `Official ${f.category} for matter`,
      createdAt
    );
  });

  // Tasks
  const insertTask = db.prepare(`
    INSERT INTO tasks (title, description, matter_id, assigned_to, created_by, priority, status, due_date)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const tasks = [
    ['File reply brief to Motion to Compel', 'Finalize exhibits B-E and file electronically via ECF.', 1, 2, 1, 'Urgent', 'In Progress', '2026-11-28'],
    ['Prepare closing checklist for Oakridge', 'Verify Delaware good standing certificates and officer signatures.', 2, 1, 1, 'High', 'Pending', '2026-12-01'],
    ['Review tenant improvement allowance clause', 'Cross-check capex schedule with Meridian property manager.', 3, 3, 3, 'Medium', 'Pending', '2026-12-03'],
    ['Compile wage audit spreadsheet', 'Coordinate with Summit HR for 2024-2026 payroll exports.', 4, 6, 2, 'High', 'In Progress', '2026-12-04'],
    ['Submit USPTO Office Action response', 'Incorporate prior art distinction arguments from CTO.', 5, 4, 4, 'High', 'Pending', '2026-12-06'],
    ['Index discovery production batch #4', 'Bates-stamp and upload 140 pages to matter repository.', 1, 6, 2, 'Medium', 'Completed', '2026-11-25'],
  ];
  for (const t of tasks) insertTask.run(...t);

  // Deadlines
  const insertDeadline = db.prepare(`
    INSERT INTO deadlines (title, matter_id, deadline_type, due_date, status, assigned_to, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const deadlines = [
    ['Discovery Motion Cutoff', 1, 'Court Deadline', '2026-11-27', 'Upcoming', 2, 'Overdue check - verify stipulation'],
    ['Oakridge Closing Date', 2, 'Closing Deadline', '2026-12-03', 'Upcoming', 1, 'Wire transfer cutoff 2:00 PM EST'],
    ['Meridian Lease Execution', 3, 'Contract Deadline', '2026-12-05', 'Upcoming', 3, 'Final signatures required'],
    ['Summit Labor Board Response', 4, 'Regulatory Filing', '2026-12-08', 'Upcoming', 2, 'Submit position statement'],
    ['PCT National Phase Deadline', 5, 'Statutory Deadline', '2026-12-12', 'Upcoming', 4, '30-month statutory bar'],
  ];
  for (const d of deadlines) insertDeadline.run(...d);

  // Hearings
  const insertHearing = db.prepare(`
    INSERT INTO hearings (title, matter_id, court_name, courtroom, judge_name, hearing_date, hearing_time, status, notes, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const hearings = [
    ['Motion to Compel Oral Argument', 1, 'U.S. District Court, N.D. Cal.', 'Courtroom 4, 17th Fl', 'Hon. Patricia Vance', '2026-12-02', '09:30', 'Scheduled', 'Bring physical binder of disputed discovery requests.', 2],
    ['Case Management Conference', 6, 'U.S. District Court, E.D. Cal.', 'Courtroom 2', 'Hon. Marcus Webb', '2026-12-15', '10:00', 'Scheduled', 'Initial Rule 26(f) conference.', 2],
    ['Labor Commissioner Pre-Hearing', 4, 'California Labor Commissioner', 'Hearing Room B', 'ALJ Thomas Grant', '2026-12-08', '13:30', 'Scheduled', 'Remote video appearance permitted.', 2],
  ];
  for (const h of hearings) insertHearing.run(...h);

  // Appointments
  const insertAppt = db.prepare(`
    INSERT INTO appointments (title, appointment_type, client_id, matter_id, organizer_id, start_datetime, end_datetime, location, notes, status)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const appts = [
    ['Oakridge Executive Closing Call', 'Client Consultation', 2, 2, 1, '2026-11-30 10:00', '2026-11-30 11:00', 'Zoom / Boardroom A', 'Walk through final funds flow memo.', 'Confirmed'],
    ['Anderson Witness Prep Session', 'Deposition', 1, 1, 2, '2026-12-01 14:00', '2026-12-01 16:30', 'Conference Room B', 'Prep David Anderson for Rule 30(b)(6) depo.', 'Confirmed'],
    ['Weekly Partner Case Review', 'Internal Meeting', null, null, 1, '2026-12-04 09:00', '2026-12-04 10:00', 'Main Conference Room', 'Review Q4 litigation pipeline and capacity.', 'Confirmed'],
  ];
  for (const a of appts) insertAppt.run(...a);

  // Notifications for all users
  const insertNotif = db.prepare(`
    INSERT INTO notifications (user_id, title, message, type, link_module, link_id, is_read, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 19);
  for (let uid = 1; uid <= 6; uid++) {
    insertNotif.run(uid, 'Upcoming Hearing: Anderson v. Northstar', 'Oral argument on Motion to Compel scheduled for Dec 2, 2026 at 09:30.', 'hearing', 'calendar', 1, 0, nowStr);
    insertNotif.run(uid, 'Approaching Deadline: Oakridge Closing', 'Oakridge acquisition closing deadline is Dec 3, 2026.', 'deadline', 'tasks', 2, 0, nowStr);
    insertNotif.run(uid, 'New Document Uploaded', 'Priya Shah uploaded "Motion to compel discovery.pdf" to Anderson v. Northstar.', 'document', 'documents', 1, 0, nowStr);
    insertNotif.run(uid, 'Firm Policy Update', 'Q4 Conflict Check & Document Retention guidelines updated in Settings.', 'announcement', 'settings', null, 1, nowStr);
  }

  // Activity Logs
  const insertLog = db.prepare(`
    INSERT INTO activity_logs (user_id, action, entity_type, entity_id, entity_name, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const logs = [
    [2, 'uploaded a document to', 'matter', 1, 'Anderson v. Northstar', 'Motion to compel discovery.pdf', new Date(Date.now() - 12 * 60000).toISOString().replace('T', ' ').slice(0, 19)],
    [1, 'created a new matter', 'matter', 2, 'Oakridge acquisition', 'Reference COR-2026-038', new Date(Date.now() - 60 * 60000).toISOString().replace('T', ' ').slice(0, 19)],
    [3, 'updated the status of', 'matter', 3, 'Meridian lease review', 'Status set to Active', new Date(Date.now() - 18 * 3600000).toISOString().replace('T', ' ').slice(0, 19)],
    [6, 'completed task on', 'matter', 1, 'Anderson v. Northstar', 'Index discovery production batch #4', new Date(Date.now() - 26 * 3600000).toISOString().replace('T', ' ').slice(0, 19)],
    [4, 'uploaded a document to', 'matter', 5, 'Lumen IP portfolio', 'PCT Patent Claims Draft.docx', new Date(Date.now() - 48 * 3600000).toISOString().replace('T', ' ').slice(0, 19)],
  ];
  for (const l of logs) insertLog.run(...l);

  // System Settings
  const insertSetting = db.prepare(`INSERT INTO system_settings (key, value) VALUES (?, ?)`);
  insertSetting.run('firm_name', 'Harbor & Stone LLP');
  insertSetting.run('firm_tagline', 'LEGAL WORKSPACE');
  insertSetting.run('storage_quota_gb', '200');
  insertSetting.run('base_storage_gb', '76');
  insertSetting.run('default_timezone', 'America/Los_Angeles');
  insertSetting.run('conflict_check_required', 'true');
}

module.exports = { seedIfEmpty };
