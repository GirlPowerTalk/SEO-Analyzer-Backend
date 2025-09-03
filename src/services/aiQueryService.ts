import OpenAI from 'openai';

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
if (!OPENAI_API_KEY) throw new Error('OPENAI_API_KEY not set in environment variables');
const openai = new OpenAI({ apiKey: OPENAI_API_KEY });

// Simple AI-powered analysis that directly asks GPT to extract information
// Helper function to extract JSON from AI response
function extractJSONFromResponse(aiResponse: string): string | null {
  try {
    // Remove markdown code blocks if present
    let cleanResponse = aiResponse.trim();
    
    if (cleanResponse.startsWith('```json')) {
      cleanResponse = cleanResponse.replace(/^```json\s*/, '').replace(/\s*```$/, '');
    } else if (cleanResponse.startsWith('```')) {
      cleanResponse = cleanResponse.replace(/^```\s*/, '').replace(/\s*```$/, '');
    }
    
    // Try to find JSON object in the response
    const jsonMatch = cleanResponse.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      cleanResponse = jsonMatch[0];
    }
    
    // Validate it's valid JSON
    JSON.parse(cleanResponse);
    return cleanResponse;
  } catch {
    return null;
  }
}

async function analyzeResponseWithAI(response: string, targetDomain: string): Promise<{
  presence: number;
  rank: number;
  context: string;
  mentions: number;
  highlightContext: string;
  detectionMethod: string;
  sentiment: 'positive' | 'neutral' | 'negative';
  competitors: {
    names: string[];
    mentions: Array<{
      name: string;
      domain: string;
      position: number;
      context: string;
      sentiment: 'positive' | 'neutral' | 'negative';
      mentionType: 'url' | 'text' | 'brand';
    }>;
    totalMentions: number;
  };
}> {
  try {
    const cleanTarget = targetDomain.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '');
    const brandName = cleanTarget.split('.')[0];
    
               const analysisPrompt = `
       Analyze this response and extract domain/competitor information:
       
       RESPONSE: "${response}"
       TARGET DOMAIN: ${targetDomain}
       TARGET BRAND: ${brandName}
       
       IMPORTANT: Return ONLY raw JSON without any markdown formatting, code blocks, or extra text.
       
       JSON structure:
       {
         "targetDomain": {
           "isPresent": boolean,
           "rank": number (1-10, where 1 is first mention),
           "context": "positive|neutral|negative",
           "mentions": number,
           "highlightContext": "exact text where domain is mentioned",
           "detectionMethod": "url|text|brand"
         },
         "competitors": [
           {
             "name": "brand name",
             "domain": "domain.com",
             "position": number (1-10, where 1 is first mention),
             "context": "positive|neutral|negative",
             "sentiment": "positive|neutral|negative",
             "mentionType": "url|text|brand"
           }
         ]
       }
       
       Rules:
       - Rank 1 = first mention, Rank 2 = second mention, etc.
       - If target domain not found, set isPresent: false, rank: 0
       - Extract ALL brand/domain mentions from response
       - Context: positive=recommended/best, negative=avoided/worst, neutral=listed/mentioned
       - Keep it simple and accurate
       - NO markdown, NO code blocks, just pure JSON`;

               const completion = await openai.chat.completions.create({
             model: 'gpt-4o',
             messages: [
               { 
                 role: 'system', 
                 content: 'You are an expert at analyzing text and extracting domain/brand information. You MUST return ONLY raw JSON without any markdown formatting, code blocks, or extra text. Your response should start with { and end with }.' 
               },
               { role: 'user', content: analysisPrompt }
             ],
             temperature: 0.1,
             max_tokens: 1000
           });

               const aiResponse = completion.choices[0].message?.content || '';
           
           console.log('Raw AI response:', aiResponse.substring(0, 300));
           
           // Use helper function to extract clean JSON
           const cleanResponse = extractJSONFromResponse(aiResponse);
           if (!cleanResponse) {
             throw new Error('Could not extract valid JSON from AI response');
           }
           
           console.log('Cleaned AI response:', cleanResponse.substring(0, 200));
           
           const analysis = JSON.parse(cleanResponse);
    
    console.log('AI Analysis Response:', {
      targetDomain: analysis.targetDomain,
      competitors: analysis.competitors,
      rawResponse: aiResponse.substring(0, 200)
    });
    
    // Transform AI response to our format
    const targetInfo = analysis.targetDomain;
    const competitors = analysis.competitors || [];
    
    const finalCompetitors = {
      names: competitors.map((c: any) => c.name || c.domain).filter(Boolean),
      mentions: competitors.map((c: any) => ({
        name: c.name || c.domain || '',
        domain: c.domain || c.name || '',
        position: c.position || 0,
        context: c.context || '',
        sentiment: c.sentiment || 'neutral',
        mentionType: c.mentionType || 'text'
      })),
      totalMentions: competitors.length
    };
    
    console.log('Final competitor data from AI analysis:', finalCompetitors);
    
    return {
      presence: targetInfo.isPresent ? 1 : 0,
      rank: targetInfo.rank || 0,
      context: targetInfo.context || 'not_found',
      mentions: targetInfo.mentions || 0,
      highlightContext: targetInfo.highlightContext || '',
      detectionMethod: targetInfo.detectionMethod || 'none',
      sentiment: targetInfo.context === 'positive' ? 'positive' : targetInfo.context === 'negative' ? 'negative' : 'neutral',
      competitors: finalCompetitors
    };
  } catch (error) {
    console.error('AI analysis failed, using fallback:', error);
    
    // Simple fallback detection
    const cleanTarget = targetDomain.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '');
    const responseLower = response.toLowerCase();
    
    let presence = 0;
    let rank = 0;
    let mentions = 0;
    let highlightContext = '';
    let detectionMethod = 'none';
    
    if (responseLower.includes(cleanTarget)) {
      presence = 1;
      mentions = 1;
      const index = responseLower.indexOf(cleanTarget);
      rank = Math.ceil((index / response.length) * 10);
      
      const start = Math.max(0, index - 100);
      const end = Math.min(response.length, index + cleanTarget.length + 100);
      highlightContext = response.substring(start, end);
      detectionMethod = 'text';
    }
    
    // Extract competitors from text even in fallback
    console.log('Fallback: analyzing response text for competitors');
    console.log('Response preview:', response.substring(0, 200));
    
    const urlRegex = /https?:\/\/[^\s\n\)\]}"']+/g;
    const urls = response.match(urlRegex) || [];
    const domains = urls.map(u => {
      try { return new URL(u).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; }
    }).filter(d => d && d !== cleanTarget);
    
    // Also look for common brand/competitor indicators
    const competitorKeywords = [
      'notion', 'slack', 'trello', 'asana', 'clickup', 'monday', 'airtable', 'figma', 'canva', 'zoom', 'teams',
      'dropbox', 'google', 'microsoft', 'apple', 'amazon', 'salesforce', 'hubspot', 'mailchimp', 'stripe',
      'shopify', 'wix', 'squarespace', 'wordpress', 'webflow', 'bubble', 'zapier', 'ifttt', 'automate'
    ];
    
    const foundBrands = competitorKeywords.filter(brand => 
      response.toLowerCase().includes(brand.toLowerCase()) && brand.toLowerCase() !== cleanTarget
    );
    
    // Combine domains and brands, remove duplicates
    const allCompetitors = [...new Set([...domains, ...foundBrands])];
    const competitorNames = allCompetitors.slice(0, 8);
    
    const competitorMentions = competitorNames.map((name, i) => ({
      name: name,
      domain: name,
      position: i + 1,
      context: 'neutral',
      sentiment: 'neutral' as const,
      mentionType: 'url' as const
    }));
    
    const fallbackCompetitors = {
      names: competitorNames,
      mentions: competitorMentions,
      totalMentions: competitorMentions.length
    };
    
    console.log('Fallback competitor data:', fallbackCompetitors);
    console.log('Found URLs:', urls.slice(0, 5));
    console.log('Found domains:', domains.slice(0, 5));
    console.log('Found brands:', foundBrands.slice(0, 5));
    
    return {
      presence,
      rank,
      context: presence > 0 ? 'neutral' : 'not_found',
      mentions,
      highlightContext,
      detectionMethod,
      sentiment: 'neutral',
      competitors: fallbackCompetitors
    };
  }
}

