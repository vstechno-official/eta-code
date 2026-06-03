const APP_KEY = 'etaweb_data_v2';

let state = {
  projects: [],
  profile: { name: '', email: '' },
  currentProjectId: null,
  currentFileIndex: 0,
  enterPwCallback: null,
};

let monacoEditor = null;
let monacoLoaded = false;
let liveTimeout = null;
let publishedUrl = null;
let isVerticalSplit = false;
let renamingFileIndex = null;
let pendingProjectTags = [];

function persist() {
  try {
    const payload = JSON.stringify({ projects: state.projects, profile: state.profile });
    localStorage.setItem(APP_KEY, payload);
  } catch(e) {
    console.warn('Storage write failed:', e);
  }
}

function restore() {
  try {
    const raw = localStorage.getItem(APP_KEY);
    if (!raw) return;
    const d = JSON.parse(raw);
    if (Array.isArray(d.projects)) state.projects = d.projects;
    if (d.profile && typeof d.profile === 'object') state.profile = d.profile;
  } catch(e) {
    console.warn('Storage read failed:', e);
  }
}

function genId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function getProject(id) {
  return state.projects.find(p => p.id === id) || null;
}

function getCurrentProject() {
  return getProject(state.currentProjectId);
}

function detectLang(filename) {
  const ext = (filename.split('.').pop() || '').toLowerCase();
  const map = { html: 'html', css: 'css', js: 'javascript', json: 'json', md: 'markdown', txt: 'plaintext', ts: 'typescript', xml: 'xml', svg: 'xml', py: 'python' };
  return map[ext] || 'plaintext';
}

function defaultFiles() {
  return [
    {
      name: 'index.html',
      language: 'html',
      content: '<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <meta name="viewport" content="width=device-width, initial-scale=1.0">\n  <title>My Project</title>\n  <link rel="stylesheet" href="style.css">\n</head>\n<body>\n  <h1>Hello, world</h1>\n  <p>Start editing to see your changes live.</p>\n  <script src="script.js"><\/script>\n</body>\n</html>',
    },
    {
      name: 'style.css',
      language: 'css',
      content: 'body {\n  font-family: sans-serif;\n  margin: 2rem;\n  background: #f9f9f9;\n  color: #222;\n}\n\nh1 {\n  color: #1B4F72;\n}',
    },
    {
      name: 'script.js',
      language: 'javascript',
      content: 'console.log("eta web is running");',
    },
  ];
}

function showPage(id) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}

function openModal(id) {
  document.getElementById(id).classList.remove('hidden');
}

function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
}

function setStatus(msg) {
  document.getElementById('status-text').textContent = msg;
}

function goHome() {
  snapshotCurrentFile();
  persist();
  showPage('home-page');
  renderProjects();
}

