// ============================================================
// CONSTANTS
// ============================================================
const EMOJIS = ['🌐','📁','💾','🔐','📊','📈','🖥️','⚙️','🛠️','🔧',
  '🔬','📦','🐳','☸️','🚀','📡','🔍','📋','✅','📌',
  '💬','📧','📞','🎯','🗂️','📝','🔒','🔑','🌍','⚡',
  '🏠','💻','🖨️','📺','🔔','📣','🗄️','💡','🧩','🎛️',
  '🌩️','☁️','🧰','🧲','🦊','🐙','🐋','🐝','🦄','🎮'];

const GROUP_EMOJIS = ['📁','⚙️','🛠️','🏗️','📊','💻','🔐','🌐','📦','🎯',
  '💬','📋','🏠','🔧','🚀','🖥️','📡','🌩️','🎛️','🧩','⭐','🔖'];

const DEFAULT_DATA = {
  version: 2,
  settings: { title:'内网导航', bg:'', size:'', theme:'dark' },
  groups: [
    {id:'g1',name:'常用',icon:'⭐'},
    {id:'g2',name:'开发工具',icon:'⚙️'},
    {id:'g3',name:'运维监控',icon:'📊'},
    {id:'g4',name:'协作办公',icon:'💬'},
    {id:'g5',name:'基础设施',icon:'🏗️'},
  ],
  services: [
    {id:'s1',gid:'g1',name:'GitLab',url:'http://git.intranet',desc:'代码托管与版本控制',icon:'🦊',target:'_blank'},
    {id:'s2',gid:'g1',name:'Jenkins',url:'http://ci.intranet',desc:'持续集成与部署',icon:'⚙️',target:'_blank'},
    {id:'s3',gid:'g1',name:'Confluence',url:'http://wiki.intranet',desc:'团队知识库',icon:'📖',target:'_blank'},
    {id:'s4',gid:'g1',name:'Jira',url:'http://jira.intranet',desc:'敏捷项目管理',icon:'📌',target:'_blank'},
    {id:'s5',gid:'g2',name:'GitLab',url:'http://git.intranet',desc:'代码托管、MR、CI/CD',icon:'🦊',target:'_blank'},
    {id:'s6',gid:'g2',name:'Jenkins',url:'http://ci.intranet',desc:'自动化构建与部署',icon:'⚙️',target:'_blank'},
    {id:'s7',gid:'g2',name:'Nexus',url:'http://nexus.intranet',desc:'Maven/npm/Docker 制品仓库',icon:'📦',target:'_blank'},
    {id:'s8',gid:'g2',name:'SonarQube',url:'http://sonar.intranet',desc:'代码质量静态分析',icon:'🔬',target:'_blank'},
    {id:'s9',gid:'g3',name:'Grafana',url:'http://grafana.intranet',desc:'监控可视化大屏',icon:'📊',target:'_blank'},
    {id:'s10',gid:'g3',name:'Kibana',url:'http://kibana.intranet',desc:'日志聚合与分析',icon:'🔍',target:'_blank'},
    {id:'s11',gid:'g3',name:'K8s Dashboard',url:'http://k8s.intranet',desc:'容器集群管理',icon:'☸️',target:'_blank'},
    {id:'s12',gid:'g3',name:'堡垒机',url:'http://jump.intranet',desc:'统一运维审计登录',icon:'🔐',target:'_blank'},
    {id:'s13',gid:'g4',name:'企业邮箱',url:'http://mail.intranet',desc:'内部邮件系统',icon:'📧',target:'_blank'},
    {id:'s14',gid:'g4',name:'即时通讯',url:'http://im.intranet',desc:'团队即时消息',icon:'💬',target:'_blank'},
    {id:'s15',gid:'g4',name:'OA 审批',url:'http://oa.intranet',desc:'在线审批流程',icon:'✅',target:'_blank'},
    {id:'s16',gid:'g4',name:'视频会议',url:'http://meet.intranet',desc:'远程会议与协作',icon:'📹',target:'_blank'},
    {id:'s17',gid:'g5',name:'Harbor',url:'http://harbor.intranet',desc:'Docker 镜像私有仓库',icon:'🐋',target:'_blank'},
    {id:'s18',gid:'g5',name:'私有云',url:'http://cloud.intranet',desc:'虚拟机与存储管理',icon:'☁️',target:'_blank'},
    {id:'s19',gid:'g5',name:'DNS 管理',url:'http://dns.intranet',desc:'内网域名解析配置',icon:'🌐',target:'_blank'},
    {id:'s20',gid:'g5',name:'CMDB',url:'http://cmdb.intranet',desc:'IT 资产配置管理',icon:'🗄️',target:'_blank'},
  ]
};