// Simple AI query function
async function queryWithGpt4o(phrase: string, modelType: 'GPT-4o' | 'GPT-4o Pro' | 'GPT-4o Advanced' = 'GPT-4o', domain?: string, location?: string): Promise<{ response: string, cost: number }> {
  let temperature = 0.7;
  let maxTokens = 5000;
  
  const systemPrompt = ``;
  const userPrompt = phrase;
  
  const completion = await openai.chat.completions.create({
    model: 'gpt-4o',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ],
    max_tokens: maxTokens,
    temperature: temperature
  });
  
  const responseText = completion.choices[0].message?.content || `No response from ${modelType}.`;
  
  // Cost calculation
  const inputTokens = Math.ceil((phrase.length + systemPrompt.length) / 4);
  const outputTokens = Math.ceil(responseText.length / 4);
  const cost = (inputTokens * 0.000005 + outputTokens * 0.000015);
  
  return { response: responseText, cost };
}

// Simplified AI scoring
async function scoreResponseWithAI(phrase: string, response: string, model: string, domain?: string, location?: string): Promise<{ 
  presence: number; 
  relevance: number; 
  accuracy: number; 
  sentiment: number; 
  overall: number; 
  domainRank?: number; 
  foundDomains?: string[];
  sources: string[];
  competitorUrls: string[];
  competitorMatchScore: number;
  comprehensiveness: number;
  context: string;
  mentions: number;
  highlightContext: string;
  detectionMethod: string;
  domainSentiment: 'positive' | 'neutral' | 'negative';
  aiConfidence: number;
  rankingFactors: {
    position: number;
    prominence: number;
    contextQuality: number;
    mentionType: number;
  };
  competitors: {
    names: string[];
    mentions: Array<{
      name: string;
      domain: string;
      position: number;
      context: string;
      sentiment: 'positive' | 'neutral' | 'negative';
      mentionType: 'url' | 'text' | 'brand';
    }>;
    totalMentions: number;
  };
}> {
  // Use the simplified AI analysis
  const domainAnalysis = await analyzeResponseWithAI(response, domain || '');
  
  console.log('Domain analysis result:', {
    presence: domainAnalysis.presence,
    rank: domainAnalysis.rank,
    competitors: domainAnalysis.competitors
  });
  
  // Simple response quality analysis
  const responseLength = response.length;
  const comprehensiveness = responseLength > 1000 ? 5 : responseLength > 800 ? 4 : responseLength > 600 ? 3 : responseLength > 400 ? 2 : 1;
  
  // Simple relevance scoring
  const phraseWords = phrase.toLowerCase().split(/\s+/).filter(word => word.length > 3);
  const responseWords = response.toLowerCase().split(/\s+/);
  const matchedWords = phraseWords.filter(word => responseWords.includes(word));
  const relevance = Math.min(5, Math.max(1, (matchedWords.length / phraseWords.length) * 5));
  
  // Simple accuracy scoring
  const accuracy = 3;
  
  // Use domain analysis for presence and overall scoring
  const presence = domainAnalysis.presence;
  const overall = presence > 0 ? Math.max(1, Math.round((domainAnalysis.rank / 10) * 5)) : 0;
  
  // Extract competitor URLs from competitor mentions
  const competitorUrls = domainAnalysis.competitors.mentions.map(m => `https://${m.domain}`);
  
  const finalScores = {
    presence,
    relevance,
    accuracy,
    sentiment: domainAnalysis.sentiment === 'positive' ? 4 : domainAnalysis.sentiment === 'negative' ? 2 : 3,
    overall,
    domainRank: domainAnalysis.rank || undefined,
    foundDomains: domainAnalysis.presence > 0 ? [domain || ''] : [],
    sources: ['AI Analysis'],
    competitorUrls,
    competitorMatchScore: domainAnalysis.competitors.totalMentions * 10,
    comprehensiveness,
    context: domainAnalysis.context,
    mentions: domainAnalysis.mentions,
    highlightContext: domainAnalysis.highlightContext,
    detectionMethod: domainAnalysis.detectionMethod,
    domainSentiment: domainAnalysis.sentiment,
    aiConfidence: 100, // AI confidence is high for this simplified approach
    rankingFactors: {
      position: domainAnalysis.rank * 10,
      prominence: domainAnalysis.mentions * 20,
      contextQuality: 50,
      mentionType: domainAnalysis.detectionMethod === 'url' ? 100 : domainAnalysis.detectionMethod === 'brand' ? 80 : 60
    },
    competitors: domainAnalysis.competitors
  };
  
  console.log('Final scores being returned:', {
    presence: finalScores.presence,
    overall: finalScores.overall,
    competitors: finalScores.competitors
  });
  
  return finalScores;
}