function scrollToProjects() {
  document.getElementById('projects-anchor').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderProfile() {
  const p = state.profile;
  const card = document.getElementById('profile-card');
  if (p.name) {
    card.classList.remove('hidden');
    document.getElementById('profile-display-name').textContent = p.name;
    document.getElementById('profile-display-email').textContent = p.email || '';
    document.getElementById('footer-name').textContent = p.name;
  } else {
    card.classList.add('hidden');
    document.getElementById('footer-name').textContent = 'you';
  }
}

function openProfileModal() {
  document.getElementById('profile-name-input').value = state.profile.name || '';
  document.getElementById('profile-email-input').value = state.profile.email || '';
  openModal('modal-profile');
  setTimeout(() => document.getElementById('profile-name-input').focus(), 80);
}

function saveProfile() {
  state.profile.name = document.getElementById('profile-name-input').value.trim();
  state.profile.email = document.getElementById('profile-email-input').value.trim();
  persist();
  renderProfile();
  closeModal('modal-profile');
}

function renderProjects() {
  renderProfile();
  const grid = document.getElementById('projects-grid');
  grid.innerHTML = '';

  if (!state.projects.length) {
    grid.innerHTML = '<div class="empty-state"><div class="empty-state-title">No projects yet</div><p>Create your first project and start building something real.</p><button class="btn btn-primary" onclick="createNewProject()">New Project</button></div>';
    return;
  }

  [...state.projects].reverse().forEach(p => {
    const card = document.createElement('div');
    card.className = 'project-card';

    const date = new Date(p.updatedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    const fileCount = Array.isArray(p.files) ? p.files.length : 1;
    const tags = (p.tags || []).map(t => `<span class="project-tag">${t}</span>`).join('');
    const lockIcon = p.editPassword
      ? `<svg class="project-card-protected" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="1"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`
      : '';

    card.innerHTML = `
      ${lockIcon}
      <div class="project-card-name">${escHtml(p.name)}</div>
      <div class="project-card-meta">Updated ${date} &bull; ${fileCount} file${fileCount !== 1 ? 's' : ''}</div>
      ${tags ? `<div class="project-card-tags">${tags}</div>` : ''}
      <div class="project-card-actions">
        <button class="btn btn-primary btn-sm" onclick="openProject('${p.id}')">Open</button>
        <button class="btn btn-outline btn-sm" onclick="exportProject('${p.id}')">Export</button>
        <button class="btn btn-danger btn-sm" onclick="deleteProject('${p.id}')">Delete</button>
      </div>
    `;
    grid.appendChild(card);
  });
}

function escHtml(str) {
  return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function createNewProject() {
  pendingProjectTags = [];
  document.getElementById('new-project-name').value = '';
  document.getElementById('modal-project-title').textContent = 'New Project';
  document.querySelectorAll('.tag-option').forEach(t => t.classList.remove('selected'));
  openModal('modal-project');
  setTimeout(() => document.getElementById('new-project-name').focus(), 80);
}

function toggleTag(el) {
  el.classList.toggle('selected');
  pendingProjectTags = Array.from(document.querySelectorAll('.tag-option.selected')).map(e => e.textContent.trim());
}

function confirmCreateProject() {
  const nameVal = document.getElementById('new-project-name').value.trim();
  const name = nameVal || 'Untitled Project';
  const project = {
    id: genId(),
    name,
    tags: pendingProjectTags.slice(),
    files: defaultFiles(),
    editPassword: '',
    viewPassword: '',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    publishedUrl: '',
  };
  state.projects.push(project);
  persist();
  closeModal('modal-project');
  openProjectEditor(project.id, 0);
}

function openProject(id) {
  const p = getProject(id);
  if (!p) return;
  if (p.editPassword) {
    askForPassword(
      'Edit password required',
      'This project is locked. Enter the edit password to open it.',
      p.editPassword,
      () => openProjectEditor(id, 0)
    );
  } else {
    openProjectEditor(id, 0);
  }
}

function openProjectEditor(id, fileIndex) {
  state.currentProjectId = id;
  state.currentFileIndex = fileIndex;
  const p = getCurrentProject();
  if (!p) return;

  showPage('editor-page');
  document.getElementById('project-title-input').value = p.name;
  document.getElementById('preview-url-badge').textContent = p.publishedUrl ? 'Published' : 'Not published';

  renderFileTabs();

  if (monacoLoaded) {
    loadFileIntoEditor(fileIndex);
  }
}

function renderFileTabs() {
  const bar = document.getElementById('file-tabs-bar');
  const p = getCurrentProject();
  if (!p) return;

  bar.innerHTML = '';

  const addBtn = document.createElement('button');
  addBtn.className = 'add-file-btn';
  addBtn.title = 'New file';
  addBtn.textContent = '+';
  addBtn.onclick = addNewFile;
  bar.appendChild(addBtn);

  if (!Array.isArray(p.files)) return;

  p.files.forEach((f, i) => {
    const tab = document.createElement('button');
    tab.className = 'file-tab' + (i === state.currentFileIndex ? ' active' : '');

    const nameSpan = document.createElement('span');
    nameSpan.textContent = f.name;

    const closeSpan = document.createElement('span');
    closeSpan.className = 'file-tab-close';
    closeSpan.textContent = '\u22EE';
    closeSpan.onclick = e => { e.stopPropagation(); fileTabMenu(i); };

    tab.appendChild(nameSpan);
    tab.appendChild(closeSpan);
    tab.onclick = () => switchFile(i);

    bar.insertBefore(tab, addBtn);
  });
}

function switchFile(index) {
  snapshotCurrentFile();
  state.currentFileIndex = index;
  renderFileTabs();
  loadFileIntoEditor(index);
}

function loadFileIntoEditor(index) {
  const p = getCurrentProject();
  if (!p || !Array.isArray(p.files) || !p.files[index]) return;
  const f = p.files[index];
  document.getElementById('status-lang').textContent = f.language || 'html';
  if (!monacoLoaded || !monacoEditor) return;
  const model = monaco.editor.createModel(f.content || '', f.language || 'html');
  monacoEditor.setModel(model);
  monacoEditor.focus();
  updatePreview();
}

function snapshotCurrentFile() {
  const p = getCurrentProject();
  if (!p || !monacoEditor || !Array.isArray(p.files)) return;
  const f = p.files[state.currentFileIndex];
  if (f) {
    f.content = monacoEditor.getValue();
    p.updatedAt = Date.now();
  }
}

function addNewFile() {
  const name = prompt('File name (e.g. about.html, utils.js):');
  if (!name || !name.trim()) return;
  const fn = name.trim();
  const p = getCurrentProject();
  if (!p) return;
  p.files.push({ name: fn, content: '', language: detectLang(fn) });
  persist();
  switchFile(p.files.length - 1);
}

function fileTabMenu(index) {
  const p = getCurrentProject();
  if (!p) return;
  const choice = prompt(`File: ${p.files[index].name}\n\nActions:\n1 = Rename\n2 = Delete\n\nEnter number:`);
  if (choice === '1') {
    renamingFileIndex = index;
    document.getElementById('rename-file-input').value = p.files[index].name;
    openModal('modal-rename-file');
    setTimeout(() => { const el = document.getElementById('rename-file-input'); el.focus(); el.select(); }, 80);
  } else if (choice === '2') {
    if (p.files.length === 1) { alert('You need at least one file in the project.'); return; }
    if (!confirm(`Delete ${p.files[index].name}? This cannot be undone.`)) return;
    p.files.splice(index, 1);
    if (state.currentFileIndex >= p.files.length) state.currentFileIndex = p.files.length - 1;
    persist();
    renderFileTabs();
    loadFileIntoEditor(state.currentFileIndex);
  }
}

function confirmRenameFile() {
  const p = getCurrentProject();
  if (!p || renamingFileIndex === null) return;
  const newName = document.getElementById('rename-file-input').value.trim();
  if (!newName) return;
  p.files[renamingFileIndex].name = newName;
  p.files[renamingFileIndex].language = detectLang(newName);
  persist();
  closeModal('modal-rename-file');
  renderFileTabs();
  if (renamingFileIndex === state.currentFileIndex) {
    document.getElementById('status-lang').textContent = p.files[renamingFileIndex].language;
  }
  renamingFileIndex = null;
}

function updateProjectTitle(val) {
  const p = getCurrentProject();
  if (!p) return;
  p.name = val.trim() || 'Untitled';
  p.updatedAt = Date.now();
  persist();
}

function saveProject() {
  snapshotCurrentFile();
  persist();
  setStatus('Saved');
  setTimeout(() => setStatus('Ready'), 2000);
}

function buildRenderedHtml(forPublish) {
  const p = getCurrentProject();
  if (!p || !Array.isArray(p.files)) return '';

  const htmlFile = p.files.find(f => f.name.endsWith('.html')) || p.files[0];
  const cssFiles = p.files.filter(f => f.name.endsWith('.css'));
  const jsFiles = p.files.filter(f => f.name.endsWith('.js'));

  let html = htmlFile ? (htmlFile.content || '') : '';

  cssFiles.forEach(cf => {
    const tag = `<link rel="stylesheet" href="${cf.name}">`;
    const inline = `<style>${cf.content || ''}</style>`;
    html = html.includes(tag) ? html.replace(tag, inline) : html.replace('</head>', `${inline}</head>`);
  });

  jsFiles.forEach(jf => {
    const tag = `<script src="${jf.name}"><\/script>`;
    const inline = `<script>${jf.content || ''}<\/script>`;
    html = html.includes(tag) ? html.replace(tag, inline) : html.replace('</body>', `${inline}</body>`);
  });

  if (forPublish && (state.profile.name || state.profile.email)) {
    const parts = [];
    if (state.profile.name) parts.push(state.profile.name);
    if (state.profile.email) parts.push(state.profile.email);
    const credit = `<div style="text-align:center;padding:14px 16px;font-size:11px;color:#999;font-family:sans-serif;border-top:1px solid #eee;margin-top:28px;">Made by ${parts.join(' &bull; ')} &bull; Built with eta web</div>`;
    html = html.includes('</body>') ? html.replace('</body>', `${credit}</body>`) : html + credit;
  }

  return html;
}

function updatePreview() {
  const html = buildRenderedHtml(false);
  document.getElementById('render-frame').srcdoc = html;
}

function publishProject() {
  snapshotCurrentFile();
  const p = getCurrentProject();
  if (!p) return;

  const html = buildRenderedHtml(true);
  const encoded = btoa(unescape(encodeURIComponent(html)));
  const url = 'data:text/html;base64,' + encoded;

  p.publishedUrl = url;
  p.updatedAt = Date.now();
  persist();

  publishedUrl = url;
  document.getElementById('published-url-text').textContent = url.slice(0, 72) + '...';
  document.getElementById('preview-url-badge').textContent = 'Published';
  document.getElementById('published-overlay').classList.remove('hidden');
  setStatus('Published');
}

function copyPublishedUrl() {
  if (!publishedUrl) return;
  const btn = document.querySelector('#published-overlay .editor-btn-outline');
  const orig = btn ? btn.textContent : '';
  navigator.clipboard.writeText(publishedUrl).then(() => {
    if (btn) { btn.textContent = 'Copied'; setTimeout(() => { btn.textContent = orig; }, 1800); }
  }).catch(() => {
    const ta = document.createElement('textarea');
    ta.value = publishedUrl;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    if (btn) { btn.textContent = 'Copied'; setTimeout(() => { btn.textContent = orig; }, 1800); }
  });
}

function openPublishedUrl() {
  if (publishedUrl) window.open(publishedUrl, '_blank', 'noopener,noreferrer');
}

function closePublished() {
  document.getElementById('published-overlay').classList.add('hidden');
}

function openPasswordModal() {
  const p = getCurrentProject();
  if (!p) return;
  document.getElementById('pw-view').value = p.viewPassword || '';
  document.getElementById('pw-edit').value = p.editPassword || '';
  openModal('modal-password');
}

function savePasswords() {
  const p = getCurrentProject();
  if (!p) return;
  p.viewPassword = document.getElementById('pw-view').value.trim();
  p.editPassword = document.getElementById('pw-edit').value.trim();
  persist();
  closeModal('modal-password');
  setStatus(p.editPassword ? 'Lock applied' : 'Lock removed');
  setTimeout(() => setStatus('Ready'), 2000);
}

function askForPassword(title, desc, correctPw, onSuccess) {
  document.getElementById('enter-pw-title').textContent = title;
  document.getElementById('enter-pw-desc').textContent = desc;
  document.getElementById('enter-pw-input').value = '';
  document.getElementById('enter-pw-error').classList.add('hidden');
  state.enterPwCallback = { correctPw, onSuccess };
  openModal('modal-enter-pw');
  setTimeout(() => document.getElementById('enter-pw-input').focus(), 80);
}

function confirmEnterPw() {
  const val = document.getElementById('enter-pw-input').value;
  const cb = state.enterPwCallback;
  if (!cb) return;
  if (val === cb.correctPw) {
    closeModal('modal-enter-pw');
    cb.onSuccess();
  } else {
    document.getElementById('enter-pw-error').classList.remove('hidden');
    document.getElementById('enter-pw-input').value = '';
    document.getElementById('enter-pw-input').focus();
  }
}

function deleteProject(id) {
  const p = getProject(id);
  if (!p) return;
  if (!confirm(`Delete "${p.name}"? This cannot be undone.`)) return;
  state.projects = state.projects.filter(pr => pr.id !== id);
  persist();
  renderProjects();
}

function exportProject(id) {
  const p = getProject(id);
  if (!p) return;
  const json = JSON.stringify(p, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = p.name.replace(/\s+/g, '-').toLowerCase() + '.etaweb';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(a.href);
}

function triggerImport() {
  document.getElementById('import-input').click();
}

function handleImport(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = e => {
    try {
      const p = JSON.parse(e.target.result);
      if (!p.name || !Array.isArray(p.files)) { alert('Invalid .etaweb file.'); return; }
      p.id = genId();
      p.importedAt = Date.now();
      state.projects.push(p);
      persist();
      renderProjects();
    } catch(err) {
      alert('Could not read the file. Make sure it is a valid .etaweb export.');
    }
  };
  reader.readAsText(file);
  event.target.value = '';
}

function toggleLayout() {
  const ws = document.getElementById('editor-workspace');
  isVerticalSplit = !isVerticalSplit;
  ws.classList.toggle('split-vertical', isVerticalSplit);
  ws.classList.toggle('split-horizontal', !isVerticalSplit);
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    ['modal-project','modal-profile','modal-password','modal-enter-pw','modal-rename-file'].forEach(id => closeModal(id));
    document.getElementById('published-overlay').classList.add('hidden');
  }
});

require.config({ paths: { vs: 'https://cdnjs.cloudflare.com/ajax/libs/monaco-editor/0.44.0/min/vs' } });

require(['vs/editor/editor.main'], function() {
  monaco.editor.defineTheme('etadark', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'tag', foreground: '85C1E9' },
      { token: 'attribute.name', foreground: '85C1E9' },
      { token: 'attribute.value', foreground: 'A8D8EA' },
      { token: 'comment', foreground: '3E5A6E', fontStyle: 'italic' },
      { token: 'keyword', foreground: '6BAED4' },
      { token: 'string', foreground: 'A8D8EA' },
      { token: 'number', foreground: 'C9E4F5' },
    ],
    colors: {
      'editor.background': '#0F1923',
      'editor.foreground': '#D4E8F5',
      'editorCursor.foreground': '#85C1E9',
      'editorCursor.background': '#0F1923',
      'editor.lineHighlightBackground': '#1A2638',
      'editorLineNumber.foreground': '#2E4A5E',
      'editorLineNumber.activeForeground': '#85C1E9',
      'editor.selectionBackground': '#1B4F7250',
      'editorIndentGuide.background1': '#1A2638',
      'editorWidget.background': '#141F2C',
      'editorSuggestWidget.background': '#141F2C',
      'editorSuggestWidget.border': '#1B4F72',
      'editorSuggestWidget.selectedBackground': '#1B4F7280',
      'input.background': '#0F1923',
      'input.border': '#2E4A5E',
    }
  });

  monacoEditor = monaco.editor.create(document.getElementById('monaco-container'), {
    value: '',
    language: 'html',
    theme: 'etadark',
    fontSize: 13,
    lineHeight: 20,
    fontFamily: '"JetBrains Mono", "Courier New", monospace',
    fontLigatures: true,
    minimap: { enabled: false },
    wordWrap: 'on',
    scrollBeyondLastLine: false,
    renderWhitespace: 'none',
    smoothScrolling: true,
    cursorSmoothCaretAnimation: 'on',
    cursorBlinking: 'smooth',
    padding: { top: 14, bottom: 14 },
    lineNumbers: 'on',
    tabSize: 2,
    automaticLayout: true,
    quickSuggestions: { other: true, comments: false, strings: true },
    formatOnPaste: true,
    fixedOverflowWidgets: true,
  });

  monacoLoaded = true;

  monacoEditor.onDidChangeModelContent(() => {
    snapshotCurrentFile();
    clearTimeout(liveTimeout);
    liveTimeout = setTimeout(updatePreview, 300);
  });

  monacoEditor.onDidChangeCursorPosition(e => {
    document.getElementById('cursor-pos').textContent = `Ln ${e.position.lineNumber}, Col ${e.position.column}`;
  });

  monacoEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => saveProject());

  restore();
  renderProjects();
  renderProfile();
});

window.addEventListener('load', () => {
  restore();
  renderProjects();
  renderProfile();
});
