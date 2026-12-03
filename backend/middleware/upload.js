/**
 * Image uploads.
 *
 * `singleImage(field)` buffers one file in memory (max 5 MB) and writes nothing to disk, so it can be
 * placed after authentication/authorization. The controller then calls `storeImage(file, folder)`,
 * which verifies the content is JPEG, PNG or WebP from its magic bytes and saves it under
 * backend/uploads/<folder>/ with a server-generated name; the returned path is served at /uploads/...
 */
const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const multer = require('multer');
const { badRequest } = require('../services/errors');

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const UPLOAD_ROOT = path.join(__dirname, '..', 'uploads');

const startsWith = (buffer, bytes, offset = 0) =>
    buffer.length >= offset + bytes.length && bytes.every((byte, index) => buffer[offset + index] === byte);

const SIGNATURES = [
    { extension: 'jpg', matches: (buffer) => startsWith(buffer, [0xff, 0xd8, 0xff]) },
    { extension: 'png', matches: (buffer) => startsWith(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
    {
        extension: 'webp',
        matches: (buffer) => startsWith(buffer, [0x52, 0x49, 0x46, 0x46]) && startsWith(buffer, [0x57, 0x45, 0x42, 0x50], 8)
    }
];

/** File extension for a JPEG/PNG/WebP buffer, or null for anything else. */
const detectImageType = (buffer) => SIGNATURES.find((signature) => signature.matches(buffer))?.extension ?? null;

const memoryUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_IMAGE_BYTES, files: 1 }
});

const singleImage = (field) => (req, res, next) => {
    memoryUpload.single(field)(req, res, (error) => {
        if (!error) {
            return next();
        }
        if (error instanceof multer.MulterError) {
            const message = error.code === 'LIMIT_FILE_SIZE'
                ? 'Image must be 5 MB or smaller'
                : `Invalid file upload: only one image in the "${field}" field is accepted`;
            return res.status(400).json({ success: false, message });
        }
        return next(error);
    });
};

const folderPath = (folder) => path.join(UPLOAD_ROOT, folder);

/**
 * Verifies and saves an uploaded image. Throws a 400 ServiceError for non-image content.
 * @param {{ buffer: Buffer }} file multer memory file
 * @param {string} folder sub-folder of uploads/, e.g. 'dentist-profiles'
 * @returns {Promise<string>} public path, e.g. '/uploads/dentist-profiles/<uuid>.png'
 */
const storeImage = async (file, folder) => {
    const extension = detectImageType(file.buffer);
    if (!extension) {
        throw badRequest('Validation failed', [{ field: file.fieldname, message: 'Only JPEG, PNG or WebP images are allowed' }]);
    }
    const filename = `${crypto.randomUUID()}.${extension}`;
    await fs.mkdir(folderPath(folder), { recursive: true });
    await fs.writeFile(path.join(folderPath(folder), filename), file.buffer, { flag: 'wx' });
    return `/uploads/${folder}/${filename}`;
};

/**
 * Deletes an image previously returned by storeImage for the same folder; other paths are ignored.
 * A file that is already gone is not an error.
 */
const removeStoredImage = async (publicPath, folder) => {
    const prefix = `/uploads/${folder}/`;
    if (typeof publicPath !== 'string' || !publicPath.startsWith(prefix)) {
        return;
    }
    const filename = path.basename(publicPath);
    try {
        await fs.unlink(path.join(folderPath(folder), filename));
    } catch (error) {
        if (error.code !== 'ENOENT') {
            throw error;
        }
    }
};

module.exports = {
    MAX_IMAGE_BYTES,
    detectImageType,
    singleImage,
    storeImage,
    removeStoredImage
};
