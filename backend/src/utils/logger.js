const fs = require('node:fs/promises');
const path = require('node:path');
const { requestContext } = require('../middleware/requestContext');

const logDir = process.env.LOG_DIR || './logs';
const levels = ['debug', 'info', 'warn', 'error'];
const minLevel = Math.max(0, levels.indexOf(process.env.LOG_LEVEL || 'info'));
const maxBytes = 5 * 1024 * 1024;
const maxPending = 1000;
const pm2Instance = process.env.NODE_APP_INSTANCE;
// PM2 can overlap generations of the same instance during a reload.
const workerSuffix = /^\d+$/.test(pm2Instance || '') ? `.pm2-${pm2Instance}-${process.pid}` : '';
const workerFilePattern = /^(debug|info|warn|error)\.pm2-\d+-\d+\.log(?:\.1)?$/;
const workerRetentionMs = 7 * 24 * 60 * 60 * 1000;
let nextPrune = 0;
let pending = 0;
let tail = Promise.resolve();
let fileWarning = false;

const warnFile = error => {
    if (fileWarning) return;
    fileWarning = true;
    console.error(JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'warn',
        message: 'File logging unavailable; console logging continues',
        error: error.message
    }));
};

const append = async (level, line) => {
    await fs.mkdir(logDir, { recursive: true });
    const target = path.join(logDir, `${level}${workerSuffix}.log`);
    const stat = await fs.stat(target).catch(error => {
        if (error.code === 'ENOENT') return null;
        throw error;
    });
    if (stat?.size && stat.size + Buffer.byteLength(line) > maxBytes) {
        await fs.rename(target, `${target}.1`);
    }
    await fs.appendFile(target, line);
    if (workerSuffix && Date.now() >= nextPrune) {
        nextPrune = Date.now() + 60 * 60 * 1000;
        try {
            for (const name of await fs.readdir(logDir)) {
                if (!workerFilePattern.test(name) || name.includes(`${workerSuffix}.log`)) continue;
                const file = path.join(logDir, name);
                const stat = await fs.stat(file).catch(error => {
                    if (error.code === 'ENOENT') return null;
                    throw error;
                });
                if (stat && Date.now() - stat.mtimeMs > workerRetentionMs) {
                    await fs.unlink(file).catch(error => {
                        if (error.code !== 'ENOENT') throw error;
                    });
                }
            }
        } catch (error) {
            warnFile(error);
        }
    }
};

const log = (level, message, meta = {}) => {
    if (levels.indexOf(level) < minLevel) return;
    const requestId = requestContext.getStore()?.requestId;
    const entry = JSON.stringify({
        ...(requestId && { request_id: requestId }),
        ...meta,
        timestamp: new Date().toISOString(),
        level,
        message
    });

    if (level === 'error') console.error(entry);
    else console.log(entry);

    if (pending >= maxPending) {
        warnFile(new Error('File log queue is full'));
        return;
    }
    pending++;
    tail = tail.then(async () => {
        try {
            await append(level, entry + '\n');
            fileWarning = false;
        } catch (error) {
            warnFile(error);
        } finally {
            pending--;
        }
    });
};

const readFileTail = async target => {
    let file;
    try {
        file = await fs.open(target, 'r');
        const { size } = await file.stat();
        const start = Math.max(0, size - maxBytes);
        const buffer = Buffer.alloc(size - start);
        const { bytesRead } = await file.read(buffer, 0, buffer.length, start);
        const lines = buffer.subarray(0, bytesRead).toString('utf8').split('\n');
        return start ? lines.slice(1) : lines;
    } catch (error) {
        if (error.code === 'ENOENT') return [];
        throw error;
    } finally {
        await file?.close();
    }
};

const readLogEntries = async level => {
    const files = await fs.readdir(logDir).catch(error => {
        if (error.code === 'ENOENT') return [];
        throw error;
    });
    const entries = [];
    for (const name of files) {
        if (name === `${level}.log` || name === `${level}.log.1` ||
            (name.startsWith(`${level}.pm2-`) && workerFilePattern.test(name))) {
            for (const line of await readFileTail(path.join(logDir, name))) {
                if (!line) continue;
                try {
                    entries.push(JSON.parse(line));
                } catch {
                    // Skip a partial line if a worker is writing to the file.
                }
            }
        }
    }
    return entries;
};

module.exports = {
    info: (message, meta) => log('info', message, meta),
    error: (message, meta) => log('error', message, meta),
    warn: (message, meta) => log('warn', message, meta),
    debug: (message, meta) => log('debug', message, meta),
    flush: () => tail,
    readLogEntries
};
