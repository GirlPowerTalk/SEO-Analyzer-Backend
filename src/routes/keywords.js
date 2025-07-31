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
const geminiService_2 = require("../services/geminiService");
const auth_1 = require("../middleware/auth");
const router = (0, express_1.Router)();
const prisma = new prisma_1.PrismaClient();
// GET /keywords/:domainId - get keywords for a domain
router.get('/:domainId', auth_1.authenticateToken, (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const authReq = req;
    const domainId = Number(req.params.domainId);
    const { versionId } = req.query; // Get versionId from query params
    if (!domainId) {
        res.status(400).json({ error: 'Domain ID is required' });
        return;
    }
    try {
        console.log('Fetching keywords for domainId:', domainId, 'versionId:', versionId);
        // Determine where to look for keywords based on versionId
        const whereClause = versionId
            ? { domainVersionId: Number(versionId) }
            : { domainId, domainVersionId: null };
        // Get keywords for the specified version or main domain
        const keywords = yield prisma.keyword.findMany({
            where: whereClause,
            orderBy: { volume: 'desc' }
        });
        console.log('Found keywords count:', keywords.length);
        // If we already have keywords, return them
        if (keywords.length > 0) {
            console.log('Returning existing keywords:', keywords.length);
            console.log('Selected keywords:', keywords.filter(k => k.isSelected).map(k => k.term));
            res.json({ keywords });
            return;
        }
        // Otherwise, generate keywords using GPT-4o Mini and save
        console.log('No existing keywords, generating with GPT-4o Mini for domain:', domainId, 'versionId:', versionId);
        // Get domain for context
        const domain = yield prisma.domain.findUnique({
            where: { id: domainId },
            select: { url: true, context: true, userId: true, location: true }
        });
        if (!domain || domain.userId !== authReq.user.userId) {
            return res.status(403).json({ error: 'Access denied' });
        }
        // Get context from domain or extract if missing
        let context = domain.context;
        if (!context) {
            // Use GPT-4o Mini to extract context if not present
            const extraction = yield (0, geminiService_2.crawlAndExtractWithGpt4o)(domain.url, undefined, undefined, undefined, domain.location || undefined);
            context = extraction.extractedContext;
            yield prisma.domain.update({ where: { id: domainId }, data: { context } });
        }
        const gptKeywords = yield geminiService_1.gptService.generateKeywordsForDomain(domain.url, context, domain.location || undefined);
        // Save keywords to database with version support
        const savedKeywords = yield Promise.all(gptKeywords.keywords.map(kw => prisma.keyword.create({
            data: {
                term: kw.term,
                volume: kw.volume,
                difficulty: kw.difficulty,
                cpc: kw.cpc,
                domainId: versionId ? null : domainId, // Only set domainId if not a version
                domainVersionId: versionId ? Number(versionId) : null, // Set versionId if provided
                isSelected: false // Explicitly set default value
            }
        })));
        res.json({ keywords: savedKeywords });
    }
    catch (err) {
        console.error('Keyword fetch error:', err);
        res.status(500).json({ error: 'Failed to fetch keywords', details: err.message });
    }
}));
// PATCH /keywords/:domainId/selection - update selected keywords
router.patch('/:domainId/selection', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const domainId = Number(req.params.domainId);
    const { versionId } = req.query; // Get versionId from query params
    let { selectedKeywords } = req.body;
    console.log(`Updating keyword selection for domain ${domainId}, versionId: ${versionId}:`, selectedKeywords);
    if (!domainId || !Array.isArray(selectedKeywords)) {
        res.status(400).json({ error: 'Domain ID and selectedKeywords array are required' });
        return;
    }
    try {
        // Normalize keywords to lowercase for comparison
        const selectedKeywordsLower = selectedKeywords.map((k) => k.trim().toLowerCase());
        // Determine where to look for keywords based on versionId
        const whereClause = versionId
            ? { domainVersionId: Number(versionId) }
            : { domainId, domainVersionId: null };
        // Fetch all keywords for the domain/version
        const existingKeywords = yield prisma.keyword.findMany({ where: whereClause });
        // Add missing keywords (preserve original casing)
        for (const kw of selectedKeywords) {
            if (!existingKeywords.some(k => k.term.toLowerCase() === kw.trim().toLowerCase())) {
                yield prisma.keyword.create({
                    data: {
                        term: kw.trim(),
                        volume: 0,
                        difficulty: 'N/A',
                        cpc: 0,
                        domainId: versionId ? null : domainId, // Only set domainId if not a version
                        domainVersionId: versionId ? Number(versionId) : null, // Set versionId if provided
                        isSelected: true,
                    }
                });
            }
        }
        // Unselect all
        yield prisma.keyword.updateMany({
            where: whereClause,
            data: { isSelected: false }
        });
        console.log(`Unselected all keywords for domain ${domainId}, versionId: ${versionId}`);
        // Select all in the list (case-insensitive)
        // Prisma does not support 'in' with mode: 'insensitive', so update individually
        for (const kw of selectedKeywords) {
            yield prisma.keyword.updateMany({
                where: Object.assign(Object.assign({}, whereClause), { term: { equals: kw.trim(), mode: 'insensitive' } }),
                data: { isSelected: true }
            });
        }
        // Return updated keywords
        const updatedKeywords = yield prisma.keyword.findMany({ where: whereClause });
        console.log(`Returning ${updatedKeywords.length} keywords, ${updatedKeywords.filter(k => k.isSelected).length} selected`);
        res.json({ keywords: updatedKeywords });
    }
    catch (err) {
        console.error('Keyword selection update error:', err);
        res.status(500).json({ error: 'Failed to update keyword selection', details: err.message });
    }
}));
// GET /keywords/stream/:domainId - stream keywords for a domain in real-time
router.get('/stream/:domainId', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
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
        res.status(400).json({ error: 'Domain ID is required' });
        return;
    }
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    const sendEvent = (event, data) => {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    try {
        console.log('Streaming keywords for domainId:', domainId, 'versionId:', versionId);
        // Determine where to look for keywords based on versionId
        const whereClause = versionId
            ? { domainVersionId: Number(versionId) }
            : { domainId, domainVersionId: null };
        // Get keywords for the specified version or main domain
        const keywords = yield prisma.keyword.findMany({
            where: whereClause,
            orderBy: { volume: 'desc' }
        });
        // If we already have keywords, stream them
        if (keywords.length > 0) {
            console.log(`Streaming ${keywords.length} existing keywords for domain ${domainId}, versionId: ${versionId}`);
            console.log('Selected keywords:', keywords.filter(k => k.isSelected).map(k => k.term));
            sendEvent('progress', { message: 'Loading existing keywords...' });
            for (const kw of keywords) {
                sendEvent('keyword', kw);
            }
            sendEvent('complete', {});
            res.end();
            return;
        }
        // Otherwise, generate keywords using AI and stream as we process
        sendEvent('progress', { message: 'Analyzing brand context and market positioning for keyword discovery...' });
        // Get domain for context
        const domain = yield prisma.domain.findUnique({
            where: { id: domainId },
            select: { url: true, context: true }
        });
        if (!domain) {
            sendEvent('error', { error: 'Domain not found' });
            res.end();
            return;
        }
        let context = domain.context;
        if (!context) {
            sendEvent('progress', { message: 'Extracting comprehensive brand context with advanced AI analysis...' });
            const extraction = yield (0, geminiService_2.crawlAndExtractWithGpt4o)(domain.url);
            context = extraction.extractedContext;
            yield prisma.domain.update({ where: { id: domainId }, data: { context } });
        }
        sendEvent('progress', { message: 'Generating high-impact keywords using advanced SEO intelligence...' });
        const gptKeywords = yield geminiService_1.gptService.generateKeywordsForDomain(domain.url, context);
        sendEvent('progress', { message: 'Categorizing keywords by search intent and user behavior patterns...' });
        // Use all AI-generated keywords, not just top 10
        const allKeywords = gptKeywords.keywords;
        sendEvent('progress', { message: `Processing ${allKeywords.length} AI-generated keywords with real-world SEO metrics...` });
        for (let i = 0; i < allKeywords.length; i++) {
            const kw = allKeywords[i];
            // Save to DB with version support
            const saved = yield prisma.keyword.create({
                data: {
                    term: kw.term,
                    volume: kw.volume,
                    difficulty: kw.difficulty,
                    cpc: kw.cpc,
                    domainId: versionId ? null : domainId, // Only set domainId if not a version
                    domainVersionId: versionId ? Number(versionId) : null, // Set versionId if provided
                    isSelected: false
                }
            });
            sendEvent('keyword', saved);
            // Send progress update every 10 keywords
            if ((i + 1) % 10 === 0) {
                sendEvent('progress', { message: `Processed ${i + 1}/${allKeywords.length} keywords...` });
            }
        }
        sendEvent('progress', { message: `Advanced AI keyword generation complete! Generated ${allKeywords.length} high-value keywords with realistic SEO metrics.` });
        sendEvent('complete', {});
        res.end();
    }
    catch (err) {
        console.error('Keyword streaming error:', err);
        sendEvent('error', { error: err.message });
        res.end();
    }
}));
exports.default = router;
