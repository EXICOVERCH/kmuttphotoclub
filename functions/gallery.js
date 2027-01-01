const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { getApp } = require('firebase-admin/app');
const { getDatabase } = require('firebase-admin/database');
const { getStorage } = require('firebase-admin/storage');
const { randomUUID } = require('node:crypto');

module.exports = function createGalleryFunctions(adminUid) {
  const options = { region: 'asia-southeast1', maxInstances: 5, timeoutSeconds: 120 };
  const albums = () => getDatabase(getApp(), 'https://kmuttphotoclub-f1eb3-default-rtdb.asia-southeast1.firebasedatabase.app').ref('club_gallery');
  const bucket = () => getStorage().bucket('kmuttphotoclub-f1eb3.firebasestorage.app');
  const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const callable = (label, handler) => onCall(options, async request => {
    try {
      return await handler(request);
    } catch (error) {
      if (error instanceof HttpsError) throw error;
      console.error('Club gallery operation failed', { operation: label, action: request.data?.action, code: error.code, message: error.message });
      throw new HttpsError('internal', 'Gallery operation failed: ' + label + '.');
    }
  });
  const requireId = id => {
    if (typeof id !== 'string' || !idPattern.test(id)) throw new HttpsError('invalid-argument', 'Invalid gallery ID.');
    return id;
  };
  const requireAdmin = request => {
    if (!request.auth || request.auth.uid !== adminUid) throw new HttpsError('permission-denied', 'Administrator sign-in required.');
  };
  const fields = data => {
    const title = typeof data.title === 'string' ? data.title.trim() : '';
    const description = typeof data.description === 'string' ? data.description.trim() : '';
    const date = typeof data.date === 'string' ? data.date : '';
    if (!title || title.length > 150 || description.length > 2000 || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)))
      throw new HttpsError('invalid-argument', 'Enter a title and valid date.');
    return { title, description, date, published: data.published === true };
  };
  const summary = (id, album) => {
    const photos = Object.values(album.photos || {}).sort((a, b) => a.createdAt - b.createdAt);
    const cover = (album.photos || {})[album.coverId] || photos[0];
    return { id, title: album.title, description: album.description || '', date: album.date,
      published: album.published === true, coverUrl: cover?.url || '', count: photos.length, updatedAt: album.updatedAt || 0 };
  };
  const detail = (id, album) => ({
    ...summary(id, album), coverId: album.coverId || '',
    photos: Object.entries(album.photos || {}).map(([photoId, photo]) => ({ id: photoId, ...photo }))
      .sort((a, b) => a.createdAt - b.createdAt)
  });
  const read = callable('read', async request => {
    const data = request.data || {};
    const admin = data.admin === true;
    if (admin) requireAdmin(request);
    if (data.id) {
      const id = requireId(data.id);
      const album = (await albums().child(id).get()).val();
      if (!album || (!admin && !album.published)) throw new HttpsError('not-found', 'Album not found.');
      return detail(id, album);
    }
    const all = (await albums().get()).val() || {};
    return Object.entries(all).filter(([, album]) => admin || album.published)
      .map(([id, album]) => summary(id, album))
      .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt);
  });
  const manage = callable('manage', async request => {
    requireAdmin(request);
    const data = request.data || {};
    if (data.action === 'create') {
      const id = randomUUID();
      await albums().child(id).set({ ...fields(data), published: false, updatedAt: Date.now() });
      return { id };
    }
    const id = requireId(data.id);
    const ref = albums().child(id);
    const album = (await ref.get()).val();
    if (!album) throw new HttpsError('not-found', 'Album not found.');
    if (data.action === 'update') {
      const changes = fields(data);
      if (changes.published && !Object.keys(album.photos || {}).length)
        throw new HttpsError('failed-precondition', 'Add at least one photo before publishing.');
      await ref.update({ ...changes, updatedAt: Date.now() });
    } else if (data.action === 'upload') {
      const types = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
      const ext = types[data.type];
      if (!ext || typeof data.base64 !== 'string' || data.base64.length > 11200000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data.base64))
        throw new HttpsError('invalid-argument', 'Upload a JPEG, PNG or WebP image up to 8 MB.');
      const bytes = Buffer.from(data.base64, 'base64');
      const matches = (ext === 'jpg' && bytes[0] === 0xff && bytes[1] === 0xd8) ||
        (ext === 'png' && bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) ||
        (ext === 'webp' && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP');
      if (!matches || bytes.length > 8 * 1024 * 1024) throw new HttpsError('invalid-argument', 'Invalid image or image exceeds 8 MB.');
      const photoId = randomUUID();
      const token = randomUUID();
      const storage = bucket();
      const objectPath = `club-gallery/${id}/${photoId}.${ext}`;
      await storage.file(objectPath).save(bytes, { resumable: false, metadata: {
        contentType: data.type, metadata: { firebaseStorageDownloadTokens: token }
      } });
      const url = `https://firebasestorage.googleapis.com/v0/b/${storage.name}/o/${encodeURIComponent(objectPath)}?alt=media&token=${token}`;
      const photo = { url, path: objectPath, name: String(data.name || '').slice(0, 200), createdAt: Date.now() };
      await ref.child('photos').child(photoId).set(photo);
      await ref.child('updatedAt').set(Date.now());
      return { photoId };
    } else if (data.action === 'cover' || data.action === 'removePhoto') {
      const photoId = requireId(data.photoId);
      const photo = (album.photos || {})[photoId];
      if (!photo) throw new HttpsError('not-found', 'Photo not found.');
      if (data.action === 'cover') {
        await ref.update({ coverId: photoId, updatedAt: Date.now() });
      } else {
        if (album.published && Object.keys(album.photos || {}).length <= 1)
          throw new HttpsError('failed-precondition', 'Unpublish the album before removing its last photo.');
        await bucket().file(photo.path).delete({ ignoreNotFound: true });
        await ref.child('photos').child(photoId).remove();
        if (album.coverId === photoId) await ref.child('coverId').remove();
        await ref.child('updatedAt').set(Date.now());
      }
    } else if (data.action === 'delete') {
      await bucket().deleteFiles({ prefix: `club-gallery/${id}/` });
      await ref.remove();
    } else throw new HttpsError('invalid-argument', 'Unknown action.');
    return { id };
  });
  return { galleryRead: read, galleryManage: manage };
};
