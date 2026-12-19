'use strict';
/**
 * Universal attachment API — /api/attachments
 * Upload (multi, per-file results), record listing, secure download/preview,
 * replace, delete, history, and the permission-aware Document Center list.
 * Files are served only after auth + org + module/record permission checks.
 */
const express = require('express');
const multer = require('multer');
const store = require('../../db/store');
const { requireAuth } = require('../middleware');
const { audit } = require('../util');
const fileStorage = require('../services/file-storage');
const attachments = require('../services/attachment-service');

const router = express.Router();
router.use(requireAuth);

const uploadMw = multer({
  storage: multer.memoryStorage(),
  limits: { files: 10, fileSize: 25 * 1024 * 1024, fields: 10 }
});
function handleUpload(middleware) {
  return (req, res, next) => middleware(req, res, error => {
    if (!error) return next();
    if (error.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: 'One or more files exceed the maximum upload size' });
    if (error.code === 'LIMIT_FILE_COUNT') return res.status(400).json({ error: 'You can upload at most 10 files at once' });
    return res.status(400).json({ error: error.message });
  });
}
const fail = (res, error) => res.status(error.status || 400).json({ error: error.message });
const clean = (v, m = 300) => String(v == null ? '' : v).trim().slice(0, m);

router.get('/modules', (req, res) => {
  res.json({
    modules: Object.entries(attachments.MODULES)
      .filter(([key]) => attachments.canViewModule(req, key))
      .map(([key, mod]) => ({ key, label: mod.label, allowZip: Boolean(mod.allowZip), requiresRecord: Boolean(mod.collection) })),
    maxMbPerFile: Math.round(attachments.maxBytes() / 1024 / 1024),
    scanStatus: attachments.scanStatus(),
    extensions: Object.keys(attachments.EXTENSIONS)
  });
});

/* Document Center */
router.get('/', (req, res) => {
  try { res.json(attachments.centerList(req, req.query)); }
  catch (error) { fail(res, error); }
});

router.post('/upload', handleUpload(uploadMw.array('files', 10)), async (req, res) => {
  try {
    const results = await attachments.createAttachments(req, {
      moduleKey: clean(req.body?.module, 60),
      recordId: clean(req.body?.recordId, 80) || null,
      description: req.body?.description,
      files: req.files || []
    });
    const ok = results.filter(r => r.ok);
    if (!ok.length) return res.status(400).json({ error: results[0]?.error || 'No file was uploaded', results });
    res.status(201).json({ results, uploaded: ok.length, failed: results.length - ok.length });
  } catch (error) { fail(res, error); }
});

router.post('/orphan-sweep', async (req, res) => {
  const { can } = require('../util');
  if (!can(req.user, 'admin', 'edit')) return res.status(403).json({ error: 'Administrator permission required' });
  const removed = attachments.orphanSweep(req);
  audit(req.org.id, req.user.id, 'cleanup', 'attachment', null, { removed });
  res.json({ removed });
});

router.get('/record/:module/:recordId', (req, res) => {
  try { res.json({ attachments: attachments.listForRecord(req, req.params.module, req.params.recordId) }); }
  catch (error) { fail(res, error); }
});

router.get('/:id', (req, res) => {
  const row = attachments.getAccessible(req, req.params.id, 'view');
  if (!row) return res.status(404).json({ error: 'Attachment not found' });
  res.json({ attachment: attachments.publicAttachment(row) });
});

router.get('/:id/history', (req, res) => {
  const row = attachments.getAccessible(req, req.params.id, 'view');
  if (!row) return res.status(404).json({ error: 'Attachment not found' });
  res.json({ history: row.history || [], downloads: row.downloadCount || 0, version: row.version || 1 });
});

const INLINE_EXTENSIONS = new Set(['pdf', 'jpg', 'jpeg', 'png', 'webp', 'gif', 'mp4', 'webm', 'ogg', 'mp3', 'm4a', 'wav', 'txt', 'csv']);
router.get('/:id/download', async (req, res, next) => {
  try {
    const row = attachments.getAccessible(req, req.params.id, 'view');
    if (!row || !row.storageKey) return res.status(404).json({ error: 'Attachment not found' });
    const stored = await fileStorage.get(row.storageKey, req.org.id);
    if (!stored || !stored.buffer) return res.status(404).json({ error: 'Attachment file is unavailable' });
    const inline = req.query.inline === '1' && INLINE_EXTENSIONS.has(row.ext);
    const filename = attachments.safeDownloadName(row.safeName || row.originalName || 'file', row.ext);
    res.setHeader('Content-Type', row.mimeType);
    res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${filename.replace(/"/g, '')}"; filename*=UTF-8''${encodeURIComponent(filename)}`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "sandbox");
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Content-Length', stored.buffer.length);
    store.update('attachments', row.id, { downloadCount: (row.downloadCount || 0) + 1 });
    audit(req.org.id, req.user.id, inline ? 'preview' : 'download', 'attachment', row.id, { module: row.module, filename });
    res.send(stored.buffer);
  } catch (error) { next(error); }
});

router.post('/:id/replace', handleUpload(uploadMw.single('file')), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'Choose a replacement file' });
    const updated = await attachments.replaceAttachment(req, req.params.id, req.file);
    res.json({ attachment: updated });
  } catch (error) { fail(res, error); }
});

router.delete('/:id', async (req, res) => {
  try {
    await attachments.removeAttachment(req, req.params.id);
    res.json({ message: 'Attachment deleted' });
  } catch (error) { fail(res, error); }
});

module.exports = router;
