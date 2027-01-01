(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const tr = (th, en) => currentLang === 'th' ? th : en;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);
  const state = { albums: [], detail: null, editorId: null, files: [], busy: false, photoIndex: 0, request: 0, page: false };
  const call = async (name, data) => {
    if (!functions) throw new Error(tr('เชื่อมต่อ Firebase ไม่สำเร็จ', 'Firebase is unavailable.'));
    try {
      return (await functions.httpsCallable(name, { timeout: 120000 })(data)).data;
    } catch (error) {
      const stages = {
        create: tr('สร้างอัลบั้ม', 'Create album'),
        upload: tr('อัปโหลดรูป', 'Upload photo'),
        update: tr('บันทึกและเผยแพร่', 'Save and publish'),
        cover: tr('เลือกภาพปก', 'Set cover'),
        removePhoto: tr('ลบรูป', 'Remove photo'),
        delete: tr('ลบอัลบั้ม', 'Delete album')
      };
      if (error.code === 'functions/internal' || error.code === 'functions/not-found' || error.code === 'functions/unavailable') {
        const stage = stages[data.action] || tr('โหลดอัลบั้ม', 'Load albums');
        throw new Error(stage + ' · ' + tr('ระบบหลังบ้านตอบกลับไม่สำเร็จ กรุณาตรวจสอบการ deploy และบันทึก Cloud Functions', 'Backend request failed. Check deployment and Cloud Functions logs.') + ' (' + error.code + ')');
      }
      throw error;
    }
  };
  const manage = data => call('galleryManage', data);
  const read = data => call('galleryRead', data);
  const visible = (id, show) => {
    const el = $(id);
    el.classList.toggle('hidden', !show);
    if (id === 'cg-editor' || id === 'cg-viewer') el.classList.toggle('flex', show);
  };
  const dateLabel = date => {
    const d = new Date(date + 'T12:00:00');
    return Number.isNaN(d.getTime()) ? date : d.toLocaleDateString(currentLang === 'th' ? 'th-TH' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  };
  const message = error => error?.message || tr('เกิดข้อผิดพลาด กรุณาลองอีกครั้ง', 'Something went wrong. Please try again.');
  const notify = (title, text) => showDialog(title, text);
  const urlFor = id => {
    const url = new URL(location.href);
    if (id) url.searchParams.set('album', id); else url.searchParams.delete('album');
    return url;
  };
  const setUrl = (id, replace = false) => history[replace ? 'replaceState' : 'pushState']({}, '', urlFor(id));
  const status = text => { $('cg-list-status').textContent = text; };
  function renderList() {
    const search = $('cg-search').value.trim().toLocaleLowerCase();
    const year = $('cg-year').value;
    const years = [...new Set(state.albums.map(a => a.date.slice(0, 4)))].sort().reverse();
    $('cg-year').innerHTML = '<option value="">' + tr('ทุกปี', 'All years') + '</option>' +
      years.map(y => '<option value="' + esc(y) + '">' + (currentLang === 'th' ? Number(y) + 543 : esc(y)) + '</option>').join('');
    $('cg-year').value = years.includes(year) ? year : '';
    const albums = state.albums.filter(a => (!year || a.date.startsWith(year)) &&
      (a.title + ' ' + a.description).toLocaleLowerCase().includes(search));
    status(albums.length ? '' : tr('ยังไม่มีอัลบั้มหรือไม่พบรายการที่ค้นหา', 'No albums found.'));
    $('cg-albums').innerHTML = albums.map(a => `<article class="bg-white rounded-[1.5rem] border border-gray-100 shadow-sm overflow-hidden hover:shadow-lg transition-shadow">
      <button type="button" data-album="${esc(a.id)}" class="block w-full text-left group">
        <div class="aspect-[16/10] bg-orange-50 overflow-hidden flex items-center justify-center">
          ${a.coverUrl ? `<img src="${esc(a.coverUrl)}" alt="" loading="lazy" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500">` : '<span class="text-brand text-4xl">📷</span>'}
        </div>
        <div class="p-5">
          <p class="text-xs text-brand font-medium mb-2">${esc(dateLabel(a.date))}</p>
          <h2 class="text-xl font-bold text-gray-900 mb-2">${esc(a.title)}</h2>
          <p class="text-gray-500 text-sm">${a.count} ${tr('รูป', 'photos')}${!a.published ? ' · ' + tr('ฉบับร่าง', 'Draft') : ''}</p>
        </div>
      </button>
    </article>`).join('');
  }
  async function loadList() {
    const request = ++state.request;
    status(tr('กำลังโหลดอัลบั้ม...', 'Loading albums...'));
    $('cg-albums').innerHTML = '';
    try {
      const albums = await read({ admin: isAdmin });
      if (request !== state.request) return;
      state.albums = albums;
      renderList();
    } catch (error) {
      if (request === state.request) status(tr('โหลดอัลบั้มไม่สำเร็จ ', 'Could not load albums. ') + message(error));
    }
  }
  function renderDetail() {
    const a = state.detail;
    if (!a) return;
    visible('cg-edit', isAdmin);
    visible('cg-share', a.published);
    $('cg-detail-content').innerHTML = `<div class="bg-white rounded-2xl border border-gray-100 p-5 md:p-8 mb-6">
      <p class="text-brand text-sm font-medium mb-2">${esc(dateLabel(a.date))}${!a.published ? ' · ' + tr('ฉบับร่าง', 'Draft') : ''}</p>
      <h2 class="text-2xl md:text-4xl font-bold text-gray-900 mb-3">${esc(a.title)}</h2>
      <p class="text-gray-600 whitespace-pre-wrap">${esc(a.description)}</p>
      <p class="text-gray-400 text-sm mt-3">${a.photos.length} ${tr('รูป', 'photos')}</p>
    </div><div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-5">
      ${a.photos.map((p, i) => `<button type="button" data-photo="${i}" class="aspect-[4/3] rounded-xl overflow-hidden bg-gray-100 group">
        <img src="${esc(p.url)}" alt="${esc(p.name)}" loading="lazy" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300">
      </button>`).join('')}
    </div>`;
  }
  async function openAlbum(id, updateUrl = true) {
    const request = ++state.request;
    visible('cg-list-view', false); visible('cg-detail-view', true);
    $('cg-detail-content').textContent = tr('กำลังโหลดอัลบั้ม...', 'Loading album...');
    visible('cg-edit', false); visible('cg-share', false);
    try {
      const album = await read({ id, admin: isAdmin });
      if (request !== state.request) return;
      state.detail = album;
      if (updateUrl) setUrl(id);
      renderDetail();
      window.scrollTo(0, 0);
    } catch (error) {
      if (request !== state.request) return;
      state.detail = null;
      $('cg-detail-content').textContent = tr('ไม่พบอัลบั้มหรือไม่สามารถเปิดได้', 'Album unavailable or not found.');
    }
  }
  function showList(updateUrl = true) {
    state.detail = null;
    visible('cg-list-view', true); visible('cg-detail-view', false);
    if (updateUrl && new URL(location.href).searchParams.has('album')) setUrl(null);
    loadList();
  }
  function closeEditor() {
    if (state.busy) return;
    visible('cg-editor', false);
    state.files = [];
    $('cg-form').reset();
  }
  function editorPhotos(album) {
    $('cg-existing').innerHTML = (album?.photos || []).map(p => `<div class="border border-gray-200 rounded-xl overflow-hidden">
      <img src="${esc(p.url)}" alt="" class="w-full aspect-[4/3] object-cover">
      <div class="p-2 flex flex-wrap gap-2 text-xs">
        <button type="button" data-cover="${esc(p.id)}" class="text-brand font-medium">${album.coverId === p.id ? tr('ภาพปก', 'Cover') : tr('ตั้งเป็นปก', 'Set cover')}</button>
        <button type="button" data-remove="${esc(p.id)}" class="text-red-600">${tr('ลบรูป', 'Remove')}</button>
      </div></div>`).join('');
  }
  async function openEditor(id = null) {
    if (!isAdmin) return;
    try {
      const album = id ? await read({ id, admin: true }) : null;
      state.editorId = id; state.files = []; renderPending();
      $('cg-form').reset();
      $('cg-editor-title').textContent = id ? tr('แก้ไขอัลบั้ม', 'Edit album') : tr('สร้างอัลบั้ม', 'Create album');
      $('cg-title').value = album?.title || '';
      const now = new Date();
      const localDate = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      $('cg-date').value = album?.date || localDate;
      $('cg-description').value = album?.description || '';
      $('cg-published').checked = !!album?.published;
      $('cg-progress').textContent = '';
      visible('cg-delete', !!id);
      editorPhotos(album);
      visible('cg-editor', true);
    } catch (error) { notify(tr('เปิดอัลบั้มไม่สำเร็จ', 'Could not open album'), message(error)); }
  }
  const readFile = file => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error(tr('อ่านไฟล์ไม่สำเร็จ', 'Could not read file.')));
    reader.readAsDataURL(file);
  });
  function busy(value) {
    state.busy = value;
    $('cg-form').querySelectorAll('button, input, textarea').forEach(el => { el.disabled = value; });
    $('cg-editor-close').disabled = value;
  }
  function editorFields() {
    return { title: $('cg-title').value.trim(), date: $('cg-date').value,
      description: $('cg-description').value.trim(), published: $('cg-published').checked };
  }
  async function refreshAfterChange() {
    if (!state.page) return;
    if (state.detail && state.detail.id === state.editorId) await openAlbum(state.editorId, false);
    else showList();
  }
  $('cg-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (state.busy || !isAdmin) return;
    const fields = editorFields();
    if (!fields.title) return;
    if (state.files.some(f => !['image/jpeg','image/png','image/webp'].includes(f.type) || f.size > 8 * 1024 * 1024)) {
      $('cg-progress').textContent = tr('กรุณาเลือกรูป JPEG, PNG หรือ WebP ไม่เกิน 8 MB ต่อรูป', 'Choose JPEG, PNG or WebP files up to 8 MB each.');
      return;
    }
    busy(true);
    try {
      if (!state.editorId) {
        const result = await manage({ action: 'create', ...fields });
        state.editorId = result.id;
        visible('cg-delete', true);
      }
      const total = state.files.length;
      let uploaded = 0;
      while (state.files.length) {
        const file = state.files[0];
        $('cg-progress').textContent = tr('กำลังอัปโหลด ', 'Uploading ') + (uploaded + 1) + '/' + total;
        const base64 = await readFile(file);
        await manage({ action: 'upload', id: state.editorId, type: file.type, name: file.name, base64 });
        state.files.shift(); uploaded++;
        $('cg-pending').innerHTML = state.files.map((f, i) => `<div class="text-sm bg-gray-50 rounded-lg px-3 py-2 truncate">${esc(f.name)}</div>`).join('');
      }
      $('cg-files').value = '';
      await manage({ action: 'update', id: state.editorId, ...fields });
      await refreshAfterChange();
      busy(false); closeEditor();
    } catch (error) {
      $('cg-progress').textContent = tr('บันทึกไม่สำเร็จ สามารถลองอีกครั้งได้ · ', 'Save failed. You can retry. · ') + message(error);
      if (state.editorId) {
        try { editorPhotos(await read({ id: state.editorId, admin: true })); } catch (_) {}
      }
      busy(false);
    }
  });
  function renderPending() {
    $('cg-pending').innerHTML = state.files.map((f, i) => `<div class="flex items-center justify-between gap-2 text-sm bg-gray-50 rounded-lg px-3 py-2"><span class="truncate">${esc(f.name)}</span><button type="button" data-pending="${i}" class="text-red-600 shrink-0">${tr('นำออก', 'Remove')}</button></div>`).join('');
    $('cg-progress').textContent = state.files.length ? state.files.length + ' ' + tr('ไฟล์ที่เลือก', 'files selected') : '';
  }
  function addFiles(input) {
    const selected = Array.from(input.files);
    const images = selected.filter(f => ['image/jpeg','image/png','image/webp'].includes(f.type));
    for (const file of images) {
      if (!state.files.some(f => f.name === file.name && f.size === file.size && f.lastModified === file.lastModified)) state.files.push(file);
    }
    input.value = '';
    renderPending();
    if (selected.length && !images.length) $('cg-progress').textContent = tr('ไม่พบไฟล์ภาพที่รองรับ', 'No supported images found.');
  }
  $('cg-files').addEventListener('change', event => addFiles(event.target));
  $('cg-folder').addEventListener('change', event => addFiles(event.target));
  $('cg-pending').addEventListener('click', event => {
    const button = event.target.closest('[data-pending]');
    if (!button || state.busy) return;
    state.files.splice(Number(button.dataset.pending), 1);
    renderPending();
  });
  $('cg-existing').addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button || state.busy || !state.editorId) return;
    const photoId = button.dataset.cover || button.dataset.remove;
    if (!photoId) return;
    const action = button.dataset.cover ? 'cover' : 'removePhoto';
    if (action === 'removePhoto' && !confirm(tr('ลบรูปนี้ถาวรหรือไม่?', 'Permanently remove this photo?'))) return;
    busy(true);
    try {
      await manage({ action, id: state.editorId, photoId });
      editorPhotos(await read({ id: state.editorId, admin: true }));
      await refreshAfterChange();
      $('cg-progress').textContent = tr('อัปเดตรูปแล้ว', 'Photo updated.');
    } catch (error) { $('cg-progress').textContent = message(error); }
    finally { busy(false); }
  });
  $('cg-delete').addEventListener('click', async () => {
    if (state.busy || !state.editorId || !confirm(tr('ลบอัลบั้มและรูปทั้งหมดถาวรหรือไม่?', 'Permanently delete this album and all its photos?'))) return;
    busy(true);
    try {
      await manage({ action: 'delete', id: state.editorId });
      busy(false); closeEditor();
      if (new URL(location.href).searchParams.has('album')) setUrl(null, true);
      showList(false);
    } catch (error) { $('cg-progress').textContent = message(error); busy(false); }
  });
  function showPhoto(index) {
    const photos = state.detail?.photos || [];
    if (!photos.length) return;
    state.photoIndex = (index + photos.length) % photos.length;
    const photo = photos[state.photoIndex];
    $('cg-view-image').src = photo.url;
    $('cg-view-image').alt = photo.name || '';
    $('cg-counter').textContent = (state.photoIndex + 1) + ' / ' + photos.length;
    visible('cg-viewer', true);
  }
  $('cg-download').addEventListener('click', async () => {
    const photo = state.detail?.photos[state.photoIndex];
    if (!photo) return;
    try {
      const response = await fetch(photo.url);
      if (!response.ok) throw new Error('Download failed');
      const objectUrl = URL.createObjectURL(await response.blob());
      const a = document.createElement('a'); a.href = objectUrl; a.download = photo.name || 'photo.jpg';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (error) { notify(tr('ดาวน์โหลดไม่สำเร็จ', 'Download failed'), message(error)); }
  });
  $('cg-share').addEventListener('click', async () => {
    if (!state.detail?.published) return;
    const link = urlFor(state.detail.id).toString();
    try {
      await navigator.clipboard.writeText(link);
      notify(tr('คัดลอกลิงก์แล้ว', 'Link copied'), tr('นำลิงก์ไปแชร์ให้เพื่อนได้เลย', 'Share the link with anyone.'));
    } catch (_) { prompt(tr('คัดลอกลิงก์อัลบั้ม', 'Copy album link'), link); }
  });
  $('cg-create').addEventListener('click', () => openEditor());
  $('cg-edit').addEventListener('click', () => openEditor(state.detail?.id));
  $('cg-cancel').addEventListener('click', closeEditor);
  $('cg-editor-close').addEventListener('click', closeEditor);
  $('cg-back').addEventListener('click', () => showList());
  $('cg-search').addEventListener('input', renderList);
  $('cg-year').addEventListener('change', renderList);
  $('cg-albums').addEventListener('click', event => {
    const button = event.target.closest('[data-album]');
    if (button) openAlbum(button.dataset.album);
  });
  $('cg-detail-content').addEventListener('click', event => {
    const button = event.target.closest('[data-photo]');
    if (button) showPhoto(Number(button.dataset.photo));
  });
  $('cg-view-close').addEventListener('click', () => visible('cg-viewer', false));
  $('cg-prev').addEventListener('click', () => showPhoto(state.photoIndex - 1));
  $('cg-next').addEventListener('click', () => showPhoto(state.photoIndex + 1));
  document.addEventListener('keydown', event => {
    if (!$('cg-viewer').classList.contains('hidden')) {
      if (event.key === 'Escape') visible('cg-viewer', false);
      if (event.key === 'ArrowLeft') showPhoto(state.photoIndex - 1);
      if (event.key === 'ArrowRight') showPhoto(state.photoIndex + 1);
    } else if (event.key === 'Escape' && !$('cg-editor').classList.contains('hidden')) closeEditor();
  });
  document.addEventListener('club-page-change', event => {
    state.page = event.detail === 'club-gallery';
    if (state.page) showList(Boolean(state.detail));
    else {
      ++state.request; state.detail = null;
      if (new URL(location.href).searchParams.has('album')) setUrl(null, true);
    }
  });
  let lastAdmin = null;
  window.refreshClubGalleryAdmin = () => {
    visible('cg-create', isAdmin);
    visible('cg-edit', isAdmin && !!state.detail);
    if (lastAdmin !== isAdmin) {
      lastAdmin = isAdmin;
      if (state.page) {
        if (state.detail && !isAdmin && !state.detail.published) {
          setUrl(null, true); showList(false);
        } else if (state.detail) openAlbum(state.detail.id, false);
        else loadList();
      }
    } else if (state.page) {
      if (state.detail) renderDetail(); else renderList();
    }
  };
  window.addEventListener('popstate', () => {
    const id = new URL(location.href).searchParams.get('album');
    if (id) { if (!state.page) switchPage('club-gallery'); openAlbum(id, false); }
    else if (state.page) showList(false);
  });
  const initialId = new URL(location.href).searchParams.get('album');
  if (initialId) { switchPage('club-gallery'); openAlbum(initialId, false); }
  window.refreshClubGalleryAdmin();
})();
