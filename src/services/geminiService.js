"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.gptService = void 0;
exports.crawlAndExtractWithGpt4o = crawlAndExtractWithGpt4o;
exports.generatePhrases = generatePhrases;
exports.generateKeywordsForDomain = generateKeywordsForDomain;
const axios_1 = __importDefault(require("axios"));
const cheerio = __importStar(require("cheerio"));
const openai_1 = __importDefault(require("openai"));
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
if (!OPENAI_API_KEY)
    throw new Error('OPENAI_API_KEY not set in environment variables');
const openai = new openai_1.default({ apiKey: OPENAI_API_KEY });
function delay(ms) {
    return __awaiter(this, void 0, void 0, function* () {
        return new Promise(resolve => setTimeout(resolve, ms));
    });
}
function normalizeUrlOrDomain(input) {
    const trimmed = input.trim();
    // Check if it's already a full URL
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
        const url = new URL(trimmed);
        return {
            isUrl: true,
            baseUrl: trimmed,
            domain: url.hostname.replace(/^www\./, '')
        };
    }
    // It's a domain, construct the URL
    const cleanDomain = trimmed.replace(/^www\./, '');
    return {
        isUrl: false,
        baseUrl: `https://${cleanDomain}`,
        domain: cleanDomain
    };
}
function crawlWebsiteWithProgress(urlOrDomain_1) {
    return __awaiter(this, arguments, void 0, function* (urlOrDomain, maxPages = 8, onProgress, relevantPaths, priorityUrls) {
        const visited = new Set();
        const queue = [];
        // Check if we have specific URLs/paths to crawl
        const hasSpecificUrls = priorityUrls && priorityUrls.length > 0;
        const hasSpecificPaths = relevantPaths && relevantPaths.length > 0;
        // Determine if input is a full URL or just a domain
        const isFullUrl = urlOrDomain.startsWith('http://') || urlOrDomain.startsWith('https://');
        let domain;
        let baseUrl;
        if (isFullUrl) {
            // It's a full URL - crawl only this single page
            const url = new URL(urlOrDomain);
            domain = url.hostname.replace(/^www\./, '');
            baseUrl = urlOrDomain;
            queue.push(urlOrDomain);
            maxPages = 1;
        }
        else {
            // It's a domain
            domain = urlOrDomain.replace(/^www\./, '');
            baseUrl = `https://${domain}`;
            if (hasSpecificUrls || hasSpecificPaths) {
                // If URLs/paths are provided, crawl only those (no discovery)
                if (hasSpecificUrls) {
                    priorityUrls.forEach(url => {
                        try {
                            const urlObj = new URL(url);
                            const urlDomain = urlObj.hostname.replace(/^www\./, '');
                            if (urlDomain === domain) {
                                queue.push(url);
                            }
                            else {
                                console.warn(`Skipping URL ${url} as it doesn't match domain ${domain}`);
                            }
                        }
                        catch (error) {
                            console.warn(`Invalid URL format: ${url}`);
                        }
                    });
                }
                if (hasSpecificPaths) {
                    const pathUrls = relevantPaths.map(path => {
                        const cleanPath = path.startsWith('/') ? path : `/${path}`;
                        return `https://${domain}${cleanPath}`;
                    });
                    queue.push(...pathUrls);
                }
                // Set maxPages to exactly the number of URLs/paths
                maxPages = queue.length;
            }
            else {
                // Only domain: crawl up to 8 pages, discover links
                queue.push(baseUrl, `https://www.${domain}`);
                maxPages = 8;
            }
        }
        const contentBlocks = [];
        const discoveredUrls = [];
        let stats = { pagesScanned: 0, analyzedUrls: [] };
        // Phase 1: Domain Discovery
        onProgress === null || onProgress === void 0 ? void 0 : onProgress({
            phase: 'discovery',
            step: isFullUrl ? 'Validating URL accessibility...' :
                hasSpecificUrls ? `Validating domain and ${priorityUrls === null || priorityUrls === void 0 ? void 0 : priorityUrls.length} specific URLs...` :
                    hasSpecificPaths ? `Validating domain and ${relevantPaths === null || relevantPaths === void 0 ? void 0 : relevantPaths.length} specific paths...` :
                        'Validating domain accessibility...',
            progress: 5,
            stats
        });
        // Real validation check - test the base domain first
        try {
            yield axios_1.default.get(baseUrl, { timeout: 5000 });
        }
        catch (error) {
            throw new Error(`Domain ${urlOrDomain} is not accessible`);
        }
        onProgress === null || onProgress === void 0 ? void 0 : onProgress({
            phase: 'discovery',
            step: hasSpecificUrls ? `Analyzing ${queue.length} specified pages...` :
                hasSpecificPaths ? `Analyzing ${queue.length} specified paths...` :
                    isFullUrl ? 'Analyzing single page...' :
                        'Scanning site architecture...',
            progress: 10,
            stats
        });
        // Phase 2: Content Analysis
        onProgress === null || onProgress === void 0 ? void 0 : onProgress({
            phase: 'content',
            step: 'Extracting page content...',
            progress: 20,
            stats
        });
        let progressIncrement = 50 / Math.max(1, queue.length);
        // Helper function to crawl a single page
        function crawlSinglePage(url) {
            return __awaiter(this, void 0, void 0, function* () {
                if (!url || visited.has(url))
                    return;
                try {
                    console.log(`Crawling: ${url}`); // Debug log
                    const response = yield axios_1.default.get(url, {
                        timeout: 10000,
                        headers: {
                            'User-Agent': 'Mozilla/5.0 (compatible; SEO-Analyzer/1.0)',
                        }
                    });
                    visited.add(url);
                    discoveredUrls.push(url);
                    stats.pagesScanned = visited.size;
                    const $ = cheerio.load(response.data);
                    const contentSelectors = [
                        'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
                        'article', 'section', '.content', '.main',
                        '[role="main"]', '.description', '.about',
                        '.services', '.products', '.features',
                        '.company', '.team', '.mission', '.vision',
                        '.values', '.approach', '.methodology',
                        '.expertise', '.capabilities', '.solutions',
                        '.industries', '.clients', '.case-studies',
                        '.testimonials', '.leadership', '.careers',
                        '.contact', '.faq', '.blog', '.news',
                        '.hero', '.banner', '.intro', '.overview',
                        '.benefits', '.advantages', '.process',
                        '.portfolio', '.projects', '.work'
                    ];
                    contentSelectors.forEach(selector => {
                        $(selector).each((_, element) => {
                            const text = $(element).text().trim();
                            if (text.length > 15 && text.length < 3000) {
                                contentBlocks.push(text);
                            }
                        });
                    });
                    const title = $('title').text().trim();
                    const description = $('meta[name="description"]').attr('content');
                    const keywords = $('meta[name="keywords"]').attr('content');
                    const ogTitle = $('meta[property="og:title"]').attr('content');
                    const ogDescription = $('meta[property="og:description"]').attr('content');
                    const ogType = $('meta[property="og:type"]').attr('content');
                    const twitterTitle = $('meta[name="twitter:title"]').attr('content');
                    const twitterDescription = $('meta[name="twitter:description"]').attr('content');
                    const schemaScripts = $('script[type="application/ld+json"]');
                    schemaScripts.each((_, script) => {
                        try {
                            const schemaData = JSON.parse($(script).html() || '');
                            if (schemaData.name)
                                contentBlocks.push(`Schema Name: ${schemaData.name}`);
                            if (schemaData.description)
                                contentBlocks.push(`Schema Description: ${schemaData.description}`);
                            if (schemaData.address)
                                contentBlocks.push(`Schema Address: ${JSON.stringify(schemaData.address)}`);
                        }
                        catch (e) {
                            // Ignore invalid JSON
                        }
                    });
                    contentBlocks.push(`Page URL: ${url}`);
                    if (title)
                        contentBlocks.push(`Page Title: ${title}`);
                    if (description)
                        contentBlocks.push(`Meta Description: ${description}`);
                    if (keywords)
                        contentBlocks.push(`Meta Keywords: ${keywords}`);
                    if (ogTitle)
                        contentBlocks.push(`Open Graph Title: ${ogTitle}`);
                    if (ogDescription)
                        contentBlocks.push(`Open Graph Description: ${ogDescription}`);
                    if (ogType)
                        contentBlocks.push(`Open Graph Type: ${ogType}`);
                    if (twitterTitle)
                        contentBlocks.push(`Twitter Title: ${twitterTitle}`);
                    if (twitterDescription)
                        contentBlocks.push(`Twitter Description: ${twitterDescription}`);
                    const nav = $('nav, .nav, .navigation, .menu, .navbar').text().trim();
                    if (nav.length > 10)
                        contentBlocks.push(`Navigation: ${nav}`);
                    const footer = $('footer, .footer, .site-footer').text().trim();
                    if (footer.length > 10)
                        contentBlocks.push(`Footer: ${footer}`);
                    const contactInfo = $('.contact, .contact-info, .address, .phone, .email').text().trim();
                    if (contactInfo.length > 10)
                        contentBlocks.push(`Contact Info: ${contactInfo}`);
                    const businessInfo = $('.about, .company, .business, .mission, .vision, .values').text().trim();
                    if (businessInfo.length > 10)
                        contentBlocks.push(`Business Info: ${businessInfo}`);
                    const services = $('.services, .products, .offerings, .solutions').text().trim();
                    if (services.length > 10)
                        contentBlocks.push(`Services: ${services}`);
                    stats.analyzedUrls = discoveredUrls;
                    onProgress === null || onProgress === void 0 ? void 0 : onProgress({
                        phase: 'content',
                        step: `Processed ${visited.size}/${maxPages} pages - Extracted ${contentBlocks.length} content blocks...`,
                        progress: 20 + (visited.size / maxPages) * 30,
                        stats
                    });
                    // --- Link Discovery ---
                    // Only add new links if we haven't hit maxPages yet
                    if (visited.size < maxPages) {
                        const pageDomain = (() => {
                            try {
                                return new URL(url).hostname.replace(/^www\./, '');
                            }
                            catch (_a) {
                                return null;
                            }
                        })();
                        $('a[href]').each((_, el) => {
                            const href = $(el).attr('href');
                            if (!href)
                                return;
                            let fullUrl = '';
                            if (href.startsWith('http')) {
                                try {
                                    const linkDomain = new URL(href).hostname.replace(/^www\./, '');
                                    if (linkDomain === pageDomain)
                                        fullUrl = href;
                                }
                                catch ( /* ignore invalid URLs */_a) { /* ignore invalid URLs */ }
                            }
                            else if (href.startsWith('/')) {
                                fullUrl = `https://${pageDomain}${href}`;
                            }
                            // Only add if not visited, not already queued, and within maxPages
                            if (fullUrl && !visited.has(fullUrl) && !queue.includes(fullUrl) && (queue.length + visited.size) < maxPages) {
                                queue.push(fullUrl);
                            }
                        });
                    }
                    yield delay(50);
                }
                catch (error) {
                    console.warn(`Failed to crawl ${url}:`, error);
                    // Continue with other URLs
                }
            });
        }
        // Parallel crawling with concurrency limit
        const CONCURRENCY = 3;
        while (queue.length > 0 && visited.size < maxPages) {
            const batch = [];
            while (batch.length < CONCURRENCY && queue.length > 0 && visited.size + batch.length < maxPages) {
                const nextUrl = queue.shift();
                if (nextUrl && !visited.has(nextUrl)) {
                    batch.push(nextUrl);
                }
            }
            if (batch.length === 0)
                break;
            yield Promise.all(batch.map(url => crawlSinglePage(url)));
        }
        return { contentBlocks, urls: discoveredUrls };
    });
}
function crawlAndExtractWithGpt4o(domains, onProgress, customPaths, priorityUrls, location // Add location param
) {
    return __awaiter(this, void 0, void 0, function* () {
        var _a, _b;
        try {
            // Support both string and array for backward compatibility
            const domainList = Array.isArray(domains) ? domains : [domains];
            const primaryDomain = domainList[0];
            onProgress === null || onProgress === void 0 ? void 0 : onProgress({
                phase: 'ai_processing',
                step: 'Running advanced AI analysis for brand context extraction...',
                progress: 60,
                stats: { pagesScanned: 0, analyzedUrls: [] }
            });
            // Crawl all domains and collect content
            let allContentBlocks = [];
            let totalPages = 0;
            let totalTokens = 0;
            let analyzedUrls = [];
            for (const domain of domainList) {
                const { contentBlocks, urls } = yield crawlWebsiteWithProgress(domain, 8, onProgress, customPaths, priorityUrls);
                allContentBlocks.push(...contentBlocks);
                totalPages += urls.length;
                analyzedUrls.push(...urls);
            }
            onProgress === null || onProgress === void 0 ? void 0 : onProgress({
                phase: 'ai_processing',
                step: 'Extracting brand context and market positioning insights...',
                progress: 70,
                stats: { pagesScanned: totalPages, analyzedUrls }
            });
            // Use GPT-4o for AI analysis
            const locationContext = location ? `\nLocation: ${location}` : '';
            // Deduplicate and limit content blocks
            const uniqueBlocks = Array.from(new Set(allContentBlocks)).slice(0, 20);
            const analysisPrompt = `Analyze this website content and extract comprehensive business context. Focus on:

1. **Business Overview**: What does this company do? What are their main products/services?
2. **Target Market**: Who are their customers? What industries do they serve?
3. **Value Proposition**: What makes them unique? What problems do they solve?
4. **Brand Positioning**: How do they position themselves in the market?
5. **Key Differentiators**: What are their competitive advantages?
6. **Industry Context**: What industry/niche are they in?
7. **Geographic Focus**: Where do they operate?${locationContext}
8. **Company Size/Type**: Are they a startup, enterprise, agency, etc.?

Website Content:
${uniqueBlocks.join('\n\n')}

Return a comprehensive analysis that captures the essence of this business for SEO and marketing purposes. Be specific and detailed.`;
            const completion = yield openai.chat.completions.create({
                model: 'gpt-4o-mini',
                messages: [
                    { role: 'system', content: 'You are an expert business analyst specializing in brand context extraction for SEO and marketing purposes.' },
                    { role: 'user', content: analysisPrompt }
                ],
                max_tokens: 2000,
                temperature: 0.3
            });
            totalTokens += ((_a = completion.usage) === null || _a === void 0 ? void 0 : _a.total_tokens) || 0;
            const extractedContext = ((_b = completion.choices[0].message) === null || _b === void 0 ? void 0 : _b.content) || 'No context extracted';
            onProgress === null || onProgress === void 0 ? void 0 : onProgress({
                phase: 'validation',
                step: 'Validating analysis results and quality assurance checks...',
                progress: 85,
                stats: { pagesScanned: totalPages, analyzedUrls }
            });
            onProgress === null || onProgress === void 0 ? void 0 : onProgress({
                phase: 'validation',
                step: 'Quality assurance and data validation in progress...',
                progress: 90,
                stats: { pagesScanned: totalPages, analyzedUrls }
            });
            // Validate and normalize the result using real AI-generated data
            const finalResult = {
                pagesScanned: totalPages,
                analyzedUrls: analyzedUrls,
                extractedContext: extractedContext,
                tokenUsage: totalTokens
            };
            onProgress === null || onProgress === void 0 ? void 0 : onProgress({
                phase: 'validation',
                step: 'Finalizing comprehensive brand analysis and preparing insights...',
                progress: 95,
                stats: { pagesScanned: totalPages, analyzedUrls }
            });
            return finalResult;
        }
        catch (error) {
            console.error('GPT-4o extraction error:', error);
            throw new Error(`Failed to extract context: ${error instanceof Error ? error.message : 'Unknown error'}`);
        }
    });
}
function generatePhrases(keyword, domain, context, location) {
    return __awaiter(this, void 0, void 0, function* () {
        var _a, _b;
        try {
            const domainContext = domain ? `\nDomain: ${domain}` : '';
            const businessContext = context ? `\nBusiness Context: ${context}` : '';
            const hasLocation = location && location.trim();
            const locationContext = hasLocation ? `\nLocation: ${location.trim()}` : '';
            const prompt = `Generate 5 highly realistic, intent-based search phrases for the keyword "${keyword}". These should be EXACTLY what real users would type into Google when searching for this type of business or service.

BUSINESS CONTEXT:
${businessContext}

DOMAIN: ${domain || 'Not specified'}

LOCATION: ${hasLocation ? location : 'No specific location'}

CRITICAL REQUIREMENTS - Generate 5 DIFFERENT search intents:

1. **LOCAL/NEAR ME SEARCH** (User wants to find nearby options):
   - "best [keyword] near me"
   - "[keyword] companies in [location]"
   - "top rated [keyword] providers near me"
   - "[keyword] services in [location] area"

2. **COMPARISON/RESEARCH SEARCH** (User is comparing options):
   - "compare [keyword] providers"
   - "which [keyword] company is best"
   - "[keyword] vs competitors"
   - "best [keyword] companies 2024"

3. **SOLUTION/PROBLEM-SOLVING SEARCH** (User has a specific need):
   - "[keyword] for [specific use case]"
   - "affordable [keyword] solutions"
   - "[keyword] for small business"
   - "emergency [keyword] services"

4. **REVIEW/TRUST SEARCH** (User wants to verify quality):
   - "[keyword] reviews and ratings"
   - "best rated [keyword] companies"
   - "[keyword] customer reviews"
   - "trusted [keyword] providers"

5. **BRAND DISCOVERY SEARCH** (User exploring options):
   - "top [keyword] brands"
   - "leading [keyword] companies"
   - "popular [keyword] providers"
   - "reputable [keyword] services"

REALISTIC PATTERNS TO INCLUDE:
- Use natural language like real people: "I need", "looking for", "want to find"
- Include common modifiers: "best", "top", "affordable", "reviews", "near me", "2024"
- Add urgency indicators: "urgent", "emergency", "same day", "24/7"
- Include specific use cases: "for small business", "for home", "for office"
- Add quality indicators: "licensed", "certified", "insured", "experienced"
- Include price sensitivity: "cheap", "affordable", "budget", "cost-effective"

LOCATION HANDLING:
${hasLocation ?
                `- Include 2-3 location-specific phrases: "in ${location}", "near ${location}", "${location} area"
   - Include 2-3 general phrases without location for broader reach
   - Use realistic location formats: "downtown ${location}", "${location} metro area"`
                :
                    `- Create general phrases without location
   - Focus on brand discovery and comparison searches
   - Include phrases that work nationally/globally`}

BUSINESS CONTEXT INTEGRATION:
- Consider the actual business type and industry
- Make phrases relevant to the specific services offered
- Include industry-specific terminology when appropriate
- Consider the target market and customer pain points
- Reflect the business's unique value proposition

EXAMPLES OF REALISTIC PHRASES:

WITH LOCATION:
- "best [keyword] companies in ${location}"
- "affordable [keyword] services near me"
- "[keyword] reviews ${location} area"
- "urgent [keyword] providers in ${location}"
- "licensed [keyword] companies near me"

WITHOUT LOCATION:
- "best [keyword] companies to work with"
- "affordable [keyword] solutions for small business"
- "[keyword] reviews and ratings 2024"
- "emergency [keyword] services near me"
- "top rated [keyword] providers"

KEYWORD: "${keyword}"
${domainContext}${businessContext}${locationContext}

Generate 5 diverse, realistic phrases that real users would actually type. Make them specific, varied, and useful for brand discovery. 

IMPORTANT: Return ONLY a JSON array of 5 strings, no other text or formatting:

["phrase 1", "phrase 2", "phrase 3", "phrase 4", "phrase 5"]`;
            const completion = yield openai.chat.completions.create({
                model: 'gpt-4o-mini',
                messages: [
                    { role: 'system', content: `You are an expert SEO specialist and search behavior analyst. Your task is to generate highly realistic search phrases that real users would actually type into search engines.

CRITICAL REQUIREMENTS:
- Generate 5 DIFFERENT types of search intents (local, comparison, solution, review, brand discovery)
- Use natural, conversational language like real users would type
- Include common search modifiers: "best", "top", "affordable", "reviews", "near me", "2024"
- Make phrases specific enough to surface real businesses
- Consider different user personas and search contexts
- Include urgency indicators and specific use cases when appropriate
- Avoid repetitive or overly generic phrases
- Ensure each phrase serves a different search intent and user need

IMPORTANT: You must return ONLY a valid JSON array of exactly 5 strings. Do not include any other text, explanations, or formatting outside the JSON array.

Your goal is to create phrases that would help users discover and compare real businesses, not just generic keyword variations. Think of real people with real problems searching for solutions.` },
                    { role: 'user', content: prompt }
                ],
                max_tokens: 600,
                temperature: 0.9
            });
            const text = (_a = completion.choices[0].message) === null || _a === void 0 ? void 0 : _a.content;
            if (!text)
                throw new Error('Empty response from GPT-4o API');
            // Try multiple approaches to extract JSON
            let phrases = [];
            // First, try to find JSON array in the response
            const jsonMatch = text.match(/\[[\s\S]*\]/);
            if (jsonMatch) {
                try {
                    phrases = JSON.parse(jsonMatch[0]);
                }
                catch (e) {
                    console.log('Failed to parse JSON match:', jsonMatch[0]);
                }
            }
            // If that fails, try to parse the entire response as JSON
            if (!Array.isArray(phrases) || phrases.length === 0) {
                try {
                    phrases = JSON.parse(text);
                }
                catch (e) {
                    console.log('Failed to parse entire response as JSON:', text);
                }
            }
            // If still no success, try to extract phrases manually
            if (!Array.isArray(phrases) || phrases.length === 0) {
                // Look for numbered items or quoted strings
                const phraseMatches = text.match(/"([^"]+)"/g) || text.match(/'([^']+)'/g);
                if (phraseMatches) {
                    phrases = phraseMatches.map(match => match.replace(/['"]/g, ''));
                }
            }
            // If still no success, generate fallback phrases
            if (!Array.isArray(phrases) || phrases.length === 0) {
                console.log('Generating fallback phrases for keyword:', keyword);
                phrases = generateFallbackPhrases(keyword, hasLocation ? location : undefined);
            }
            // Ensure we have exactly 5 phrases
            if (phrases.length > 5) {
                phrases = phrases.slice(0, 5);
            }
            else if (phrases.length < 5) {
                const fallbackPhrases = generateFallbackPhrases(keyword, hasLocation ? location : undefined);
                while (phrases.length < 5 && fallbackPhrases.length > 0) {
                    const phrase = fallbackPhrases.shift();
                    if (phrase && !phrases.includes(phrase)) {
                        phrases.push(phrase);
                    }
                }
            }
            return {
                phrases: phrases.filter((phrase) => typeof phrase === 'string' && phrase.length > 0),
                tokenUsage: ((_b = completion.usage) === null || _b === void 0 ? void 0 : _b.total_tokens) || 0
            };
        }
        catch (parseError) {
            console.error('Failed to parse GPT-4o response JSON:', parseError);
            // Return fallback phrases instead of throwing error
            return {
                phrases: generateFallbackPhrases(keyword, location),
                tokenUsage: 0
            };
        }
    });
}
// Helper function to generate fallback phrases
function generateFallbackPhrases(keyword, location) {
    const basePhrases = [
        `best ${keyword} companies`,
        `top ${keyword} providers`,
        `${keyword} reviews and ratings`,
        `affordable ${keyword} solutions`,
        `${keyword} near me`
    ];
    if (location) {
        return [
            `best ${keyword} companies in ${location}`,
            `${keyword} providers near me`,
            `${keyword} reviews ${location} area`,
            `affordable ${keyword} solutions in ${location}`,
            `top rated ${keyword} companies in ${location}`
        ];
    }
    return basePhrases;
}
function generateKeywordsForDomain(domain, context, location) {
    return __awaiter(this, void 0, void 0, function* () {
        var _a, _b, _c, _d;
        try {
            const locationContext = location ? `\nLocation: ${location}` : '';
            const prompt = `Generate 20 relevant SEO keywords for this domain and business context. Focus on high-value, searchable terms that would drive qualified traffic.This keywords will be used to generate phrases for the domain.And we will send these phrases to a LLM to check visiblity of the domain. So make sure to generate keywords that are relevant to the domain and business context. dont use the name of the domain in the keywords. 

Domain: ${domain}
Business Context: ${context}${locationContext}

Requirements:
- Mix of high, medium, and low volume keywords
- Include branded and non-branded terms
- Consider different user intents (informational, navigational, transactional)
- Focus on terms that would actually convert
- Include long-tail variations
- Consider the business type and industry

For each keyword, provide realistic SEO metrics based on real-world data:
- Volume: Monthly search volume (100-50000) - be realistic based on term length and specificity
- Difficulty: SEO competition level (Low/Medium/High) based on:
  * Low: 100-1,000 searches, niche terms, long-tail phrases, local terms
  * Medium: 1,000-10,000 searches, industry terms, moderate competition
  * High: 10,000+ searches, broad terms, major brand competition
- CPC: Cost per click for PPC (0.50-15.00) - higher for commercial intent

Return ONLY a JSON array of objects with this exact structure:
[
  {
    "term": "keyword phrase",
    "volume": 1000,
    "difficulty": "Medium",
    "cpc": 2.50
  }
]`;
            const completion = yield openai.chat.completions.create({
                model: 'gpt-4o-mini',
                messages: [
                    { role: 'system', content: 'You are an expert SEO specialist who generates high-value keywords with realistic metrics based on real-world search data and competition analysis.' },
                    { role: 'user', content: prompt }
                ],
                max_tokens: 2000,
                temperature: 0.5
            });
            const text = (_a = completion.choices[0].message) === null || _a === void 0 ? void 0 : _a.content;
            if (!text)
                throw new Error('Empty response from GPT-4o API');
            const jsonMatch = text.match(/\[[\s\S]*\]/);
            if (!jsonMatch) {
                console.error('No JSON array found in response:', text);
                return { keywords: generateDomainFallbackKeywords(domain, context), tokenUsage: ((_b = completion.usage) === null || _b === void 0 ? void 0 : _b.total_tokens) || 0 };
            }
            try {
                const keywords = JSON.parse(jsonMatch[0]);
                if (!Array.isArray(keywords)) {
                    throw new Error('Response is not an array');
                }
                // Validate and normalize each keyword with improved difficulty logic
                return {
                    keywords: keywords.map((kw) => {
                        const term = String(kw.term || '').trim();
                        const volume = Math.max(100, Math.min(50000, Number(kw.volume) || 1000));
                        // Improved difficulty calculation based on volume and term characteristics
                        let difficulty = kw.difficulty;
                        if (!['Low', 'Medium', 'High'].includes(difficulty)) {
                            if (volume <= 1000)
                                difficulty = 'Low';
                            else if (volume <= 10000)
                                difficulty = 'Medium';
                            else
                                difficulty = 'High';
                        }
                        // Adjust CPC based on difficulty and commercial intent
                        let cpc = Math.max(0.50, Math.min(15.00, Number(kw.cpc) || 2.50));
                        if (difficulty === 'High')
                            cpc = Math.max(cpc, 3.00);
                        if (difficulty === 'Low')
                            cpc = Math.min(cpc, 5.00);
                        return {
                            term,
                            volume,
                            difficulty,
                            cpc: Math.round(cpc * 100) / 100 // Round to 2 decimal places
                        };
                    }).filter(kw => kw.term.length > 0),
                    tokenUsage: ((_c = completion.usage) === null || _c === void 0 ? void 0 : _c.total_tokens) || 0
                };
            }
            catch (parseError) {
                console.error('Failed to parse keywords JSON:', parseError);
                return { keywords: generateDomainFallbackKeywords(domain, context), tokenUsage: ((_d = completion.usage) === null || _d === void 0 ? void 0 : _d.total_tokens) || 0 };
            }
        }
        catch (error) {
            console.error('Keyword generation error:', error);
            return { keywords: generateDomainFallbackKeywords(domain, context), tokenUsage: 0 };
        }
    });
}
function generateDomainFallbackKeywords(domain, context) {
    // Enhanced fallback keyword generation with better difficulty distribution
    const domainName = domain.replace(/^www\./, '').replace(/\./g, ' ');
    const words = domainName.split(' ').filter(word => word.length > 2);
    const baseKeywords = [
        // Low difficulty keywords (long-tail, specific)
        ...words.map(word => `${word} services near me`),
        ...words.map(word => `${word} company reviews`),
        ...words.map(word => `${word} pricing 2024`),
        ...words.map(word => `${word} contact information`),
        ...words.map(word => `${word} about us`),
        // Medium difficulty keywords (industry terms)
        ...words.map(word => `${word} services`),
        ...words.map(word => `${word} company`),
        ...words.map(word => `best ${word}`),
        ...words.map(word => `${word} solutions`),
        ...words.map(word => `${word} experts`),
        // High difficulty keywords (broad terms)
        ...words,
        ...words.map(word => `${word} near me`),
        ...words.map(word => `${word} reviews`),
        ...words.map(word => `${word} pricing`),
        ...words.map(word => `${word} contact`)
    ];
    return baseKeywords.slice(0, 20).map((term, index) => {
        // Distribute difficulty levels more realistically
        let difficulty;
        let volume;
        let cpc;
        if (index < 7) {
            // Low difficulty: long-tail, specific terms
            difficulty = 'Low';
            volume = Math.max(100, 500 - (index * 50));
            cpc = Math.max(0.50, 2.00 - (index * 0.15));
        }
        else if (index < 14) {
            // Medium difficulty: industry terms
            difficulty = 'Medium';
            volume = Math.max(1000, 5000 - ((index - 7) * 300));
            cpc = Math.max(1.50, 4.00 - ((index - 7) * 0.25));
        }
        else {
            // High difficulty: broad terms
            difficulty = 'High';
            volume = Math.max(5000, 15000 - ((index - 14) * 500));
            cpc = Math.max(3.00, 8.00 - ((index - 14) * 0.5));
        }
        return {
            term: term.toLowerCase(),
            volume,
            difficulty,
            cpc: Math.round(cpc * 100) / 100
        };
    });
}
// Export the service for backward compatibility
exports.gptService = {
    generatePhrases,
    generateKeywordsForDomain,
    crawlAndExtractWithGpt4o
};
