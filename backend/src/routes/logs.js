const express = require('express');
const router = express.Router();
const { logsRateLimiter } = require('../middleware/rateLimiter');
const { readLogEntries } = require('../utils/logger');
const { HttpError } = require('../utils/httpError');

const levels = ['error', 'warn', 'info', 'debug'];
const parseCount = (value, fallback, max, field) => {
    if (value === undefined) return fallback;
    if (typeof value !== 'string' || !/^\d+$/.test(value) || Number(value) < 1) {
        throw new HttpError(400, 'INVALID_LOG_FILTER', `${field} must be a positive integer`);
    }
    return Math.min(Number(value), max);
};

const parseSince = (query, defaultMinutes) => {
    const minutes = parseCount(query.minutes, defaultMinutes, 525600, 'minutes');
    if (query.since !== undefined && typeof query.since !== 'string') {
        throw new HttpError(400, 'INVALID_LOG_FILTER', 'since must be a valid timestamp');
    }
    const since = query.since === undefined
        ? new Date(Date.now() - minutes * 60000)
        : new Date(query.since);
    if (Number.isNaN(since.getTime())) {
        throw new HttpError(400, 'INVALID_LOG_FILTER', 'since must be a valid timestamp');
    }
    return since;
};

const getEntries = async (level, limit, since = new Date(0)) => {
    const selectedLevels = level === 'all' ? levels : [level];
    if (selectedLevels.some(value => !levels.includes(value))) {
        throw new HttpError(400, 'INVALID_LOG_FILTER', 'Invalid log level');
    }
    const entries = (await Promise.all(selectedLevels.map(readLogEntries))).flat();
    return entries
        .filter(entry => entry && new Date(entry.timestamp) >= since)
        .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
        .slice(0, limit);
};

router.get('/', logsRateLimiter, async (req, res, next) => {
    try {
        const level = req.query.level ?? 'all';
        const limit = parseCount(req.query.limit, 100, 1000, 'limit');
        const since = parseSince(req.query, 60);
        const logs = await getEntries(level, limit, since);
        res.json({
            success: true,
            data: { logs, count: logs.length, filters: { level, since: since.toISOString(), limit } }
        });
    } catch (error) {
        next(error);
    }
});

router.get('/errors', logsRateLimiter, async (req, res, next) => {
    try {
        const limit = parseCount(req.query.limit, 50, 1000, 'limit');
        const since = parseSince(req.query, 10);
        const errors = await getEntries('error', limit, since);
        res.json({ success: true, data: { errors, count: errors.length, since: since.toISOString() } });
    } catch (error) {
        next(error);
    }
});

router.get('/tail', logsRateLimiter, async (req, res, next) => {
    try {
        const limit = parseCount(req.query.lines, 50, 500, 'lines');
        const logs = await getEntries(req.query.level ?? 'all', limit);
        res.json({ success: true, data: { logs, count: logs.length } });
    } catch (error) {
        next(error);
    }
});

module.exports = router;