// ============================================================
// STORAGE — chrome.storage.local with fallback
// ============================================================
const Store = {
  async get() {
    try {
      return new Promise(resolve => {
        chrome.storage.local.get(['navData'], r => {
          resolve(r.navData || null);
        });
      });
    } catch(e) {
      const s = localStorage.getItem('intranet-nav-v2');
      return s ? JSON.parse(s) : null;
    }
  },
  async set(data) {
    try {
      return new Promise(resolve => {
        chrome.storage.local.set({ navData: data }, resolve);
      });
    } catch(e) {
      localStorage.setItem('intranet-nav-v2', JSON.stringify(data));
    }
  }
};

// ============================================================
// STATE
// ============================================================
let data = null;
let editMode = false;
let activeGroupId = 'all';
let searchQ = '';
let editingServiceId = null;
let editingGroupId = null;
let selectedEmoji = '🌐';
let selectedGroupEmoji = '📁';
let dragSrc = null;

function uid() { return 'id_' + Math.random().toString(36).slice(2,9); }

async function saveData() {
  await Store.set(data);
}

// ============================================================
// THEMES
// ============================================================
const THEMES = [
  {id:'dark',  label:'暗色',  dot:'#0d1117', ring:'#58a6ff'},
  {id:'light', label:'浅色',  dot:'#f0f6fc', ring:'#0969da'},
  {id:'paper', label:'复古',  dot:'#f5f0e8', ring:'#8b6914'},
];

function applyTheme(id) {
  document.documentElement.dataset.theme = id === 'dark' ? '' : (id || '');
  if (data) data.settings.theme = id;
  renderThemes();
}

function renderThemes() {
  const row = document.getElementById('theme-row');
  row.innerHTML = '';
  THEMES.forEach(t => {
    const d = document.createElement('div');
    d.className = 'theme-dot' + (data.settings.theme === t.id ? ' active' : '');
    d.style.cssText = `background:${t.dot};box-shadow:0 0 0 1px ${t.ring}55`;
    d.title = t.label;
    d.onclick = () => { applyTheme(t.id); saveData(); toast(`主题：${t.label}`); };
    row.appendChild(d);
  });
}

// ============================================================
// RENDER
// ============================================================
function render() {
  renderSidebar();
  renderGroups();
  renderThemes();
  applySettings();
}

function renderSidebar() {
  const list = document.getElementById('sidebar-list');
  list.innerHTML = '';
  list.appendChild(makeGroupBtn('all', '🌐', '全部', data.services.length, null));
  data.groups.forEach(g => {
    const cnt = data.services.filter(s => s.gid === g.id).length;
    list.appendChild(makeGroupBtn(g.id, g.icon, g.name, cnt, g));
  });
  document.getElementById('sidebar-add-group').style.display = editMode ? 'block' : 'none';
}

