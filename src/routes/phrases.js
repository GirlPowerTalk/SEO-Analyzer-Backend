"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const prisma_1 = require("../../generated/prisma");
const geminiService_1 = require("../services/geminiService");
const auth_1 = require("../middleware/auth");
const router = (0, express_1.Router)();
const prisma = new prisma_1.PrismaClient();
// GET /api/phrases/:domainId - stream phrases for selected keywords
router.get('/:domainId', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    // Handle authentication for SSE endpoint
    const token = req.query.token;
    if (!token) {
        res.status(401).json({ error: 'No token provided' });
        return;
    }
    try {
        // Verify token manually since we can't use middleware for SSE
        const jwt = require('jsonwebtoken');
        const JWT_SECRET = process.env.JWT_SECRET || 'your-super-secret-jwt-key-change-in-production';
        const decoded = jwt.verify(token, JWT_SECRET);
        req.user = { userId: decoded.userId, email: decoded.email };
    }
    catch (error) {
        res.status(401).json({ error: 'Invalid token' });
        return;
    }
    const domainId = Number(req.params.domainId);
    const { versionId } = req.query; // Get versionId from query params
    if (!domainId) {
        res.status(400).json({ error: 'Invalid domainId' });
        return;
    }
    // Set up SSE headers
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    const sendEvent = (event, data) => {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    try {
        // Determine where to look for keywords based on versionId
        const whereClause = versionId
            ? { domainVersionId: Number(versionId), isSelected: true }
            : { domainId, domainVersionId: null, isSelected: true };
        // Fetch selected keywords from DB, sorted by volume
        const keywords = yield prisma.keyword.findMany({
            where: whereClause,
            orderBy: { volume: 'desc' },
            select: { id: true, term: true }
        });
        console.log(`Found ${keywords.length} selected keywords for domain ${domainId}, versionId: ${versionId}:`, keywords.map(k => k.term));
        // Fetch domain and context
        const domainObj = yield prisma.domain.findUnique({ where: { id: domainId } });
        if (!domainObj || domainObj.userId !== req.user.userId) {
            sendEvent('error', { error: 'Access denied' });
            res.end();
            return;
        }
        const domain = (domainObj === null || domainObj === void 0 ? void 0 : domainObj.url) || '';
        const context = (domainObj === null || domainObj === void 0 ? void 0 : domainObj.context) || '';
        const location = (domainObj === null || domainObj === void 0 ? void 0 : domainObj.location) && domainObj.location.trim() ? domainObj.location.trim() : undefined;
        if (!keywords.length) {
            console.log(`No selected keywords found for domain ${domainId}, versionId: ${versionId}`);
            sendEvent('error', { error: 'No selected keywords found' });
            res.end();
            return;
        }
        // Send initial stats
        let totalPhrases = 0;
        let totalAIQueries = 0;
        let phrasesPerKeyword = {};
        sendEvent('progress', { message: 'Initializing intent-based AI phrase generation engine...' });
        sendEvent('stats', {
            totalKeywords: keywords.length,
            totalPhrases: 0,
            avgPerKeyword: 0,
            aiQueries: 0
        });
        for (let i = 0; i < keywords.length; i++) {
            const { id: keywordId, term } = keywords[i];
            try {
                sendEvent('progress', { message: `Generating diverse intent-based phrases for "${term}" (${i + 1}/${keywords.length}) - Creating local, comparison, and brand discovery queries...` });
                // Generate phrases using AI, now with domain and context
                const phrasesResult = yield geminiService_1.gptService.generatePhrases(term, domain, context, location);
                totalAIQueries += 1; // Count each AI call
                phrasesPerKeyword[term] = 0;
                for (const phrase of phrasesResult.phrases) {
                    // Save phrase to DB
                    const phraseRecord = yield prisma.phrase.create({
                        data: {
                            text: phrase,
                            keywordId,
                        }
                    });
                    sendEvent('phrase', {
                        keyword: term,
                        phrase: phraseRecord.text,
                        phraseId: phraseRecord.id
                    });
                    totalPhrases++;
                    phrasesPerKeyword[term]++;
                    // Calculate real-time stats
                    const avgPerKeyword = totalPhrases / (i + 1);
                    sendEvent('stats', {
                        totalKeywords: keywords.length,
                        totalPhrases,
                        avgPerKeyword: Math.round(avgPerKeyword * 10) / 10,
                        aiQueries: totalAIQueries
                    });
                }
                const locationText = location ? ` in ${location}` : '';
                sendEvent('progress', { message: `Generated ${phrasesResult.phrases.length} diverse intent-based phrases for "${term}"${locationText} - Mix of local, comparison, and brand discovery queries...` });
            }
            catch (err) {
                console.error(`Failed to generate phrases for "${term}":`, err);
                sendEvent('error', { error: `Failed to process "${term}": ${err.message}` });
            }
        }
        sendEvent('progress', { message: `Intent-based AI phrase generation complete! Generated ${totalPhrases} brand discovery phrases from ${totalAIQueries} AI intelligence queries.` });
        sendEvent('complete', {});
        res.end();
    }
    catch (err) {
        console.error('Phrase generation error:', err);
        sendEvent('error', { error: err.message });
        res.end();
    }
}));
// POST /api/phrases/:domainId - Add a new phrase for a keyword
router.post('/:domainId', auth_1.authenticateToken, (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const domainId = Number(req.params.domainId);
        const { keyword, phrase, versionId } = req.body;
        if (!domainId || !keyword || !phrase) {
            return res.status(400).json({ error: 'Missing required fields: domainId, keyword, phrase' });
        }
        if (!req.user) {
            return res.status(401).json({ error: 'Authentication required' });
        }
        // Verify domain ownership
        const domain = yield prisma.domain.findUnique({
            where: { id: domainId }
        });
        if (!domain || domain.userId !== req.user.userId) {
            return res.status(403).json({ error: 'Access denied' });
        }
        // Find the keyword
        const whereClause = versionId
            ? { domainVersionId: Number(versionId), term: keyword }
            : { domainId, domainVersionId: null, term: keyword };
        const keywordRecord = yield prisma.keyword.findFirst({
            where: whereClause
        });
        if (!keywordRecord) {
            return res.status(404).json({ error: 'Keyword not found' });
        }
        // Create the new phrase
        const phraseRecord = yield prisma.phrase.create({
            data: {
                text: phrase.trim(),
                keywordId: keywordRecord.id,
            }
        });
        res.status(201).json({
            success: true,
            phrase: {
                id: phraseRecord.id,
                text: phraseRecord.text,
                keywordId: phraseRecord.keywordId
            }
        });
    }
    catch (error) {
        console.error('Error adding phrase:', error);
        res.status(500).json({ error: 'Failed to add phrase' });
    }
}));
exports.default = router;
