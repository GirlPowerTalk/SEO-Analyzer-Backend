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
// Add asyncHandler utility at the top if not present
function asyncHandler(fn) {
    return function (req, res, next) {
        Promise.resolve(fn(req, res, next)).catch(next);
    };
}
// GET /domain/check/:url - Check if domain exists and return version info
router.get('/check/:url', auth_1.authenticateToken, asyncHandler((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    var _a;
    try {
        const { url } = req.params;
        const authReq = req;
        // Try multiple URL formats to find the domain
        const possibleUrls = [
            url, // Original URL as provided
            url.startsWith('http') ? url : `https://${url}`, // With https://
            url.startsWith('http') ? url : `http://${url}`, // With http://
            url.replace(/^https?:\/\//, '') // Without protocol
        ];
        let domain = null;
        // Try to find the domain with any of the possible URL formats
        for (const possibleUrl of possibleUrls) {
            domain = yield prisma.domain.findUnique({
                where: { url: possibleUrl },
                include: {
                    versions: {
                        orderBy: { version: 'desc' },
                        include: {
                            dashboardAnalyses: true,
                            crawlResults: { orderBy: { createdAt: 'desc' }, take: 1 }
                        }
                    },
                    dashboardAnalyses: true,
                    crawlResults: { orderBy: { createdAt: 'desc' }, take: 1 }
                }
            });
            if (domain) {
                break; // Found the domain, stop searching
            }
        }
        if (!domain || domain.userId !== authReq.user.userId) {
            return res.json({ exists: false });
        }
        // Return domain info with versions
        const versions = domain.versions.map((v) => {
            var _a;
            return ({
                id: v.id,
                version: v.version,
                name: v.name || `Version ${v.version}`,
                createdAt: v.createdAt,
                hasAnalysis: !!v.dashboardAnalyses[0],
                lastCrawl: (_a = v.crawlResults[0]) === null || _a === void 0 ? void 0 : _a.createdAt
            });
        });
        // Find the latest version
        const latestVersion = domain.versions[0]; // Versions are ordered by desc
        return res.json({
            exists: true,
            domainId: domain.id,
            url: domain.url,
            currentVersion: domain.version,
            versions,
            latestVersion: latestVersion ? {
                id: latestVersion.id,
                version: latestVersion.version,
                name: latestVersion.name,
                hasAnalysis: !!latestVersion.dashboardAnalyses[0]
            } : null,
            lastAnalyzed: ((_a = latestVersion === null || latestVersion === void 0 ? void 0 : latestVersion.dashboardAnalyses[0]) === null || _a === void 0 ? void 0 : _a.updatedAt) || domain.updatedAt
        });
    }
    catch (error) {
        console.error('Domain check error:', error);
        res.status(500).json({ error: 'Failed to check domain' });
    }
})));
// POST /domain - create/find domain, run extraction, and stream progress
router.post('/', auth_1.authenticateToken, asyncHandler((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const authReq = req;
    const { url, subdomains, customPaths, priorityUrls, createNewVersion = false, versionName, location } = req.body;
    // Validate input before setting SSE headers
    if (!url) {
        res.status(400).json({ error: 'URL is required' });
        return;
    }
    // Enforce that url is a domain, not a full URL
    const domainRegex = /^[a-zA-Z0-9][a-zA-Z0-9-]{1,61}[a-zA-Z0-9]\.[a-zA-Z]{2,}$/;
    if (!domainRegex.test(url)) {
        res.status(400).json({ error: 'Please provide a valid domain (not a full URL) in the first input.' });
        return;
    }
    // If subdomains provided, pass array to extraction logic
    // Otherwise, use main domain only
    const domainsToExtract = Array.isArray(subdomains) && subdomains.length > 0
        ? subdomains.map((sub) => `${sub}.${url}`)
        : [url];
    // Set headers for SSE
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    const sendEvent = (data) => {
        res.write(`data: ${JSON.stringify(data)}\n\n`);
    };
    // Helper function for consistent error handling in SSE
    const sendErrorAndEnd = (error, details) => {
        sendEvent({ type: 'error', error, details: details || error });
        res.end();
    };
    try {
        // 1. Check if domain exists
        sendEvent({ type: 'progress', message: 'Checking domain status and versioning...', progress: 5 });
        let domain = yield prisma.domain.findUnique({
            where: { url: domainsToExtract[0] },
            include: { versions: { orderBy: { version: 'desc' } } }
        });
        let domainVersion = null;
        let isNewVersion = false;
        if (domain) {
            if (domain.userId !== authReq.user.userId) {
                sendErrorAndEnd('Access denied', 'You do not have permission to access this domain');
                return;
            }
            // Update location if provided and different
            if (location && location !== domain.location) {
                yield prisma.domain.update({
                    where: { id: domain.id },
                    data: { location }
                });
                domain.location = location;
            }
            if (createNewVersion) {
                // Create new version
                const nextVersion = domain.version + 1;
                domainVersion = yield prisma.domainVersion.create({
                    data: {
                        domainId: domain.id,
                        version: nextVersion,
                        name: versionName || `Version ${nextVersion}`
                    }
                });
                // Update domain's current version
                yield prisma.domain.update({
                    where: { id: domain.id },
                    data: { version: nextVersion }
                });
                isNewVersion = true;
                sendEvent({ type: 'version_created', version: nextVersion, versionName: domainVersion.name });
            }
            else {
                // Use existing domain
                domainVersion = (domain === null || domain === void 0 ? void 0 : domain.versions.find(v => v.version === (domain === null || domain === void 0 ? void 0 : domain.version))) || null;
            }
        }
        else {
            // Create new domain
            domain = yield prisma.domain.create({
                data: {
                    url: domainsToExtract[0],
                    version: 1,
                    userId: authReq.user.userId,
                    location: location || null
                },
                include: {
                    versions: true
                }
            });
            // Create initial version
            domainVersion = yield prisma.domainVersion.create({
                data: {
                    domainId: domain.id,
                    version: 1,
                    name: 'Initial Analysis'
                }
            });
        }
        if (!domain || !domainVersion) {
            throw new Error('Failed to create domain or version');
        }
        sendEvent({ type: 'domain_created', domainId: domain.id, versionId: domainVersion.id, isNewVersion });
        // 2. Define progress callback for the crawler
        const onProgress = (progressData) => {
            // Enhance progress messages to be more realistic
            let enhancedMessage = progressData.step;
            if (progressData.phase === 'discovery') {
                if (progressData.step.includes('Validating')) {
                    enhancedMessage = 'Validating domain accessibility and technical requirements...';
                }
                else if (progressData.step.includes('Scanning')) {
                    enhancedMessage = 'Scanning website architecture and content structure...';
                }
                else if (progressData.step.includes('Mapping')) {
                    enhancedMessage = 'Mapping content hierarchy and navigation patterns...';
                }
            }
            else if (progressData.phase === 'content') {
                if (progressData.step.includes('Extracting')) {
                    enhancedMessage = 'Extracting and analyzing page content with advanced parsing...';
                }
                else if (progressData.step.includes('Processing')) {
                    enhancedMessage = 'Processing metadata and structured data for comprehensive analysis...';
                }
            }
            else if (progressData.phase === 'ai_processing') {
                if (progressData.step.includes('Running')) {
                    enhancedMessage = 'Running advanced AI analysis for brand context extraction...';
                }
                else if (progressData.step.includes('Extracting')) {
                    enhancedMessage = 'Extracting brand context and market positioning insights...';
                }
                else if (progressData.step.includes('Generating')) {
                    enhancedMessage = 'Generating comprehensive business intelligence and SEO insights...';
                }
            }
            else if (progressData.phase === 'validation') {
                if (progressData.step.includes('Validating')) {
                    enhancedMessage = 'Validating analysis results and quality assurance checks...';
                }
                else if (progressData.step.includes('Quality')) {
                    enhancedMessage = 'Quality assurance and data validation in progress...';
                }
                else if (progressData.step.includes('Finalizing')) {
                    enhancedMessage = 'Finalizing comprehensive brand analysis and preparing insights...';
                }
            }
            sendEvent(Object.assign(Object.assign({ type: 'progress' }, progressData), { step: enhancedMessage }));
        };
        // Determine crawl mode
        const hasPriorityUrls = Array.isArray(priorityUrls) && priorityUrls.length > 0;
        const hasCustomPaths = Array.isArray(customPaths) && customPaths.length > 0;
        let extraction;
        let totalTokenUsage = 0;
        try {
            if (!hasPriorityUrls && !hasCustomPaths) {
                extraction = yield (0, geminiService_1.crawlAndExtractWithGpt4o)(domainsToExtract, onProgress);
            }
            else {
                extraction = yield (0, geminiService_1.crawlAndExtractWithGpt4o)(domainsToExtract, onProgress, customPaths, priorityUrls);
            }
            totalTokenUsage += extraction.tokenUsage || 0;
        }
        catch (extractionError) {
            console.error('Extraction error:', extractionError);
            sendErrorAndEnd('Extraction failed', extractionError instanceof Error ? extractionError.message : 'Unknown extraction error');
            return;
        }
        // 5. Save final crawl result to version
        sendEvent({ type: 'progress', message: 'Saving analysis results...', progress: 98 });
        try {
            const crawlResult = yield prisma.crawlResult.create({
                data: {
                    domainVersion: {
                        connect: { id: domainVersion.id }
                    },
                    pagesScanned: extraction.pagesScanned,
                    analyzedUrls: JSON.stringify(extraction.analyzedUrls),
                    extractedContext: extraction.extractedContext,
                    tokenUsage: extraction.tokenUsage || 0,
                },
            });
            // 6. Update domain context
            yield prisma.domain.update({
                where: { id: domain.id },
                data: { context: extraction.extractedContext },
            });
            // 7. Send final result and close connection
            sendEvent({
                type: 'complete',
                result: {
                    domain,
                    domainVersion,
                    extraction: crawlResult,
                    isNewVersion,
                    tokenUsage: totalTokenUsage
                }
            });
            res.end();
        }
        catch (dbError) {
            console.error('Database error:', dbError);
            sendErrorAndEnd('Failed to save results', 'Database operation failed');
            return;
        }
    }
    catch (err) {
        console.error('Domain extraction streaming error:', err);
        sendErrorAndEnd('Failed to process domain', err.message);
    }
})));
// GET /domain/search - search domain by URL
router.get('/search', auth_1.authenticateToken, asyncHandler((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const authReq = req;
    const { url } = req.query;
    if (!url) {
        res.status(400).json({ error: 'URL parameter is required' });
        return;
    }
    try {
        const domain = yield prisma.domain.findUnique({
            where: { url: url },
            include: {
                versions: {
                    orderBy: { version: 'desc' },
                    include: {
                        dashboardAnalyses: true,
                        crawlResults: { orderBy: { createdAt: 'desc' }, take: 1 }
                    }
                }
            }
        });
        if (!domain || domain.userId !== authReq.user.userId) {
            res.status(404).json({ error: 'Domain not found' });
            return;
        }
        res.json({ domain });
    }
    catch (err) {
        console.error('Domain search error:', err);
        res.status(500).json({ error: 'Failed to search domain', details: err.message });
    }
})));
// GET /domain/:id - get domain and extraction data
router.get('/:id', auth_1.authenticateToken, asyncHandler((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const authReq = req;
    const id = Number(req.params.id);
    if (!id) {
        res.status(400).json({ error: 'Domain id is required' });
        return;
    }
    try {
        const domain = yield prisma.domain.findUnique({
            where: { id },
            include: {
                versions: {
                    orderBy: { version: 'desc' },
                    include: {
                        crawlResults: { orderBy: { createdAt: 'desc' }, take: 1 },
                        dashboardAnalyses: true
                    }
                },
                crawlResults: { orderBy: { createdAt: 'desc' }, take: 1 }
            }
        });
        if (!domain || domain.userId !== authReq.user.userId) {
            res.status(404).json({ error: 'Domain not found' });
            return;
        }
        // Find the latest version
        const latestVersion = domain.versions[0]; // Versions are ordered by desc
        const crawlResult = latestVersion === null || latestVersion === void 0 ? void 0 : latestVersion.crawlResults[0];
        res.json({
            domain,
            latestVersion,
            versions: domain.versions,
            extraction: crawlResult ? {
                pagesScanned: crawlResult.pagesScanned,
                analyzedUrls: JSON.parse(crawlResult.analyzedUrls),
                extractedContext: crawlResult.extractedContext
            } : null
        });
    }
    catch (err) {
        console.error('Domain fetch error:', err);
        res.status(500).json({ error: 'Failed to fetch domain', details: err.message });
    }
})));
// GET /domain/:id/versions - get all versions for a domain
router.get('/:id/versions', auth_1.authenticateToken, asyncHandler((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const authReq = req;
    const domainId = Number(req.params.id);
    if (!domainId) {
        return res.status(400).json({ error: 'Domain ID is required' });
    }
    // Fetch domain to check ownership
    const domain = yield prisma.domain.findUnique({ where: { id: domainId } });
    if (!domain || domain.userId !== authReq.user.userId) {
        return res.status(403).json({ error: 'Access denied' });
    }
    try {
        const versions = yield prisma.domainVersion.findMany({
            where: { domainId },
            orderBy: { version: 'desc' },
            include: {
                keywords: {
                    include: {
                        phrases: {
                            include: {
                                aiQueryResults: true
                            }
                        }
                    }
                }
            }
        });
        // Calculate metrics for each version
        const versionsWithMetrics = versions.map((version) => {
            // Flatten AI query results from keywords -> phrases -> aiQueryResults
            const aiResults = version.keywords.flatMap((k) => k.phrases.flatMap((p) => p.aiQueryResults));
            const totalQueries = aiResults.length;
            if (totalQueries === 0) {
                return Object.assign(Object.assign({}, version), { metrics: {
                        visibilityScore: 0,
                        mentionRate: 0,
                        avgRelevance: 0,
                        avgAccuracy: 0,
                        avgSentiment: 0,
                        avgOverall: 0,
                        totalQueries: 0,
                        keywordCount: (version.keywords || []).length,
                        phraseCount: (version.keywords || []).reduce((sum, k) => sum + (k.phrases || []).length, 0)
                    } });
            }
            const mentions = aiResults.filter((r) => r.presence === 1).length;
            const mentionRate = (mentions / totalQueries) * 100;
            const avgRelevance = aiResults.reduce((sum, r) => sum + (r.relevance || 0), 0) / totalQueries;
            const avgAccuracy = aiResults.reduce((sum, r) => sum + (r.accuracy || 0), 0) / totalQueries;
            const avgSentiment = aiResults.reduce((sum, r) => sum + (r.sentiment || 0), 0) / totalQueries;
            const avgOverall = aiResults.reduce((sum, r) => sum + (r.overall || 0), 0) / totalQueries;
            // Calculate visibility score based on mention rate and average scores
            const visibilityScore = Math.min(100, Math.max(0, (mentionRate * 0.6) +
                (avgRelevance * 10) +
                (avgAccuracy * 5) +
                (avgSentiment * 5) +
                (avgOverall * 10)));
            return Object.assign(Object.assign({}, version), { metrics: {
                    visibilityScore: Math.round(visibilityScore),
                    mentionRate: Math.round(mentionRate * 10) / 10,
                    avgRelevance: Math.round(avgRelevance * 10) / 10,
                    avgAccuracy: Math.round(avgAccuracy * 10) / 10,
                    avgSentiment: Math.round(avgSentiment * 10) / 10,
                    avgOverall: Math.round(avgOverall * 10) / 10,
                    totalQueries,
                    keywordCount: (version.keywords || []).length,
                    phraseCount: (version.keywords || []).reduce((sum, k) => sum + (k.phrases || []).length, 0)
                } });
        });
        res.json({ versions: versionsWithMetrics });
    }
    catch (error) {
        console.error('Domain versions fetch error:', error);
        res.status(500).json({
            error: 'Failed to fetch domain versions',
            details: error.message
        });
    }
})));
// GET /domain/:domainId/versions - Get all versions for a domain
router.get('/:domainId/versions', auth_1.authenticateToken, asyncHandler((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const authReq = req;
    try {
        const { domainId } = req.params;
        const id = Number(domainId);
        if (isNaN(id)) {
            return res.status(400).json({ error: 'Invalid domain ID' });
        }
        // Fetch domain to check ownership
        const domain = yield prisma.domain.findUnique({ where: { id } });
        if (!domain || domain.userId !== authReq.user.userId) {
            return res.status(403).json({ error: 'Access denied' });
        }
        const versions = yield prisma.domainVersion.findMany({
            where: { domainId: id },
            include: {
                dashboardAnalyses: {
                    orderBy: { createdAt: 'desc' },
                    take: 1
                },
                keywords: {
                    include: {
                        phrases: {
                            include: { aiQueryResults: true }
                        }
                    }
                }
            },
            orderBy: { version: 'desc' }
        });
        // For each version, include metrics (from dashboardAnalyses[0] or calculated)
        const result = yield Promise.all(versions.map((v) => __awaiter(void 0, void 0, void 0, function* () {
            let metrics = null;
            if (v.dashboardAnalyses && v.dashboardAnalyses.length > 0) {
                metrics = v.dashboardAnalyses[0].metrics;
            }
            else {
                // Calculate metrics on the fly if not present
                const aiQueryResults = v.keywords.flatMap((k) => k.phrases.flatMap((p) => p.aiQueryResults));
                const totalQueries = aiQueryResults.length;
                const mentions = aiQueryResults.filter((r) => r.presence === 1).length;
                const mentionRate = totalQueries > 0 ? (mentions / totalQueries) * 100 : 0;
                const avgRelevance = totalQueries > 0 ? aiQueryResults.reduce((sum, r) => sum + r.relevance, 0) / totalQueries : 0;
                const avgAccuracy = totalQueries > 0 ? aiQueryResults.reduce((sum, r) => sum + r.accuracy, 0) / totalQueries : 0;
                const avgSentiment = totalQueries > 0 ? aiQueryResults.reduce((sum, r) => sum + r.sentiment, 0) / totalQueries : 0;
                const avgOverall = totalQueries > 0 ? aiQueryResults.reduce((sum, r) => sum + r.overall, 0) / totalQueries : 0;
                const visibilityScore = Math.round(Math.min(100, Math.max(0, (mentionRate * 0.25) + (avgRelevance * 10) + (avgSentiment * 5))));
                metrics = {
                    visibilityScore,
                    mentionRate,
                    avgRelevance,
                    avgAccuracy,
                    avgSentiment,
                    avgOverall,
                    totalQueries
                };
            }
            return {
                id: v.id,
                version: v.version,
                name: v.name,
                createdAt: v.createdAt,
                metrics
            };
        })));
        res.json({ versions: result });
    }
    catch (error) {
        console.error('Error fetching domain versions:', error);
        res.status(500).json({ error: 'Failed to fetch domain versions' });
    }
})));
exports.default = router;
