(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const tr = (th,en) => currentLang === 'th' ? th : en;
  const esc = v => String(v ?? '').replace(/[&<>"']/g,c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
  const visible = (id,show) => {
    $(id).classList.toggle('hidden',!show);
    if (id === 'cg-editor' || id === 'cg-viewer') $(id).classList.toggle('flex',show);
  };
  const uid = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)+Math.random().toString(36).slice(2);
  const state = { albums: [], legacy: [], page: false, detail: null, photos: [], index: 0, editing: null, request: 0, photoRequest: 0, urls: new Map(), busy: false };
  const key = () => String(window.CLUB_DRIVE_API_KEY || '').trim();
  const notify = (title,message) => showDialog(title,message);
  const urlFor = id => { const u=new URL(location.href); if(id) u.searchParams.set('album',id); else u.searchParams.delete('album'); return u; };
  const setUrl = (id,replace=false) => history[replace?'replaceState':'pushState']({},'',urlFor(id));
  const dateLabel = s => new Date(s+'T12:00:00').toLocaleDateString(currentLang === 'th' ? 'th-TH' : 'en-GB',{day:'numeric',month:'long',year:'numeric'});
  const dbRef = () => {
    if (!db) throw new Error(tr('เชื่อมต่อ Firebase ไม่ได้','Firebase is unavailable.'));
    return db.ref('club_drive_albums');
  };
  function parseFolder(value) {
    let u;
    try { u=new URL(value.trim()); } catch (_) { return null; }
    if (u.protocol !== 'https:' || u.hostname !== 'drive.google.com') return null;
    const match=u.pathname.match(/^\/drive\/(?:u\/\d+\/)?folders\/([A-Za-z0-9_-]+)/);
    const id=match?.[1] || (u.pathname === '/open' ? u.searchParams.get('id') : '');
    const resourceKey=u.searchParams.get('resourcekey') || '';
    if (!id || !/^[A-Za-z0-9_-]+$/.test(id) || !/^[A-Za-z0-9_-]*$/.test(resourceKey)) return null;
    return {folderId:id,resourceKey};
  }
  const folderLink = a => 'https://drive.google.com/drive/folders/'+encodeURIComponent(a.folderId)+(a.resourceKey?'?resourcekey='+encodeURIComponent(a.resourceKey):'');
  async function driveRequest(path,params,resourceId,resourceKey) {
    if (!key()) throw new Error(tr('ยังไม่ได้ตั้งค่า Google Drive API key','Google Drive API key is not configured.'));
    const u=new URL('https://www.googleapis.com/drive/v3/'+path);
    for (const [k,v] of Object.entries({...params,key:key()})) if(v) u.searchParams.set(k,v);
    const headers={};
    if (resourceId && resourceKey) headers['X-Goog-Drive-Resource-Keys']=resourceId+'/'+resourceKey;
    const response=await fetch(u,{headers});
    if (!response.ok) throw new Error(tr('อ่าน Google Drive ไม่สำเร็จ','Could not read Google Drive')+' ('+response.status+'). '+tr('ตรวจลิงก์และการเข้าถึงโฟลเดอร์','Check the folder link and its sharing access.'));
    return response;
  }
  async function listPhotos(a) {
    const photos=[]; let token='';
    do {
      const response=await driveRequest('files',{
        q:"'"+a.folderId+"' in parents and trashed = false and (mimeType = 'image/jpeg' or mimeType = 'image/png' or mimeType = 'image/webp' or mimeType = 'image/gif')",
        fields:'nextPageToken,files(id,name,mimeType,resourceKey)',pageSize:'100',pageToken:token,
        supportsAllDrives:'true',includeItemsFromAllDrives:'true'
      },a.folderId,a.resourceKey);
      const data=await response.json(); photos.push(...(data.files || [])); token=data.nextPageToken || '';
    } while(token);
    return photos.sort((a,b) => a.name.localeCompare(b.name,undefined,{numeric:true}));
  }
  async function photoUrl(p) {
    if (p.url) return p.url; // Existing static albums remain viewable.
    if (!state.urls.has(p.id)) {
      const promise=driveRequest('files/'+encodeURIComponent(p.id),{alt:'media',supportsAllDrives:'true'},p.id,p.resourceKey)
        .then(r => r.blob()).then(blob => URL.createObjectURL(blob))
        .catch(e => { state.urls.delete(p.id); throw e; });
      state.urls.set(p.id,promise);
    }
    return state.urls.get(p.id);
  }
  async function load() {
    const request=++state.request;
    let legacy=[], albums=[], failure='';
    try {
      const r=await fetch('gallery/albums.json',{cache:'no-cache'});
      if(r.ok) { const data=await r.json(); if(Array.isArray(data)) legacy=data.map(a => ({...a,legacy:true})); }
    } catch (_) {}
    try {
      const snap=await dbRef().once('value');
      albums=Object.entries(snap.val() || {}).map(([id,a]) => ({id,...a}));
    } catch (e) { failure=e.message || tr('โหลดรายการไม่ได้','Could not load albums.'); }
    if(request!==state.request) return false;
    state.legacy=legacy; state.albums=[...albums,...legacy]; state.failure=failure;
    return true;
  }
  function renderList() {
    const year=$('cg-year').value, q=$('cg-search').value.trim().toLowerCase();
    const years=[...new Set(state.albums.map(a => (a.date || '').slice(0,4)).filter(Boolean))].sort().reverse();
    $('cg-year').innerHTML='<option value="">'+tr('ทุกปี','All years')+'</option>'+years.map(y => '<option value="'+esc(y)+'">'+(currentLang==='th'?Number(y)+543:esc(y))+'</option>').join('');
    $('cg-year').value=years.includes(year)?year:'';
    const list=state.albums.filter(a => (!year || a.date?.startsWith(year)) && ((a.title || '')+' '+(a.description || '')).toLowerCase().includes(q))
      .sort((a,b) => (b.date || '').localeCompare(a.date || ''));
    $('cg-list-status').textContent=state.failure ? tr('โหลดรายการออนไลน์ไม่สำเร็จ · ','Could not load online albums · ')+state.failure : list.length?'':tr('ยังไม่มีอัลบั้มหรือไม่พบรายการที่ค้นหา','No albums found.');
    $('cg-albums').innerHTML=list.map(a => {
      const cover=(a.photos || []).find(p => p.id===a.coverId) || a.photos?.[0];
      return `<article class="bg-white rounded-[1.5rem] border border-gray-100 shadow-sm overflow-hidden hover:shadow-lg">
        <button type="button" data-album="${esc(a.id)}" class="block w-full text-left">
          <div class="aspect-[16/10] bg-orange-50 overflow-hidden flex items-center justify-center">
            ${cover ? `<img src="${esc(cover.url)}" alt="" loading="lazy" class="w-full h-full object-cover">` : '<span class="text-4xl">📷</span>'}
          </div><div class="p-5"><p class="text-xs text-brand mb-2">${esc(dateLabel(a.date))}</p>
          <h2 class="text-xl font-bold mb-2">${esc(a.title)}</h2><p class="text-sm text-gray-500">${a.legacy ? tr('อัลบั้มเดิม','Existing album') : 'Google Drive'}</p></div>
        </button></article>`;
    }).join('');
  }
  async function showList(changeUrl=true) {
    ++state.photoRequest; state.detail=null; state.photos=[];
    visible('cg-list-view',true); visible('cg-detail-view',false);
    if(changeUrl && new URL(location.href).searchParams.has('album')) setUrl(null);
    $('cg-list-status').textContent=tr('กำลังโหลดอัลบั้ม...','Loading albums...');
    if(await load()) renderList();
  }
  function renderDetail() {
    const a=state.detail; if(!a) return;
    visible('cg-edit',isAdmin && !a.legacy); visible('cg-delete-album',isAdmin && !a.legacy); visible('cg-share',true);
    $('cg-detail-content').innerHTML=`<div class="bg-white rounded-2xl border border-gray-100 p-5 md:p-8 mb-6">
      <p class="text-brand text-sm mb-2">${esc(dateLabel(a.date))}</p><h2 class="text-2xl md:text-4xl font-bold mb-3">${esc(a.title)}</h2>
      <p class="text-gray-600 whitespace-pre-wrap">${esc(a.description)}</p></div>
      <p id="cg-photo-status" role="status" class="text-gray-500 mb-4"></p>
      <div id="cg-photo-grid" class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-5"></div>`;
  }
  // Fetch images only as they approach the viewport.
  let observer=null, active=0; const queue=[];
  function pump() {
    while(active<4 && queue.length) {
      const {img,p,request}=queue.shift();
      if(request!==state.photoRequest || !img.isConnected) continue;
      active++;
      photoUrl(p).then(url => { if(img.isConnected) img.src=url; }).catch(() => {
        if(img.isConnected) { img.alt=tr('โหลดรูปไม่ได้','Image unavailable'); img.classList.add('opacity-50'); }
      }).finally(() => { active--; pump(); });
    }
  }
  function renderPhotos(request) {
    const grid=$('cg-photo-grid'); if(!grid || request!==state.photoRequest) return;
    grid.innerHTML=state.photos.map((p,i) => `<button type="button" data-photo="${i}" class="aspect-[4/3] rounded-xl overflow-hidden bg-gray-100">
      <img data-img="${i}" alt="${esc(p.name)}" class="w-full h-full object-cover"></button>`).join('');
    observer?.disconnect();
    const enqueue=img => { const p=state.photos[Number(img.dataset.img)]; if(p) queue.push({img,p,request}); };
    if('IntersectionObserver' in window) {
      observer=new IntersectionObserver(entries => {
        for(const entry of entries) if(entry.isIntersecting) { observer.unobserve(entry.target); enqueue(entry.target); }
        pump();
      },{rootMargin:'300px'});
      grid.querySelectorAll('img').forEach(img => observer.observe(img));
    } else { grid.querySelectorAll('img').forEach(enqueue); pump(); }
  }
  async function openAlbum(id,changeUrl=true) {
    if(!state.albums.length) { if(!await load()) return; }
    const a=state.albums.find(x => x.id===id);
    if(!a) { notify(tr('ไม่พบอัลบั้ม','Album not found'),tr('กรุณาลองอีกครั้ง','Please try again.')); await showList(); return; }
    state.detail=a; state.photos=[];
    const request=++state.photoRequest;
    if(changeUrl) setUrl(id);
    visible('cg-list-view',false); visible('cg-detail-view',true); renderDetail(); window.scrollTo(0,0);
    const status=$('cg-photo-status');
    try {
      if(a.legacy) state.photos=a.photos || [];
      else if(!key()) {
        status.innerHTML=tr('ยังไม่ได้ตั้งค่า API key จึงแสดงโฟลเดอร์แบบฝัง','API key is not configured. Showing the embedded folder.');
        const frame=document.createElement('iframe');
        frame.src='https://drive.google.com/embeddedfolderview?id='+encodeURIComponent(a.folderId)+(a.resourceKey?'&resourcekey='+encodeURIComponent(a.resourceKey):'')+'#grid';
        frame.title=a.title; frame.className='w-full h-[65vh] rounded-xl border border-gray-200';
        $('cg-photo-grid').className='block'; $('cg-photo-grid').appendChild(frame); return;
      } else {
        status.textContent=tr('กำลังโหลดรูป...','Loading photos...');
        const photos=await listPhotos(a); if(request!==state.photoRequest) return; state.photos=photos;
      }
      status.textContent=state.photos.length ? '' : tr('ไม่พบรูปในโฟลเดอร์นี้','No photos found in this folder.');
      renderPhotos(request);
    } catch(e) { if(request===state.photoRequest) status.textContent=e.message; }
  }
  function openEditor(id=null) {
    if(!isAdmin) return;
    const a=id?state.albums.find(x => x.id===id && !x.legacy):null;
    if(id && !a) return;
    state.editing=a || null;
    $('cg-form').reset(); $('cg-title').value=a?.title || ''; $('cg-description').value=a?.description || '';
    $('cg-folder-url').value=a?folderLink(a):'';
    const d=new Date(); $('cg-date').value=a?.date || new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10);
    $('cg-editor-title').textContent=a?tr('แก้ไขอัลบั้ม','Edit album'):tr('สร้างอัลบั้ม','Create album');
    $('cg-progress').textContent=''; visible('cg-delete',!!a); visible('cg-editor',true);
  }
  function closeEditor() { if(state.busy) return; visible('cg-editor',false); state.editing=null; $('cg-form').reset(); }
  async function save() {
    if(!isAdmin || state.busy) return;
    const folder=parseFolder($('cg-folder-url').value);
    if(!folder) { $('cg-progress').textContent=tr('กรุณาใส่ลิงก์โฟลเดอร์ Google Drive ที่ถูกต้อง','Enter a valid Google Drive folder link.'); return; }
    const title=$('cg-title').value.trim(), date=$('cg-date').value, description=$('cg-description').value.trim();
    if(!title || !date) return;
    const id=state.editing?.id || uid(), record={title,date,description,...folder};
    state.busy=true; $('cg-save').disabled=true;
    $('cg-progress').textContent=tr('กำลังบันทึก...','Saving...');
    try {
      if(key()) await driveRequest('files/'+encodeURIComponent(folder.folderId),{fields:'id,name,mimeType',supportsAllDrives:'true'},folder.folderId,folder.resourceKey);
      await dbRef().child(id).set(record);
      state.busy=false; closeEditor();
      if(state.detail?.id===id) { state.detail={id,...record}; state.albums=state.albums.filter(a=>a.id!==id); state.albums.push(state.detail); await openAlbum(id,false); }
      else await showList();
    } catch(e) { $('cg-progress').textContent=tr('บันทึกไม่สำเร็จ · ','Save failed · ')+e.message; }
    finally { state.busy=false; $('cg-save').disabled=false; }
  }
  async function remove(id) {
    if(!isAdmin || !id || state.busy) return;
    const a=state.albums.find(x => x.id===id);
    if(!a || a.legacy) return;
    if(!confirm(tr('ลบรายการอัลบั้มจากเว็บหรือไม่? รูปใน Drive จะยังอยู่','Remove this album from the website? Drive files will remain.'))) return;
    state.busy=true;
    try { await dbRef().child(id).remove(); state.busy=false; closeEditor(); await showList(); }
    catch(e) { notify(tr('ลบไม่สำเร็จ','Delete failed'),e.message); }
    finally { state.busy=false; }
  }
  async function showPhoto(i) {
    const photos=state.photos; if(!photos.length) return;
    state.index=(i+photos.length)%photos.length; const p=photos[state.index];
    $('cg-view-image').removeAttribute('src'); $('cg-view-image').alt=p.name || '';
    $('cg-counter').textContent=(state.index+1)+' / '+photos.length; visible('cg-viewer',true);
    try { const url=await photoUrl(p); if(state.photos[state.index]===p) $('cg-view-image').src=url; }
    catch(e) { notify(tr('โหลดรูปไม่ได้','Could not load image'),e.message); }
  }
  $('cg-form').addEventListener('submit',e => { e.preventDefault(); save(); });
  $('cg-create').addEventListener('click',() => openEditor());
  $('cg-edit').addEventListener('click',() => openEditor(state.detail?.id));
  $('cg-delete').addEventListener('click',() => remove(state.editing?.id));
  $('cg-delete-album').addEventListener('click',() => remove(state.detail?.id));
  $('cg-cancel').addEventListener('click',closeEditor); $('cg-editor-close').addEventListener('click',closeEditor);
  $('cg-back').addEventListener('click',() => showList());
  $('cg-search').addEventListener('input',renderList); $('cg-year').addEventListener('change',renderList);
  $('cg-albums').addEventListener('click',e => { const b=e.target.closest('[data-album]'); if(b) openAlbum(b.dataset.album); });
  $('cg-detail-content').addEventListener('click',e => { const b=e.target.closest('[data-photo]'); if(b) showPhoto(Number(b.dataset.photo)); });
  $('cg-prev').addEventListener('click',() => showPhoto(state.index-1)); $('cg-next').addEventListener('click',() => showPhoto(state.index+1));
  $('cg-view-close').addEventListener('click',() => visible('cg-viewer',false));
  $('cg-download').addEventListener('click',async () => {
    const p=state.photos[state.index]; if(!p) return;
    try {
      const a=document.createElement('a'); a.href=await photoUrl(p); a.download=p.name || 'photo'; document.body.appendChild(a); a.click(); a.remove();
    } catch(e) { notify(tr('ดาวน์โหลดไม่ได้','Download failed'),e.message); }
  });
  $('cg-share').addEventListener('click',async () => {
    if(!state.detail) return; const link=urlFor(state.detail.id).toString();
    try { await navigator.clipboard.writeText(link); notify(tr('คัดลอกลิงก์แล้ว','Link copied'),tr('แชร์ลิงก์อัลบั้มได้เลย','Share the album link.')); }
    catch(_) { prompt(tr('คัดลอกลิงก์','Copy link'),link); }
  });
  document.addEventListener('keydown',e => {
    if(!$('cg-viewer').classList.contains('hidden')) {
      if(e.key==='Escape') visible('cg-viewer',false);
      if(e.key==='ArrowLeft') showPhoto(state.index-1);
      if(e.key==='ArrowRight') showPhoto(state.index+1);
    } else if(e.key==='Escape' && !$('cg-editor').classList.contains('hidden')) closeEditor();
  });
  window.refreshClubGalleryAdmin=() => {
    visible('cg-drive-setup',isAdmin && !key());
    visible('cg-create',isAdmin); visible('cg-edit',isAdmin && !!state.detail && !state.detail.legacy);
    visible('cg-delete-album',isAdmin && !!state.detail && !state.detail.legacy);
    if(!isAdmin && state.editing) closeEditor();
    if(state.page) { if(state.detail) renderDetail(); else showList(false); }
  };
  document.addEventListener('club-page-change',e => {
    state.page=e.detail==='club-gallery';
    if(state.page) showList(!!state.detail);
    else { ++state.photoRequest; state.detail=null; if(new URL(location.href).searchParams.has('album')) setUrl(null,true); }
  });
  window.addEventListener('popstate',() => {
    const id=new URL(location.href).searchParams.get('album');
    if(id) { if(!state.page) switchPage('club-gallery'); openAlbum(id,false); }
    else if(state.page) showList(false);
  });
  const initial=new URL(location.href).searchParams.get('album');
  if(initial) { switchPage('club-gallery'); openAlbum(initial,false); }
  window.refreshClubGalleryAdmin();
})();