function makeGroupBtn(id, icon, name, cnt, groupObj) {
  const btn = document.createElement('button');
  btn.className = 'group-btn' + (activeGroupId === id ? ' active' : '');
  btn.innerHTML = `<span class="gicon">${icon}</span><span>${name}</span><span class="gcnt">${cnt}</span>`;
  btn.onclick = () => { activeGroupId = id; renderSidebar(); renderGroups(); };
  if (editMode && groupObj) {
    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;gap:2px;margin-left:3px';
    const eb = mkIconBtn('✎', false, e => { e.stopPropagation(); openGroupModal(groupObj); });
    const db = mkIconBtn('✕', true,  e => { e.stopPropagation(); deleteGroup(groupObj.id); });
    wrap.append(eb, db);
    btn.appendChild(wrap);
  }
  return btn;
}

function mkIconBtn(text, danger, onclick) {
  const b = document.createElement('button');
  b.className = 'icon-btn' + (danger ? ' red' : '');
  b.textContent = text;
  b.onclick = onclick;
  return b;
}

function renderGroups() {
  const container = document.getElementById('groups-container');
  container.innerHTML = '';
  const hero = document.getElementById('hero');
  hero.style.display = (searchQ || activeGroupId !== 'all') ? 'none' : 'block';

  if (searchQ) {
    const filtered = data.services.filter(s =>
      s.name.toLowerCase().includes(searchQ) ||
      (s.desc || '').toLowerCase().includes(searchQ) ||
      (s.url || '').toLowerCase().includes(searchQ)
    );
    container.appendChild(createGroupSection({id:'search', name:`搜索结果`, icon:'🔍'}, filtered));
    return;
  }

  const groups = activeGroupId === 'all' ? data.groups : data.groups.filter(g => g.id === activeGroupId);
  groups.forEach(g => {
    container.appendChild(createGroupSection(g, data.services.filter(s => s.gid === g.id)));
  });

  if (groups.length === 0) {
    const div = document.createElement('div');
    div.style.cssText = 'text-align:center;color:var(--text3);padding:60px 0;font-size:13px';
    div.textContent = '没有分组，点击「编辑」添加';
    container.appendChild(div);
  }
}

function createGroupSection(group, services) {
  const sec = document.createElement('div');
  sec.className = 'group-section';
  sec.dataset.gid = group.id;

  // Header
  const hdr = document.createElement('div');
  hdr.className = 'group-header';
  hdr.innerHTML = `
    <span class="group-header-icon">${group.icon}</span>
    <span class="group-header-name">${group.name}</span>
    <span class="group-header-cnt">${services.length}</span>
  `;
  if (group.id !== 'search') {
    const acts = document.createElement('div');
    acts.className = 'group-header-actions';
    acts.append(
      mkIconBtn('✎', false, () => openGroupModal(group)),
      mkIconBtn('✕', true,  () => deleteGroup(group.id))
    );
    hdr.appendChild(acts);
  }
  sec.appendChild(hdr);

  // Grid
  const grid = document.createElement('div');
  grid.className = 'cards-grid ' + (data.settings.size || '');
  grid.dataset.gid = group.id;
  grid.ondragover = e => e.preventDefault();
  grid.ondrop = e => onDrop(e, group.id);

  services.forEach(svc => grid.appendChild(createCard(svc)));

  if (group.id !== 'search') {
    const addBtn = document.createElement('div');
    addBtn.className = 'scard scard-add';
    addBtn.textContent = '＋';
    addBtn.title = '添加服务';
    addBtn.onclick = () => openServiceModal(null, group.id);
    grid.appendChild(addBtn);
  }

  if (services.length === 0 && !editMode && group.id !== 'search') {
    const hint = document.createElement('div');
    hint.className = 'empty-hint';
    hint.textContent = '暂无服务，点击「编辑」添加';
    grid.appendChild(hint);
  }

  sec.appendChild(grid);
  return sec;
}