export const aiQueryService = {
  query: async (phrase: string, model: 'GPT-4o' | 'Claude 3' | 'Gemini 1.5', domain?: string, location?: string): Promise<{ response: string, cost: number }> => {
    console.log(`AI Query Service: Processing query with GPT-4o`);
    return await queryWithGpt4o(phrase, 'GPT-4o');
  },
  
  scoreResponse: async (phrase: string, response: string, model: string, domain?: string, location?: string): Promise<{ 
    presence: number; 
    relevance: number; 
    accuracy: number; 
    sentiment: number; 
    overall: number; 
    domainRank?: number; 
    foundDomains?: string[];
    sources: string[];
    competitorUrls: string[];
    competitorMatchScore: number;
    comprehensiveness: number;
    context: string;
    mentions: number;
    highlightContext: string;
    detectionMethod: string;
    domainSentiment: 'positive' | 'neutral' | 'negative';
    aiConfidence: number;
    rankingFactors: {
      position: number;
      prominence: number;
      contextQuality: number;
      mentionType: number;
    };
    competitors: {
      names: string[];
      mentions: Array<{
        name: string;
        domain: string;
        position: number;
        context: string;
        sentiment: 'positive' | 'neutral' | 'negative';
        mentionType: 'url' | 'text' | 'brand';
      }>;
      totalMentions: number;
    };
  }> => {
    return await scoreResponseWithAI(phrase, response, model, domain, location);
  },
  
  // Test function to demonstrate domain detection
  testDomainDetection: async (response: string, domain: string) => {
    const result = await analyzeResponseWithAI(response, domain);
    console.log('Domain Detection Test:', {
      domain,
      response: response.substring(0, 100) + '...',
      result
    });
    return result;
  }
}; 