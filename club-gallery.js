(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const tr = (th, en) => currentLang === 'th' ? th : en;
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const uid = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
  const state = { albums: [], loaded: false, page: false, detail: null, editor: null, pending: new Map(), previews: new Map(), changed: false, index: 0 };
  const visible = (id, show) => {
    $(id).classList.toggle('hidden', !show);
    if (id === 'cg-editor' || id === 'cg-viewer') $(id).classList.toggle('flex', show);
  };
  const dateLabel = s => new Date(s + 'T12:00:00').toLocaleDateString(currentLang === 'th' ? 'th-TH' : 'en-GB', {day:'numeric',month:'long',year:'numeric'});
  const urlFor = id => { const u = new URL(location.href); if (id) u.searchParams.set('album', id); else u.searchParams.delete('album'); return u; };
  const setUrl = (id, replace = false) => history[replace ? 'replaceState' : 'pushState']({}, '', urlFor(id));
  const notify = (title, message) => showDialog(title, message);
  async function load() {
    if (state.loaded) return;
    $('cg-list-status').textContent = tr('กำลังโหลดอัลบั้ม...', 'Loading albums...');
    const response = await fetch('gallery/albums.json', { cache: 'no-cache' });
    if (!response.ok) throw new Error(tr('โหลดไฟล์รายการอัลบั้มไม่ได้', 'Could not load album manifest.'));
    const albums = await response.json();
    if (!Array.isArray(albums)) throw new Error('Invalid album manifest.');
    state.albums = albums; state.loaded = true;
  }
  function renderList() {
    const year = $('cg-year').value;
    const years = [...new Set(state.albums.map(a => a.date.slice(0,4)))].sort().reverse();
    $('cg-year').innerHTML = '<option value="">' + tr('ทุกปี','All years') + '</option>' +
      years.map(y => '<option value="' + esc(y) + '">' + (currentLang === 'th' ? Number(y)+543 : esc(y)) + '</option>').join('');
    $('cg-year').value = years.includes(year) ? year : '';
    const q = $('cg-search').value.trim().toLowerCase();
    const list = state.albums.filter(a => (!year || a.date.startsWith(year)) && (a.title+' '+a.description).toLowerCase().includes(q))
      .sort((a,b) => b.date.localeCompare(a.date));
    $('cg-list-status').textContent = list.length ? '' : tr('ยังไม่มีอัลบั้มหรือไม่พบรายการที่ค้นหา','No albums found.');
    $('cg-albums').innerHTML = list.map(a => {
      const cover = a.photos.find(p => p.id === a.coverId) || a.photos[0];
      return `<article class="bg-white rounded-[1.5rem] border border-gray-100 shadow-sm overflow-hidden hover:shadow-lg">
        <button type="button" data-album="${esc(a.id)}" class="block w-full text-left group">
          <div class="aspect-[16/10] bg-orange-50 overflow-hidden flex items-center justify-center">
            ${cover ? `<img src="${esc(previewUrl(cover))}" alt="" loading="lazy" class="w-full h-full object-cover group-hover:scale-105 transition-transform">` : '<span class="text-4xl">📷</span>'}
          </div><div class="p-5"><p class="text-xs text-brand mb-2">${esc(dateLabel(a.date))}</p>
          <h2 class="text-xl font-bold mb-2">${esc(a.title)}</h2><p class="text-sm text-gray-500">${a.photos.length} ${tr('รูป','photos')}</p></div>
        </button></article>`;
    }).join('');
  }
  async function showList(changeUrl = true) {
    state.detail = null; visible('cg-list-view', true); visible('cg-detail-view', false);
    if (changeUrl && new URL(location.href).searchParams.has('album')) setUrl(null);
    try { await load(); renderList(); } catch (e) { $('cg-list-status').textContent = e.message; }
  }
  async function openAlbum(id, changeUrl = true) {
    try {
      await load();
      const a = state.albums.find(x => x.id === id);
      if (!a) throw new Error(tr('ไม่พบอัลบั้ม','Album not found.'));
      state.detail = a;
      if (changeUrl) setUrl(id);
      visible('cg-list-view', false); visible('cg-detail-view', true);
      renderDetail(); window.scrollTo(0,0);
    } catch (e) { notify(tr('เปิดอัลบั้มไม่ได้','Could not open album'), e.message); await showList(); }
  }
  function renderDetail() {
    const a = state.detail; if (!a) return;
    visible('cg-edit', isAdmin); visible('cg-delete-album', isAdmin); visible('cg-share', true);
    $('cg-detail-content').innerHTML = `<div class="bg-white rounded-2xl border border-gray-100 p-5 md:p-8 mb-6">
      <p class="text-brand text-sm mb-2">${esc(dateLabel(a.date))}</p><h2 class="text-2xl md:text-4xl font-bold mb-3">${esc(a.title)}</h2>
      <p class="text-gray-600 whitespace-pre-wrap">${esc(a.description)}</p></div>
      <div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-5">${a.photos.map((p,i) =>
        `<button type="button" data-photo="${i}" class="aspect-[4/3] rounded-xl overflow-hidden bg-gray-100"><img src="${esc(previewUrl(p))}" alt="${esc(p.name)}" loading="lazy" class="w-full h-full object-cover"></button>`).join('')}</div>`;
  }

  // ZIP (stored entries) for a GitHub upload. No external service is needed.
  const crcTable = Uint32Array.from({length:256}, (_,n) => { let c=n; for(let k=0;k<8;k++) c=(c&1) ? 0xedb88320^(c>>>1) : c>>>1; return c>>>0; });
  const crc32 = bytes => { let c=0xffffffff; for(const b of bytes) c=crcTable[(c^b)&255]^(c>>>8); return (c^0xffffffff)>>>0; };
  function header(size, values) {
    const b = new Uint8Array(size), v = new DataView(b.buffer);
    for (const [offset, width, value] of values) width === 2 ? v.setUint16(offset,value,true) : v.setUint32(offset,value,true);
    return b;
  }
  async function zip(entries) {
    if (entries.length > 65535) throw new Error('Too many files.');
    const local = [], central = []; let offset=0, centralSize=0;
    const encoder = new TextEncoder(), now = new Date();
    const time = (now.getHours()<<11)|(now.getMinutes()<<5)|(now.getSeconds()>>1);
    const day = ((Math.max(1980,now.getFullYear())-1980)<<9)|((now.getMonth()+1)<<5)|now.getDate();
    for (const [name, blob] of entries) {
      const filename = encoder.encode(name), bytes = new Uint8Array(await blob.arrayBuffer()), crc = crc32(bytes);
      const l = header(30, [[0,4,0x04034b50],[4,2,20],[6,2,0x800],[10,2,time],[12,2,day],[14,4,crc],[18,4,bytes.length],[22,4,bytes.length],[26,2,filename.length]]);
      const c = header(46, [[0,4,0x02014b50],[4,2,20],[6,2,20],[8,2,0x800],[12,2,time],[14,2,day],[16,4,crc],[20,4,bytes.length],[24,4,bytes.length],[28,2,filename.length],[42,4,offset]]);
      local.push(l,filename,bytes); central.push(c,filename);
      offset += l.length+filename.length+bytes.length; centralSize += c.length+filename.length;
      if (offset+centralSize > 0xffffffff) throw new Error('ZIP exceeds 4 GB.');
    }
    const end = header(22, [[0,4,0x06054b50],[8,2,entries.length],[10,2,entries.length],[12,4,centralSize],[16,4,offset]]);
    return new Blob([...local,...central,end], {type:'application/zip'});
  }
  async function exportBundle() {
    const manifest = JSON.stringify(state.albums.map(a => ({id:a.id,title:a.title,date:a.date,description:a.description,coverId:a.coverId,
      photos:a.photos.map(({id,url,name}) => ({id,url,name}))})), null, 2);
    const used = new Set(state.albums.flatMap(a => a.photos.map(p => p.url)));
    const entries = [['gallery/albums.json', new Blob([manifest], {type:'application/json'})],
      ...[...state.pending].filter(([path]) => used.has(path))];
    const blob = await zip(entries);
    const href = URL.createObjectURL(blob), a = document.createElement('a');
    a.href=href; a.download='club-gallery-update.zip'; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 3000);
  }
  async function openEditor(id = null) {
    try { await load(); } catch (e) { notify(tr('โหลดรายการไม่ได้','Load failed'), e.message); return; }
    if (!isAdmin) return;
    const a = id ? state.albums.find(x => x.id === id) : null;
    if (id && !a) return;
    state.editor = a ? {...a, photos:a.photos.map(p => ({...p}))} : {id:uid(),photos:[],coverId:''};
    $('cg-form').reset(); $('cg-title').value=a?.title || '';
    const d=new Date(); $('cg-date').value=a?.date || new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10);
    $('cg-description').value=a?.description || '';
    $('cg-editor-title').textContent = a ? tr('แก้ไขอัลบั้ม','Edit album') : tr('สร้างอัลบั้ม','Create album');
    $('cg-progress').textContent='';
    visible('cg-delete', !!a); renderEditorPhotos(); visible('cg-editor', true);
  }
  function renderEditorPhotos() {
    const a=state.editor; if (!a) return;
    $('cg-existing').innerHTML = a.photos.map(p => `<div class="border border-gray-200 rounded-xl overflow-hidden">
      <img src="${esc(previewUrl(p))}" alt="" class="w-full aspect-[4/3] object-cover">
      <div class="p-2 flex flex-wrap gap-2 text-xs"><button type="button" data-cover="${esc(p.id)}" class="text-brand">${a.coverId===p.id ? tr('ภาพปก','Cover') : tr('ตั้งเป็นปก','Set cover')}</button>
      <button type="button" data-remove="${esc(p.id)}" class="text-red-600">${tr('นำออก','Remove')}</button></div></div>`).join('');
    $('cg-progress').textContent = a.photos.length + ' ' + tr('รูปในอัลบั้ม','photos in album');
  }
  function addFiles(input) {
    if (!state.editor) return;
    const files=[...input.files]; let skipped=0;
    for (const f of files) {
      const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[f.type];
      if (!ext || f.size > 8*1024*1024) { skipped++; continue; }
      const id=uid(), path='gallery/photos/'+state.editor.id+'/'+id+'.'+ext;
      state.pending.set(path,f);
      // Preview local files using object URLs until the exported files are published.
      state.previews.set(path, URL.createObjectURL(f));
      state.editor.photos.push({id,url:path,name:f.name});
    }
    input.value=''; renderEditorPhotos();
    if (skipped) $('cg-progress').textContent += ' · '+skipped+' '+tr('ไฟล์ไม่รองรับหรือใหญ่เกิน 8 MB','unsupported or over 8 MB');
  }
  // Resolve previews without putting temporary URLs in the exported manifest.
  function previewUrl(p) { return state.previews.get(p.url) || p.url; }
  function renderPreviews() {
    renderEditorPhotos();
    const images=$('cg-existing').querySelectorAll('img');
    state.editor?.photos.forEach((p,i) => { if (images[i]) images[i].src=previewUrl(p); });
  }
  function closeEditor() {
    
    state.editor=null; visible('cg-editor',false); $('cg-form').reset();
  }
  function markChanged() {
    state.changed=true;
    $('cg-export-notice').classList.remove('hidden');
  }
  async function deleteAlbum(id) {
    if (!isAdmin || !id) return;
    if (!confirm(tr('นำอัลบั้มนี้ออกจากคลังรูปหรือไม่? การเปลี่ยนแปลงจะมีผลเมื่อเผยแพร่ไฟล์ใหม่', 'Remove this album? Changes take effect after publishing the updated files.'))) return;
    state.albums=state.albums.filter(a => a.id!==id);
    markChanged();
    closeEditor();
    await showList();
  }
  async function saveChanges() {
    if (!isAdmin || !state.editor) return;
    const a=state.editor;
    a.title=$('cg-title').value.trim(); a.date=$('cg-date').value; a.description=$('cg-description').value.trim();
    if (!a.title || !a.date || !a.photos.length) {
      $('cg-progress').textContent=tr('กรอกชื่อ วันที่ และเพิ่มอย่างน้อยหนึ่งรูป','Enter a title, date and at least one photo.');
      return;
    }
    if (!a.photos.some(p => p.id===a.coverId)) a.coverId=a.photos[0].id;
    const clean={id:a.id,title:a.title,date:a.date,description:a.description,coverId:a.coverId,photos:a.photos.map(({id,url,name}) => ({id,url,name}))};
    state.albums=state.albums.filter(x => x.id!==a.id); state.albums.push(clean);
    markChanged(); closeEditor();
    if (state.detail) {
      state.detail=state.albums.find(x => x.id===a.id) || null;
      if (state.detail) renderDetail(); else await showList();
    } else await showList();
  }
  $('cg-form').addEventListener('submit', e => { e.preventDefault(); saveChanges(); });
  $('cg-files').addEventListener('change', e => { addFiles(e.target); renderPreviews(); });
  $('cg-folder').addEventListener('change', e => { addFiles(e.target); renderPreviews(); });
  $('cg-existing').addEventListener('click', e => {
    const b=e.target.closest('button'); if (!b || !state.editor) return;
    if (b.dataset.cover) state.editor.coverId=b.dataset.cover;
    if (b.dataset.remove) {
      const p=state.editor.photos.find(x => x.id===b.dataset.remove);
      
      state.editor.photos=state.editor.photos.filter(x => x.id!==b.dataset.remove);
    }
    renderPreviews();
  });
  $('cg-delete').addEventListener('click', () => deleteAlbum(state.editor?.id));
  $('cg-delete-album').addEventListener('click', () => deleteAlbum(state.detail?.id));
  $('cg-create').addEventListener('click', () => openEditor());
  $('cg-edit').addEventListener('click', () => openEditor(state.detail?.id));
  $('cg-cancel').addEventListener('click', closeEditor);
  $('cg-editor-close').addEventListener('click', closeEditor);
  $('cg-back').addEventListener('click', () => showList());
  $('cg-search').addEventListener('input', renderList); $('cg-year').addEventListener('change', renderList);
  $('cg-albums').addEventListener('click', e => { const b=e.target.closest('[data-album]'); if(b) openAlbum(b.dataset.album); });
  function showPhoto(i) {
    const photos=state.detail?.photos || []; if (!photos.length) return;
    state.index=(i+photos.length)%photos.length; const p=photos[state.index];
    $('cg-view-image').src=previewUrl(p); $('cg-view-image').alt=p.name;
    $('cg-counter').textContent=(state.index+1)+' / '+photos.length; visible('cg-viewer',true);
  }
  $('cg-detail-content').addEventListener('click', e => { const b=e.target.closest('[data-photo]'); if(b) showPhoto(Number(b.dataset.photo)); });
  $('cg-prev').addEventListener('click', () => showPhoto(state.index-1)); $('cg-next').addEventListener('click', () => showPhoto(state.index+1));
  $('cg-view-close').addEventListener('click', () => visible('cg-viewer',false));
  $('cg-download').addEventListener('click', () => {
    const p=state.detail?.photos[state.index]; if (!p) return;
    const a=document.createElement('a'); a.href=previewUrl(p); a.download=p.name; document.body.appendChild(a); a.click(); a.remove();
  });
  $('cg-share').addEventListener('click', async () => {
    if (!state.detail) return; const link=urlFor(state.detail.id).toString();
    try { await navigator.clipboard.writeText(link); notify(tr('คัดลอกลิงก์แล้ว','Link copied'),tr('นำลิงก์ไปแชร์ได้เลย','Your link is ready to share.')); }
    catch (_) { prompt(tr('คัดลอกลิงก์','Copy link'),link); }
  });
  document.addEventListener('keydown', e => {
    if (!$('cg-viewer').classList.contains('hidden')) {
      if (e.key==='Escape') visible('cg-viewer',false);
      if (e.key==='ArrowLeft') showPhoto(state.index-1);
      if (e.key==='ArrowRight') showPhoto(state.index+1);
    } else if (e.key==='Escape' && !$('cg-editor').classList.contains('hidden')) closeEditor();
  });
  $('cg-export').addEventListener('click', async () => {
    try { await exportBundle(); } catch(e) { notify(tr('สร้าง ZIP ไม่สำเร็จ','ZIP failed'),e.message); }
  });
  window.refreshClubGalleryAdmin=() => {
    visible('cg-create',isAdmin); visible('cg-edit',isAdmin && !!state.detail); visible('cg-delete-album',isAdmin && !!state.detail);
    if (state.page && state.loaded) { if(state.detail) renderDetail(); else renderList(); }
    if (!isAdmin && state.editor) closeEditor();
  };
  document.addEventListener('club-page-change', e => {
    state.page=e.detail==='club-gallery';
    if (state.page) showList(!!state.detail);
    else { state.detail=null; if(new URL(location.href).searchParams.has('album')) setUrl(null,true); }
  });
  window.addEventListener('popstate', () => {
    const id=new URL(location.href).searchParams.get('album');
    if(id) { if(!state.page) switchPage('club-gallery'); openAlbum(id,false); }
    else if(state.page) showList(false);
  });
  window.addEventListener('beforeunload', e => { if(state.changed) { e.preventDefault(); e.returnValue=''; } });
  const initial=new URL(location.href).searchParams.get('album');
  if(initial) { switchPage('club-gallery'); openAlbum(initial,false); }
  window.refreshClubGalleryAdmin();
})();