function createCard(svc) {
  const card = document.createElement('a');
  card.className = 'scard';
  card.href = editMode ? '#' : (svc.url || '#');
  card.target = svc.target || '_blank';
  card.dataset.id = svc.id;
  card.draggable = editMode;
  card.ondragstart = e => onDragStart(e, svc.id);
  card.ondragend = () => card.classList.remove('dragging');
  if (editMode) card.onclick = e => e.preventDefault();

  const iconContent = svc.iconUrl
    ? `<img src="${svc.iconUrl}" alt="" onerror="this.style.display='none';this.parentNode.textContent='${svc.icon||'🌐'}';">`
    : (svc.icon || '🌐');

  card.innerHTML = `
    <div class="scard-icon">${iconContent}</div>
    <div class="scard-name">${escHtml(svc.name)}</div>
    ${svc.desc ? `<div class="scard-desc">${escHtml(svc.desc)}</div>` : ''}
    <div class="scard-url">${shortUrl(svc.url)}</div>
    <div class="scard-edit-overlay"></div>
  `;

  const overlay = card.querySelector('.scard-edit-overlay');
  overlay.append(
    mkIconBtn('✎', false, e => { e.preventDefault(); e.stopPropagation(); openServiceModal(svc); }),
    mkIconBtn('✕', true,  e => { e.preventDefault(); e.stopPropagation(); deleteService(svc.id); })
  );
  return card;
}

