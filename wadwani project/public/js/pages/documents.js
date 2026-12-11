import { api } from '../api.js';
import { ICONS, esc, fmtDate, toast, openModal, closeModal, confirmAction, docTypeClass, formatFileSize } from '../ui.js';

const DOC_CATEGORIES = ['Court Filing', 'Contract', 'Discovery', 'Legal Memo', 'IP Filing', 'Correspondence', 'Evidence', 'Other'];
const ACCESS_LEVELS = ['Firm', 'Assigned Only', 'Confidential', 'Admin Only'];

export async function openUploadDocModal({ defaultMatterId = null, onUploaded = null } = {}) {
  try {
    const { matters } = await api('/api/matters?limit=100');
    openModal(
      'Upload Legal Document',
      `
      <form id="doc-upload-form" class="form-stack">
        <div class="form-group">
          <label>Select File * (PDF, DOC, DOCX, TXT, RTF, XLSX, CSV, PNG, JPG)</label>
          <input type="file" name="file" required accept=".pdf,.doc,.docx,.txt,.rtf,.xlsx,.csv,.png,.jpg,.jpeg" />
        </div>
        <div class="form-grid-2">
          <div class="form-group">
            <label>Document Title (defaults to filename)</label>
            <input type="text" name="title" placeholder="e.g., Motion to Compel Discovery" />
          </div>
          <div class="form-group">
            <label>Category</label>
            <select name="category">
              ${DOC_CATEGORIES.map((c) => `<option value="${c}">${c}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-grid-2">
          <div class="form-group">
            <label>Related Matter</label>
            <select name="matter_id">
              <option value="">General Firm Repository</option>
              ${matters.map((m) => `<option value="${m.id}" ${Number(defaultMatterId) === m.id ? 'selected' : ''}>${esc(m.title)} (${esc(m.reference_number)})</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Access Permission</label>
            <select name="access_level">
              ${ACCESS_LEVELS.map((a) => `<option value="${a}">${a}</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="form-group">
          <label>Notes / Description</label>
          <textarea name="description" rows="2" placeholder="Optional filing notes..."></textarea>
        </div>
        <div id="doc-upload-err" class="alert-error hidden"></div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" id="doc-cancel-btn">Cancel</button>
          <button type="submit" class="btn btn-primary">${ICONS.upload} Upload Document</button>
        </div>
      </form>
      `
    );

    document.getElementById('doc-cancel-btn').onclick = closeModal;
    document.getElementById('doc-upload-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await api('/api/documents', { method: 'POST', body: fd });
        toast('Document uploaded successfully', 'success');
        closeModal();
        if (onUploaded) onUploaded();
      } catch (err) {
        const errBox = document.getElementById('doc-upload-err');
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
      }
    };
  } catch (err) {
    toast(err.message, 'error');
  }
}

export async function openDocPreviewModal(doc) {
  const ext = String(doc.file_ext || '').toLowerCase();
  if (ext === 'pdf' || ['png', 'jpg', 'jpeg'].includes(ext)) {
    const content = ext === 'pdf'
      ? `<iframe class="preview-frame" src="/api/documents/${doc.id}/preview" title="${esc(doc.title)}"></iframe>`
      : `<img src="/api/documents/${doc.id}/preview" alt="${esc(doc.title)}" style="max-width:100%;max-height:65vh;display:block;margin:0 auto;border-radius:8px;" />`;

    openModal(
      doc.title,
      `
      <div class="form-stack">
        <div class="matter-sub-cell">${esc(doc.category)} · ${esc(doc.matter_title || 'General')} · Uploaded ${fmtDate(doc.created_at)}</div>
        ${content}
        <div class="modal-footer">
          <a href="/api/documents/${doc.id}/download" class="btn btn-primary">${ICONS.download} Download File</a>
        </div>
      </div>
      `,
      'lg'
    );
    return;
  }

  try {
    const res = await api(`/api/documents/${doc.id}/preview`);
    openModal(
      doc.title,
      `
      <div class="form-stack">
        <div class="matter-sub-cell">${esc(doc.category)} · ${esc(doc.matter_title || 'General')} · ${formatFileSize(doc.file_size)}</div>
        <div class="preview-box">${esc(res.content || res.message || 'Preview unavailable.')}</div>
        <div class="modal-footer">
          <a href="/api/documents/${doc.id}/download" class="btn btn-primary">${ICONS.download} Download File</a>
        </div>
      </div>
      `,
      'lg'
    );
  } catch (err) {
    toast(err.message, 'error');
  }
}

export async function renderDocumentsPage(container, ctx) {
  let search = '';
  let category = '';
  let matterId = '';

  const { matters } = await api('/api/matters?limit=100');

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Documents Repository</h1>
        <p class="page-sub">Upload, organize, preview, and control access to legal filings and agreements.</p>
      </div>
      <div class="header-actions">
        <button class="btn btn-primary" id="docs-upload-btn">${ICONS.upload} Upload Document</button>
      </div>
    </div>

    <div class="card">
      <div class="filter-bar">
        <input type="text" id="d-search" class="filter-input" placeholder="Search document title, filename, or matter..." />
        <select id="d-category" class="filter-select">
          <option value="">All Categories</option>
          ${DOC_CATEGORIES.map((c) => `<option value="${c}">${c}</option>`).join('')}
        </select>
        <select id="d-matter" class="filter-select">
          <option value="">All Matters</option>
          ${matters.map((m) => `<option value="${m.id}">${esc(m.title)}</option>`).join('')}
        </select>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Document</th>
              <th>Category</th>
              <th>Related Matter</th>
              <th>Access</th>
              <th>Uploaded By</th>
              <th>Date</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody id="docs-tbody">
            <tr><td colspan="7" class="loading-state">Loading documents...</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  `;

  async function loadDocs() {
    const params = new URLSearchParams({ search, category, matter_id: matterId });
    try {
      const { documents } = await api(`/api/documents?${params.toString()}`);
      const tbody = document.getElementById('docs-tbody');

      if (!documents.length) {
        tbody.innerHTML = '<tr><td colspan="7" class="empty-state">No documents found matching your filters.</td></tr>';
        return;
      }

      tbody.innerHTML = documents.map((d) => `
        <tr>
          <td>
            <div style="display:flex;align-items:center;gap:10px;">
              <div class="doc-icon-box ${docTypeClass(d.file_ext)}">${esc((d.file_ext || 'DOC').toUpperCase())}</div>
              <div>
                <div class="matter-title-cell" data-preview="${d.id}">${esc(d.title)}</div>
                <div class="matter-sub-cell">${esc(d.file_name)} · ${formatFileSize(d.file_size)}</div>
              </div>
            </div>
          </td>
          <td>${esc(d.category)}</td>
          <td>${esc(d.matter_title || 'General Repository')}</td>
          <td><span class="status-pill status-${d.access_level === 'Confidential' || d.access_level === 'Admin Only' ? 'on-hold' : 'medium'}">${esc(d.access_level)}</span></td>
          <td>${esc(d.uploader_name)}</td>
          <td>${fmtDate(d.created_at)}</td>
          <td>
            <div class="actions-cell">
              <button class="icon-action-btn" title="Preview Document" data-preview="${d.id}">${ICONS.eye}</button>
              <a class="icon-action-btn" title="Download Document" href="/api/documents/${d.id}/download">${ICONS.download}</a>
              ${['admin', 'managing_partner'].includes(ctx.user.role_slug) || d.uploaded_by === ctx.user.id
                ? `<button class="icon-action-btn danger" title="Delete Document" data-del="${d.id}" data-title="${esc(d.title)}">${ICONS.trash}</button>`
                : ''}
            </div>
          </td>
        </tr>
      `).join('');

      tbody.querySelectorAll('[data-preview]').forEach((el) => {
        el.onclick = () => {
          const doc = documents.find((x) => x.id === Number(el.dataset.preview));
          if (doc) openDocPreviewModal(doc);
        };
      });

      tbody.querySelectorAll('[data-del]').forEach((el) => {
        el.onclick = async () => {
          const ok = await confirmAction('Delete Document', `Permanently delete "${el.dataset.title}"?`, 'Delete');
          if (!ok) return;
          try {
            await api(`/api/documents/${el.dataset.del}`, { method: 'DELETE' });
            toast('Document deleted', 'success');
            loadDocs();
            ctx.refreshShell();
          } catch (err) {
            toast(err.message, 'error');
          }
        };
      });
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  let debounce;
  document.getElementById('d-search').oninput = (e) => {
    clearTimeout(debounce);
    debounce = setTimeout(() => { search = e.target.value; loadDocs(); }, 200);
  };
  document.getElementById('d-category').onchange = (e) => { category = e.target.value; loadDocs(); };
  document.getElementById('d-matter').onchange = (e) => { matterId = e.target.value; loadDocs(); };
  document.getElementById('docs-upload-btn').onclick = () => openUploadDocModal({
    onUploaded: () => { loadDocs(); ctx.refreshShell(); },
  });

  await loadDocs();
}
