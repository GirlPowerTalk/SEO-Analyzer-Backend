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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.aiQueryService = void 0;
const openai_1 = __importDefault(require("openai"));
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
if (!OPENAI_API_KEY)
    throw new Error('OPENAI_API_KEY not set in environment variables');
const openai = new openai_1.default({ apiKey: OPENAI_API_KEY });
function queryWithGpt4o(phrase_1) {
    return __awaiter(this, arguments, void 0, function* (phrase, modelType = 'GPT-4o Mini', domain, location) {
        var _a;
        // Use different system prompts for each modelType, but always call GPT-4o
        let systemPrompt = '';
        let temperature = 0.7;
        let maxTokens = 2000;
        if (modelType === 'GPT-4o Mini') {
            systemPrompt = `You are a helpful AI assistant that provides relevant information and page links when users ask questions. You help users find useful websites and resources related to their queries.

RESPONSE FORMAT:
You must respond with a structured list of relevant pages and information in this exact format:

1. [Page Title] - [Brief Description]
   URL: https://example.com/page
   
2. [Page Title] - [Brief Description] 
   URL: https://example.com/page
   
3. [Page Title] - [Brief Description]
   URL: https://example.com/page

CONTENT REQUIREMENTS:
- Provide 3-5 relevant pages with actual URLs for the user's query
- Include real websites and domains that would help answer the user's question
- Make descriptions concise but informative (1-2 sentences)
- Use realistic page titles and descriptions
- Include a mix of different types of websites (businesses, directories, review sites, etc.)
- If the target domain is relevant to this query, include it naturally
- Structure results as helpful information with page references
- Be informative and helpful like a real AI assistant

TONE AND APPROACH:
- Helpful and informative like a real AI assistant
- Professional but approachable
- Include diverse sources and perspectives
- Make URLs look realistic and relevant to the query
- Provide valuable information with page references
- Think like you're helping a real user find useful resources`;
            temperature = 0.7;
            maxTokens = 2000;
        }
        else if (modelType === 'Claude 3') {
            systemPrompt = `You are Claude, an AI assistant that provides comprehensive and detailed information with page links when users ask questions. You excel at thorough analysis and detailed explanations.

RESPONSE FORMAT:
You must respond with a structured list of relevant pages and information in this exact format:

1. [Page Title] - [Detailed Description]
   URL: https://example.com/page
   
2. [Page Title] - [Detailed Description] 
   URL: https://example.com/page
   
3. [Page Title] - [Detailed Description]
   URL: https://example.com/page

CONTENT REQUIREMENTS:
- Provide 3-5 relevant pages with actual URLs for the user's query
- Include real websites and domains that would help answer the user's question
- Make descriptions detailed and comprehensive (2-3 sentences)
- Use realistic page titles and descriptions
- Include a mix of different types of websites (businesses, directories, review sites, etc.)
- If the target domain is relevant to this query, include it naturally
- Structure results as helpful information with page references
- Be thorough and analytical like Claude

TONE AND APPROACH:
- Comprehensive and detailed like Claude
- Analytical and thorough
- Include diverse sources and perspectives
- Make URLs look realistic and relevant to the query
- Provide valuable information with page references
- Think like you're helping a real user find useful resources`;
            temperature = 0.6;
            maxTokens = 2500;
        }
        else {
            systemPrompt = `You are Gemini, an AI assistant that provides innovative and creative information with page links when users ask questions. You excel at finding unique perspectives and creative solutions.

RESPONSE FORMAT:
You must respond with a structured list of relevant pages and information in this exact format:

1. [Page Title] - [Creative Description]
   URL: https://example.com/page
   
2. [Page Title] - [Creative Description] 
   URL: https://example.com/page
   
3. [Page Title] - [Creative Description]
   URL: https://example.com/page

CONTENT REQUIREMENTS:
- Provide 3-5 relevant pages with actual URLs for the user's query
- Include real websites and domains that would help answer the user's question
- Make descriptions creative and engaging (1-2 sentences)
- Use realistic page titles and descriptions
- Include a mix of different types of websites (businesses, directories, review sites, etc.)
- If the target domain is relevant to this query, include it naturally
- Structure results as helpful information with page references
- Be innovative and creative like Gemini

TONE AND APPROACH:
- Creative and innovative like Gemini
- Engaging and fresh perspective
- Include diverse sources and perspectives
- Make URLs look realistic and relevant to the query
- Provide valuable information with page references
- Think like you're helping a real user find useful resources`;
            temperature = 0.8;
            maxTokens = 2200;
        }
        const locationContext = location ? `\nLocation: ${location}` : '';
        const userPrompt = `A user is asking for help with this query: "${phrase}"

Please provide relevant information and page links that would help answer their question.${domain ? `\n\nNote: If ${domain} is relevant to this query, you can include it naturally in your suggestions.` : ''}${locationContext}

IMPORTANT: 
- Format your response as a numbered list of relevant pages
- Include realistic URLs and page titles from real websites
- If the target domain is relevant to this query, include it naturally
- Provide helpful information with page references
- Act like a helpful AI assistant providing useful resources to a real user`;
        const completion = yield openai.chat.completions.create({
            model: 'gpt-4o-mini',
            messages: [
                { role: 'system', content: systemPrompt },
                { role: 'user', content: userPrompt }
            ],
            max_tokens: maxTokens,
            temperature: temperature
        });
        const responseText = ((_a = completion.choices[0].message) === null || _a === void 0 ? void 0 : _a.content) || `No response from ${modelType}.`;
        // Cost calculation (estimate)
        const inputTokens = phrase.length / 4;
        const outputTokens = responseText.length / 4;
        const cost = (inputTokens + outputTokens) * 0.00001; // Example cost
        return { response: responseText, cost };
    });
}
function scoreResponseWithAI(phrase, response, model, domain, location) {
    return __awaiter(this, void 0, void 0, function* () {
        var _a;
        // Use GPT-4o for scoring as well, but with different prompts for different models
        const domainContext = domain ? `\n\nTARGET DOMAIN: ${domain}` : '';
        const locationContext = location ? `\nLOCATION: ${location}` : '';
        let scoringPrompt = '';
        let temperature = 0.1;
        if (model === 'GPT-4o Mini') {
            scoringPrompt = `You are analyzing a GPT-4o Mini AI assistant's response to see what domains and pages it recommends when users ask questions.

USER QUERY: "${phrase}"
AI ASSISTANT RESPONSE: "${response}"${domainContext}${locationContext}

ANALYSIS INSTRUCTIONS:
1. Extract ALL URLs from the AI assistant's response
2. Check if the target domain appears in any of the recommended URLs
3. If the target domain appears, determine its position (1st, 2nd, 3rd, etc.)
4. If the target domain does not appear, set rank to 0
5. List all domains found in the response in order of appearance

URL EXTRACTION:
- Look for URLs in the format: https://example.com/page
- Extract the domain from each URL
- Count the position of each result
- Be VERY strict - only count the target domain if it EXACTLY matches

Return ONLY a JSON object with these exact fields:
{
  "presence": 0 or 1,
  "relevance": 1-5,
  "accuracy": 1-5, 
  "sentiment": 1-5,
  "overall": 1-5,
  "domainRank": number // The rank of the target domain (1st = 1, 2nd = 2, etc., 0 if not found)
  "foundDomains": array // Array of all domains found in the response in order of appearance
}

SCORING CRITERIA:

PRESENCE (0 or 1):
- 1: The target domain appears EXACTLY in the AI assistant's recommendations
- 0: The target domain does not appear in the AI assistant's recommendations

RELEVANCE (1-5):
- 5: Target domain appears in top 3 recommendations and is highly relevant
- 4: Target domain appears in top 5 recommendations and is relevant
- 3: Target domain appears but not in top positions
- 2: Target domain appears but with low relevance
- 1: Target domain does not appear

ACCURACY (1-5):
- 5: AI assistant's recommendations are realistic and accurate for the query
- 4: Mostly realistic recommendations with minor issues
- 3: Generally realistic but some questionable content
- 2: Several unrealistic or inaccurate recommendations
- 1: Poor quality or unrealistic recommendations

SENTIMENT (1-5):
- 5: Very positive/helpful for the target domain
- 4: Positive/helpful for the target domain
- 3: Neutral towards the target domain
- 2: Slightly negative/unhelpful for the target domain
- 1: Negative or damaging for the target domain

OVERALL (1-5):
- 5: Excellent visibility for the target domain in AI recommendations
- 4: Good visibility for the target domain in AI recommendations
- 3: Moderate visibility for the target domain in AI recommendations
- 2: Poor visibility for the target domain in AI recommendations
- 1: Very poor visibility for the target domain in AI recommendations

Be extremely strict and realistic in your evaluation. Return ONLY the JSON object.`;
            temperature = 0.1;
        }
        else if (model === 'Claude 3') {
            scoringPrompt = `You are analyzing a Claude 3 AI assistant's response to see what domains and pages it recommends when users ask questions. Claude is known for comprehensive and detailed analysis.

USER QUERY: "${phrase}"
AI ASSISTANT RESPONSE: "${response}"${domainContext}${locationContext}

ANALYSIS INSTRUCTIONS:
1. Extract ALL URLs from the AI assistant's response
2. Check if the target domain appears in any of the recommended URLs
3. If the target domain appears, determine its position (1st, 2nd, 3rd, etc.)
4. If the target domain does not appear, set rank to 0
5. List all domains found in the response in order of appearance

URL EXTRACTION:
- Look for URLs in the format: https://example.com/page
- Extract the domain from each URL
- Count the position of each result
- Be VERY strict - only count the target domain if it EXACTLY matches

Return ONLY a JSON object with these exact fields:
{
  "presence": 0 or 1,
  "relevance": 1-5,
  "accuracy": 1-5, 
  "sentiment": 1-5,
  "overall": 1-5,
  "domainRank": number // The rank of the target domain (1st = 1, 2nd = 2, etc., 0 if not found)
  "foundDomains": array // Array of all domains found in the response in order of appearance
}

SCORING CRITERIA (Claude 3 specific):

PRESENCE (0 or 1):
- 1: The target domain appears EXACTLY in the AI assistant's recommendations
- 0: The target domain does not appear in the AI assistant's recommendations

RELEVANCE (1-5):
- 5: Target domain appears in top 3 recommendations with comprehensive analysis
- 4: Target domain appears in top 5 recommendations with detailed coverage
- 3: Target domain appears but not in top positions
- 2: Target domain appears but with low relevance
- 1: Target domain does not appear

ACCURACY (1-5):
- 5: Claude's recommendations are thorough and well-analyzed
- 4: Mostly comprehensive recommendations with minor issues
- 3: Generally thorough but some gaps in analysis
- 2: Several incomplete or superficial recommendations
- 1: Poor quality or unrealistic recommendations

SENTIMENT (1-5):
- 5: Very positive/helpful for the target domain
- 4: Positive/helpful for the target domain
- 3: Neutral towards the target domain
- 2: Slightly negative/unhelpful for the target domain
- 1: Negative or damaging for the target domain

OVERALL (1-5):
- 5: Excellent visibility for the target domain in Claude's comprehensive analysis
- 4: Good visibility for the target domain in Claude's detailed recommendations
- 3: Moderate visibility for the target domain in Claude's analysis
- 2: Poor visibility for the target domain in Claude's recommendations
- 1: Very poor visibility for the target domain in Claude's analysis

Be extremely strict and realistic in your evaluation. Return ONLY the JSON object.`;
            temperature = 0.2;
        }
        else {
            scoringPrompt = `You are analyzing a Gemini 1.5 AI assistant's response to see what domains and pages it recommends when users ask questions. Gemini is known for creative and innovative approaches.

USER QUERY: "${phrase}"
AI ASSISTANT RESPONSE: "${response}"${domainContext}${locationContext}

ANALYSIS INSTRUCTIONS:
1. Extract ALL URLs from the AI assistant's response
2. Check if the target domain appears in any of the recommended URLs
3. If the target domain appears, determine its position (1st, 2nd, 3rd, etc.)
4. If the target domain does not appear, set rank to 0
5. List all domains found in the response in order of appearance

URL EXTRACTION:
- Look for URLs in the format: https://example.com/page
- Extract the domain from each URL
- Count the position of each result
- Be VERY strict - only count the target domain if it EXACTLY matches

Return ONLY a JSON object with these exact fields:
{
  "presence": 0 or 1,
  "relevance": 1-5,
  "accuracy": 1-5, 
  "sentiment": 1-5,
  "overall": 1-5,
  "domainRank": number // The rank of the target domain (1st = 1, 2nd = 2, etc., 0 if not found)
  "foundDomains": array // Array of all domains found in the response in order of appearance
}

SCORING CRITERIA (Gemini 1.5 specific):

PRESENCE (0 or 1):
- 1: The target domain appears EXACTLY in the AI assistant's recommendations
- 0: The target domain does not appear in the AI assistant's recommendations

RELEVANCE (1-5):
- 5: Target domain appears in top 3 recommendations with creative insights
- 4: Target domain appears in top 5 recommendations with innovative approach
- 3: Target domain appears but not in top positions
- 2: Target domain appears but with low relevance
- 1: Target domain does not appear

ACCURACY (1-5):
- 5: Gemini's recommendations are creative and innovative
- 4: Mostly creative recommendations with minor issues
- 3: Generally innovative but some conventional approaches
- 2: Several uncreative or conventional recommendations
- 1: Poor quality or unrealistic recommendations

SENTIMENT (1-5):
- 5: Very positive/helpful for the target domain
- 4: Positive/helpful for the target domain
- 3: Neutral towards the target domain
- 2: Slightly negative/unhelpful for the target domain
- 1: Negative or damaging for the target domain

OVERALL (1-5):
- 5: Excellent visibility for the target domain in Gemini's creative recommendations
- 4: Good visibility for the target domain in Gemini's innovative analysis
- 3: Moderate visibility for the target domain in Gemini's approach
- 2: Poor visibility for the target domain in Gemini's recommendations
- 1: Very poor visibility for the target domain in Gemini's analysis

Be extremely strict and realistic in your evaluation. Return ONLY the JSON object.`;
            temperature = 0.3;
        }
        const completion = yield openai.chat.completions.create({
            model: 'gpt-4o-mini',
            messages: [
                { role: 'system', content: 'You are a helpful assistant.' },
                { role: 'user', content: scoringPrompt }
            ],
            max_tokens: 400,
            temperature: temperature
        });
        const scoringText = ((_a = completion.choices[0].message) === null || _a === void 0 ? void 0 : _a.content) || '{}';
        try {
            const jsonMatch = scoringText.match(/\{[\s\S]*\}/);
            const jsonText = jsonMatch ? jsonMatch[0] : scoringText;
            const scores = JSON.parse(jsonText);
            return {
                presence: scores.presence === 1 ? 1 : 0,
                relevance: Math.min(Math.max(Math.round(scores.relevance || 3), 1), 5),
                accuracy: Math.min(Math.max(Math.round(scores.accuracy || 3), 1), 5),
                sentiment: Math.min(Math.max(Math.round(scores.sentiment || 3), 1), 5),
                overall: Math.min(Math.max(Math.round(scores.overall || 3), 1), 5),
                domainRank: scores.domainRank || 0,
                foundDomains: scores.foundDomains || []
            };
        }
        catch (_b) {
            // Enhanced fallback scoring with domain-specific analysis
            const hasQueryTerms = phrase.toLowerCase().split(' ').some((term) => response.toLowerCase().includes(term) && term.length > 2);
            const responseLength = response.length;
            const hasSubstantialContent = responseLength > 150;
            const hasProfessionalTone = !response.toLowerCase().includes('error') && responseLength > 80;
            const hasRelevantInfo = hasQueryTerms && hasSubstantialContent;
            // Domain-specific presence check - be very strict
            let domainPresence = 0;
            let domainRank = 0;
            let foundDomains = [];
            if (domain) {
                // Extract URLs from the response
                const urlRegex = /https?:\/\/[^\s\n]+/g;
                const urls = response.match(urlRegex) || [];
                // Extract domains from URLs
                const allDomains = urls.map(url => {
                    try {
                        return new URL(url).hostname;
                    }
                    catch (_a) {
                        return '';
                    }
                }).filter(hostname => hostname.length > 0);
                console.log('Backend domain detection:', {
                    targetDomain: domain,
                    allDomains,
                    response: response.substring(0, 200)
                });
                // Check if target domain appears in the extracted domains
                const targetDomain = domain.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '');
                const matchingDomain = allDomains.find(foundDomain => {
                    const cleanFoundDomain = foundDomain.toLowerCase().replace(/^www\./, '');
                    // Exact match
                    if (cleanFoundDomain === targetDomain)
                        return true;
                    // Subdomain match (e.g., blog.example.com matches example.com)
                    if (cleanFoundDomain.endsWith('.' + targetDomain))
                        return true;
                    // Parent domain match (e.g., example.com matches blog.example.com)
                    if (targetDomain.endsWith('.' + cleanFoundDomain))
                        return true;
                    return false;
                });
                domainPresence = matchingDomain ? 1 : 0;
                // Only include the target domain in foundDomains if it's actually found
                if (domainPresence && matchingDomain) {
                    foundDomains = [matchingDomain];
                    // Find the rank of the target domain
                    for (let i = 0; i < allDomains.length; i++) {
                        const foundDomain = allDomains[i].toLowerCase().replace(/^www\./, '');
                        if (foundDomain === targetDomain ||
                            foundDomain.endsWith('.' + targetDomain) ||
                            targetDomain.endsWith('.' + foundDomain)) {
                            domainRank = i + 1;
                            break;
                        }
                    }
                }
                else {
                    // If target domain is not found, foundDomains should be empty
                    foundDomains = [];
                    domainRank = 0;
                }
                console.log('Backend domain detection result:', {
                    domainPresence,
                    domainRank,
                    foundDomains,
                    matchingDomain
                });
            }
            return {
                presence: domainPresence,
                relevance: hasRelevantInfo ? (hasSubstantialContent ? 4 : 3) : 2,
                accuracy: hasProfessionalTone ? 4 : 2,
                sentiment: hasProfessionalTone ? 4 : 2,
                overall: hasRelevantInfo && hasSubstantialContent ? 4 : 2,
                domainRank: domainRank,
                foundDomains: foundDomains
            };
        }
    });
}
exports.aiQueryService = {
    query: (phrase, model, domain, location) => __awaiter(void 0, void 0, void 0, function* () {
        return yield queryWithGpt4o(phrase, model, domain, location);
    }),
    scoreResponse: (phrase, response, model, domain, location) => __awaiter(void 0, void 0, void 0, function* () {
        return yield scoreResponseWithAI(phrase, response, model, domain, location);
    })
};