function escHtml(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function shortUrl(url) {
  try { return new URL(url).host; } catch { return url || ''; }
}

// ============================================================
// EDIT MODE
// ============================================================
function setEditMode(v) {
  editMode = v;
  document.body.classList.toggle('edit-mode', v);
  document.getElementById('btn-edit').style.display = v ? 'none' : '';
  document.getElementById('btn-save').style.display = v ? '' : 'none';
  render();
  toast(v ? '编辑模式：拖拽排序 / 点击卡片编辑' : '已保存');
}

// ============================================================
// DRAG & DROP
// ============================================================
function onDragStart(e, id) {
  dragSrc = id;
  e.dataTransfer.effectAllowed = 'move';
  setTimeout(() => {
    const el = document.querySelector(`.scard[data-id="${id}"]`);
    if (el) el.classList.add('dragging');
  }, 0);
}
function onDrop(e, targetGid) {
  e.preventDefault();
  if (!dragSrc) return;
  const svc = data.services.find(s => s.id === dragSrc);
  if (!svc) return;
  svc.gid = targetGid;
  data.services = data.services.filter(s => s.id !== dragSrc);
  data.services.push(svc);
  const order = data.groups.map(g => g.id);
  data.services.sort((a, b) => order.indexOf(a.gid) - order.indexOf(b.gid));
  render();
  dragSrc = null;
}

// ============================================================
// FAVICON AUTO-FETCH
// ============================================================
function faviconUrl(domain) {
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`;
}
function extractDomain(url) {
  try { return new URL(url).hostname; } catch { return null; }
}

let faviconDebounce = null;

function tryAutoFavicon(urlVal) {
  const iconUrlInput = document.getElementById('f-icon-url');
  const preview = document.getElementById('favicon-preview');
  const previewImg = document.getElementById('favicon-preview-img');
  const previewStatus = document.getElementById('favicon-preview-status');

  if (iconUrlInput.value.trim()) return; // user set manually, skip
  const domain = extractDomain(urlVal);
  if (!domain) { preview.style.display = 'none'; return; }

  const furl = faviconUrl(domain);
  previewStatus.textContent = '获取中…';
  previewImg.style.display = 'none';
  preview.style.display = 'flex';

  const img = new Image();
  img.onload = () => {
    // Google returns a 16x16 pixel for unknown domains — still usable, just show it
    // Only reject if naturalWidth is 0 (truly broken)
    if (img.naturalWidth === 0) {
      previewStatus.textContent = '未找到，将使用 Emoji';
      return;
    }
    iconUrlInput.value = furl;
    previewImg.src = furl;
    previewImg.style.display = 'block';
    previewStatus.textContent = '已自动获取 favicon ✓';
  };
  img.onerror = () => { previewStatus.textContent = '获取失败，将使用 Emoji'; };
  img.src = furl;
}

function bindFaviconListeners() {
  const urlInput = document.getElementById('f-url');
  const iconUrlInput = document.getElementById('f-icon-url');
  const preview = document.getElementById('favicon-preview');
  const previewImg = document.getElementById('favicon-preview-img');
  const previewStatus = document.getElementById('favicon-preview-status');

  urlInput.addEventListener('input', () => {
    if (iconUrlInput.value.trim()) return;
    clearTimeout(faviconDebounce);
    faviconDebounce = setTimeout(() => tryAutoFavicon(urlInput.value.trim()), 600);
  });

  iconUrlInput.addEventListener('input', () => {
    const val = iconUrlInput.value.trim();
    if (!val) { preview.style.display = 'none'; return; }
    preview.style.display = 'flex';
    previewImg.src = val;
    previewImg.style.display = 'block';
    previewStatus.textContent = '自定义图标';
    previewImg.onerror = () => { previewStatus.textContent = '图片加载失败'; previewImg.style.display = 'none'; };
  });

  document.getElementById('favicon-clear').onclick = () => {
    iconUrlInput.value = '';
    preview.style.display = 'none';
    previewImg.src = '';
  };
}

// ============================================================
// SERVICE MODAL
// ============================================================
function openServiceModal(svc, defaultGid) {
  editingServiceId = svc ? svc.id : null;
  document.getElementById('modal-service-title').textContent = svc ? '编辑服务' : '添加服务';
  document.getElementById('f-name').value = svc ? svc.name : '';
  document.getElementById('f-url').value = svc ? svc.url : '';
  document.getElementById('f-desc').value = svc ? (svc.desc || '') : '';
  document.getElementById('f-icon-url').value = svc ? (svc.iconUrl || '') : '';

  const preview = document.getElementById('favicon-preview');
  const previewImg = document.getElementById('favicon-preview-img');
  const previewStatus = document.getElementById('favicon-preview-status');

  if (svc && svc.iconUrl) {
    preview.style.display = 'flex';
    previewImg.src = svc.iconUrl;
    previewImg.style.display = 'block';
    previewStatus.textContent = '当前图标';
  } else {
    preview.style.display = 'none';
    previewImg.src = '';
    // Auto-fetch favicon for existing service that has a URL but no icon
    if (svc && svc.url) {
      clearTimeout(faviconDebounce);
      faviconDebounce = setTimeout(() => tryAutoFavicon(svc.url), 300);
    }
  }

  selectedEmoji = svc ? (svc.icon || '🌐') : '🌐';
  buildEmojiGrid('emoji-grid', EMOJIS, () => selectedEmoji, v => { selectedEmoji = v; });
  const sel = document.getElementById('f-group');
  sel.innerHTML = data.groups.map(g =>
    `<option value="${g.id}"${(svc ? svc.gid : defaultGid) === g.id ? ' selected' : ''}>${g.icon} ${g.name}</option>`
  ).join('');
  document.getElementById('f-target').value = svc ? (svc.target || '_blank') : '_blank';
  document.getElementById('modal-service').classList.add('open');
  setTimeout(() => document.getElementById('f-name').focus(), 80);
}

document.getElementById('modal-service-close').onclick =
document.getElementById('modal-service-cancel').onclick = () =>
  document.getElementById('modal-service').classList.remove('open');

document.getElementById('modal-service-ok').onclick = async () => {
  const name = document.getElementById('f-name').value.trim();
  const url  = document.getElementById('f-url').value.trim();
  if (!name || !url) { toast('请填写名称和地址'); return; }
  const svc = {
    id: editingServiceId || uid(),
    gid: document.getElementById('f-group').value,
    name, url,
    desc: document.getElementById('f-desc').value.trim(),
    icon: selectedEmoji || '🌐',
    iconUrl: document.getElementById('f-icon-url').value.trim() || undefined,
    target: document.getElementById('f-target').value,
  };
  if (editingServiceId) {
    const idx = data.services.findIndex(s => s.id === editingServiceId);
    if (idx >= 0) data.services[idx] = svc;
  } else {
    data.services.push(svc);
  }
  document.getElementById('modal-service').classList.remove('open');
  render();
  toast(editingServiceId ? `已更新 ${name}` : `已添加 ${name}`);
};

// ============================================================
// GROUP MODAL
// ============================================================
function openGroupModal(group) {
  editingGroupId = group ? group.id : null;
  document.getElementById('modal-group-title').textContent = group ? '编辑分组' : '添加分组';
  document.getElementById('fg-name').value = group ? group.name : '';
  selectedGroupEmoji = group ? (group.icon || '📁') : '📁';
  buildEmojiGrid('group-emoji-grid', GROUP_EMOJIS, () => selectedGroupEmoji, v => { selectedGroupEmoji = v; });
  document.getElementById('modal-group').classList.add('open');
  setTimeout(() => document.getElementById('fg-name').focus(), 80);
}

document.getElementById('modal-group-close').onclick =
document.getElementById('modal-group-cancel').onclick = () =>
  document.getElementById('modal-group').classList.remove('open');

document.getElementById('modal-group-ok').onclick = () => {
  const name = document.getElementById('fg-name').value.trim();
  if (!name) { toast('请填写分组名称'); return; }
  if (editingGroupId) {
    const g = data.groups.find(g => g.id === editingGroupId);
    if (g) { g.name = name; g.icon = selectedGroupEmoji || '📁'; }
    toast(`已更新分组 ${name}`);
  } else {
    data.groups.push({ id: uid(), name, icon: selectedGroupEmoji || '📁' });
    toast(`已添加分组 ${name}`);
  }
  document.getElementById('modal-group').classList.remove('open');
  render();
};

document.getElementById('btn-add-group').onclick = () => openGroupModal(null);

function deleteGroup(id) {
  if (!confirm('删除该分组？分组内服务也会被删除。')) return;
  data.groups = data.groups.filter(g => g.id !== id);
  data.services = data.services.filter(s => s.gid !== id);
  if (activeGroupId === id) activeGroupId = 'all';
  render(); toast('分组已删除');
}

function deleteService(id) {
  data.services = data.services.filter(s => s.id !== id);
  render(); toast('服务已删除');
}

// ============================================================
// SETTINGS MODAL
// ============================================================
document.getElementById('btn-settings').onclick = () => {
  document.getElementById('fs-title').value = data.settings.title || '内网导航';
  document.getElementById('fs-bg').value = data.settings.bg || '';
  document.getElementById('fs-size').value = data.settings.size || '';
  document.getElementById('modal-settings').classList.add('open');
};
document.getElementById('modal-settings-close').onclick =
document.getElementById('modal-settings-cancel').onclick = () =>
  document.getElementById('modal-settings').classList.remove('open');

document.getElementById('modal-settings-ok').onclick = async () => {
  data.settings.title = document.getElementById('fs-title').value.trim() || '内网导航';
  data.settings.bg    = document.getElementById('fs-bg').value.trim();
  data.settings.size  = document.getElementById('fs-size').value;
  await saveData();
  document.getElementById('modal-settings').classList.remove('open');
  applySettings(); render();
  toast('设置已保存');
};

document.getElementById('btn-export').onclick = () => {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'intranet-nav.json';
  a.click();
  toast('配置已导出');
};

document.getElementById('btn-import').onchange = e => {
  const file = e.target.files[0];
  if (!file) return;
  const r = new FileReader();
  r.onload = async ev => {
    try {
      const d = JSON.parse(ev.target.result);
      if (d.groups && d.services) {
        data = d;
        await saveData();
        applyTheme(data.settings.theme || 'dark');
        render();
        toast('配置已导入');
      } else throw new Error();
    } catch { toast('JSON 格式错误'); }
  };
  r.readAsText(file);
  e.target.value = '';
};

document.getElementById('btn-reset').onclick = async () => {
  if (!confirm('重置所有数据为默认值？')) return;
  data = JSON.parse(JSON.stringify(DEFAULT_DATA));
  await saveData();
  applyTheme('dark');
  render();
  document.getElementById('modal-settings').classList.remove('open');
  toast('已重置为默认数据');
};

function applySettings() {
  const title = data.settings.title || '内网导航';
  document.getElementById('site-title-display').textContent = title;
  document.title = title;
  const bgLayer = document.getElementById('bg-layer');
  if (data.settings.bg) {
    bgLayer.style.backgroundImage = `url(${data.settings.bg})`;
    bgLayer.classList.add('active');
  } else {
    bgLayer.classList.remove('active');
    bgLayer.style.backgroundImage = '';
  }
  document.querySelectorAll('.cards-grid').forEach(g => {
    g.className = 'cards-grid ' + (data.settings.size || '');
  });
}

// ============================================================
// EMOJI GRID
// ============================================================
function buildEmojiGrid(containerId, emojis, getVal, setVal) {
  const grid = document.getElementById(containerId);
  grid.innerHTML = '';
  emojis.forEach(em => {
    const el = document.createElement('div');
    el.className = 'emoji-opt' + (getVal() === em ? ' selected' : '');
    el.textContent = em;
    el.onclick = () => {
      setVal(em);
      grid.querySelectorAll('.emoji-opt').forEach(e => e.classList.remove('selected'));
      el.classList.add('selected');
    };
    grid.appendChild(el);
  });
}

// ============================================================
// SEARCH
// ============================================================
document.getElementById('search').addEventListener('input', e => {
  searchQ = e.target.value.toLowerCase().trim();
  render();
});

document.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
    e.preventDefault();
    document.getElementById('search').focus();
  }
  if (e.key === 'Escape') {
    document.querySelectorAll('.modal-overlay.open').forEach(m => m.classList.remove('open'));
    if (searchQ) {
      searchQ = '';
      document.getElementById('search').value = '';
      render();
    }
  }
});

// ============================================================
// CLOCK
// ============================================================
function updateClock() {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  document.getElementById('clock-display').textContent = `${hh}:${mm}`;
  document.getElementById('hero-time').textContent = `${hh}:${mm}`;
  document.getElementById('hero-date').textContent =
    now.toLocaleDateString('zh-CN', { year:'numeric', month:'long', day:'numeric', weekday:'long' });
  const hr = now.getHours();
  const greets = [
    [5,  9,  '早上好，新的一天开始了 ☀️'],
    [9,  12, '上午好，工作顺利 💪'],
    [12, 14, '中午好，记得休息 🍱'],
    [14, 18, '下午好，继续加油 ⚡'],
    [18, 22, '晚上好，辛苦了 🌙'],
  ];
  const g = greets.find(([s, e]) => hr >= s && hr < e);
  document.getElementById('hero-greeting').textContent = g ? g[2] : '深夜了，注意休息 😴';
}
setInterval(updateClock, 1000);
updateClock();

// ============================================================
// BUTTONS
// ============================================================
document.getElementById('btn-edit').onclick = () => setEditMode(true);
document.getElementById('btn-save').onclick = async () => { await saveData(); setEditMode(false); };

document.querySelectorAll('.modal-overlay').forEach(ov => {
  ov.addEventListener('click', e => { if (e.target === ov) ov.classList.remove('open'); });
});

// ============================================================
// TOAST
// ============================================================
let toastTimer;
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

// ============================================================
// INIT — load from chrome.storage
// ============================================================
(async () => {
  const saved = await Store.get();
  data = saved || JSON.parse(JSON.stringify(DEFAULT_DATA));
  applyTheme(data.settings.theme || 'dark');
  render();
  await saveData();
  bindFaviconListeners();
})();
