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
const auth_1 = require("../middleware/auth");
const router = (0, express_1.Router)();
const prisma = new prisma_1.PrismaClient();
// Utility function to wrap async route handlers
function asyncHandler(fn) {
    return (req, res, next) => {
        Promise.resolve(fn(req, res, next)).catch(next);
    };
}
// GET /api/competitor/:domainId - Get competitor analysis for a domain
router.get('/:domainId', auth_1.authenticateToken, asyncHandler((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const { domainId } = req.params;
        // Check domain ownership
        const domain = yield prisma.domain.findUnique({
            where: { id: parseInt(domainId) },
            include: {
                competitorAnalyses: {
                    orderBy: { updatedAt: 'desc' },
                    take: 1
                }
            }
        });
        if (!domain) {
            return res.status(404).json({ error: 'Domain not found' });
        }
        if (domain.userId !== req.user.userId) {
            return res.status(403).json({ error: 'Access denied' });
        }
        if (!domain.competitorAnalyses.length) {
            return res.status(404).json({ error: 'No competitor analysis found' });
        }
        const analysis = domain.competitorAnalyses[0];
        // Parse competitorList string to array
        let competitorListArr = [];
        if (analysis.competitorList) {
            competitorListArr = analysis.competitorList
                .split('\n')
                .map((s) => s.replace(/^[-\s]+/, '').trim())
                .filter(Boolean);
        }
        res.json(Object.assign(Object.assign({}, analysis), { competitorListArr }));
    }
    catch (error) {
        console.error('Error fetching competitor analysis:', error);
        res.status(500).json({ error: 'Failed to fetch competitor analysis' });
    }
})));
// POST /api/competitor/:domainId - Generate competitor analysis
router.post('/:domainId', auth_1.authenticateToken, asyncHandler((req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const { domainId } = req.params;
        const { competitors } = req.body;
        // Check domain ownership
        const domain = yield prisma.domain.findUnique({
            where: { id: parseInt(domainId) },
            include: {
                keywords: {
                    where: { isSelected: true }
                }
            }
        });
        if (!domain) {
            return res.status(404).json({ error: 'Domain not found' });
        }
        if (domain.userId !== req.user.userId) {
            return res.status(403).json({ error: 'Access denied' });
        }
        // Generate competitor analysis logic here
        // This would typically involve AI analysis of the competitors
        const analysis = {
            domainId: parseInt(domainId),
            competitorList: competitors.join('\n'),
            competitors: JSON.stringify(competitors),
            marketInsights: JSON.stringify([]),
            strategicRecommendations: JSON.stringify([]),
            competitiveAnalysis: JSON.stringify({}),
        };
        // Save the analysis
        const savedAnalysis = yield prisma.competitorAnalysis.create({
            data: analysis
        });
        res.json(savedAnalysis);
    }
    catch (error) {
        console.error('Error generating competitor analysis:', error);
        res.status(500).json({ error: 'Failed to generate competitor analysis' });
    }
})));
// POST /competitor/analyze - Analyze competitor using AI
router.post('/analyze', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    const { targetDomain, competitorDomain, context, keywords, phrases } = req.body;
    if (!targetDomain || !competitorDomain) {
        return res.status(400).json({ error: 'Target domain and competitor domain are required' });
    }
    // Set headers for SSE
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    const sendEvent = (data) => {
        res.write(`data: ${JSON.stringify(data)}\n\n`);
    };
    try {
        sendEvent({ event: 'progress', message: 'Starting competitor analysis...', progress: 10 });
        // Get target domain data from database
        const targetDomainData = yield prisma.domain.findUnique({
            where: { url: targetDomain },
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
        if (!targetDomainData) {
            sendEvent({ event: 'error', error: 'Target domain not found in database' });
            res.end();
            return;
        }
        sendEvent({ event: 'progress', message: 'Analyzing competitor domain...', progress: 30 });
        // Create comprehensive AI prompt for competitor analysis, including location if available
        const locationContext = (targetDomainData === null || targetDomainData === void 0 ? void 0 : targetDomainData.location) ? `\nLocation: ${targetDomainData.location}` : '';
        const analysisPrompt = `
You are an expert SEO and AI visibility analyst. Compare "${targetDomain}" and "${competitorDomain}" in detail.${locationContext}

1. Provide a summary of the competitive landscape.
2. Create a metrics table for both domains with: traffic, domain authority, backlinks, page speed, mobile score, AI visibility score, keyword count, phrase count, average relevance, accuracy, sentiment.
3. Calculate keyword and phrase overlap (% and list top 10).
4. Compare AI visibility (score and mention rate for each).
5. Provide a SWOT analysis for both domains.
6. List 5-8 prioritized recommendations for the target domain, with expected impact and effort (high/medium/low).
7. Classify each domain as leader/challenger/niche and justify.
8. List any recent news/events for each domain (if available).

Return ONLY a valid JSON object with this structure:
{
  "summary": "...",
  "metricsTable": [
    { "domain": "...", "traffic": ..., "domainAuthority": ..., ... },
    { "domain": "...", "traffic": ..., "domainAuthority": ..., ... }
  ],
  "keywordOverlap": { "percent": ..., "keywords": ["..."] },
  "phraseOverlap": { "percent": ..., "phrases": ["..."] },
  "aiVisibility": [
    { "domain": "...", "score": ..., "mentionRate": ... },
    { "domain": "...", "score": ..., "mentionRate": ... }
  ],
  "swot": {
    "target": { "strengths": [...], "weaknesses": [...], "opportunities": [...], "threats": [...] },
    "competitor": { "strengths": [...], "weaknesses": [...], "opportunities": [...], "threats": [...] }
  },
  "recommendations": [
    { "action": "...", "impact": "high/medium/low", "effort": "high/medium/low" }
  ],
  "marketMap": [
    { "domain": "...", "position": "leader/challenger/niche", "justification": "..." },
    { "domain": "...", "position": "leader/challenger/niche", "justification": "..." }
  ],
  "recentNews": [
    { "domain": "...", "headline": "...", "url": "..." }
  ]
}
Be realistic, use all provided data, and do not add any extra text.
`;
        sendEvent({ event: 'progress', message: 'Running AI analysis...', progress: 60 });
        // Run AI analysis
        // Replace GoogleGenerativeAI/model with OpenAI GPT-4o Mini logic for competitor analysis
        // TODO: Call OpenAI API here and assign the response text to aiResponseText
        let aiResponseText = '';
        // aiResponseText = await callOpenAIGpt4oMini(analysisPrompt, ...);
        sendEvent({ event: 'progress', message: 'Processing analysis results...', progress: 90 });
        // Parse JSON response
        let analysisData;
        try {
            const jsonMatch = aiResponseText.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                analysisData = JSON.parse(jsonMatch[0]);
            }
            else {
                throw new Error('No JSON found in response');
            }
        }
        catch (parseError) {
            console.error('Failed to parse AI response:', parseError);
            sendEvent({ event: 'error', error: 'Failed to parse AI analysis response' });
            res.end();
            return;
        }
        // Fallbacks for missing sections
        const defaultAnalysis = {
            summary: '',
            metricsTable: [],
            keywordOverlap: { percent: 0, keywords: [] },
            phraseOverlap: { percent: 0, phrases: [] },
            aiVisibility: [],
            swot: { target: { strengths: [], weaknesses: [], opportunities: [], threats: [] }, competitor: { strengths: [], weaknesses: [], opportunities: [], threats: [] } },
            recommendations: [],
            marketMap: [],
            recentNews: []
        };
        const mergedAnalysis = Object.assign(Object.assign({}, defaultAnalysis), analysisData);
        sendEvent(Object.assign({ event: 'analysis' }, mergedAnalysis));
        res.end();
    }
    catch (error) {
        console.error('Competitor analysis error:', error);
        sendEvent({ event: 'error', error: 'Failed to analyze competitor' });
        res.end();
    }
}));
exports.default = router;
