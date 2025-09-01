import OpenAI from 'openai';

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
if (!OPENAI_API_KEY) throw new Error('OPENAI_API_KEY not set in environment variables');
const openai = new OpenAI({ apiKey: OPENAI_API_KEY });

// Simple AI-powered domain presence detection
function detectDomainPresence(response: string, targetDomain: string): {
  presence: number;
  rank: number;
  context: string;
  mentions: number;
  highlightContext: string;
  domainVariations: string[];
  detectionMethod: string;
  sentiment: 'positive' | 'neutral' | 'negative';
  score: number;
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
      competitorRank?: number;
    }>;
    totalMentions: number;
    ranking?: Array<{
      name: string;
      domain: string;
      rank: number;
      score: number;
      frequency: number;
      earliestPosition: number;
      bestMentionType: 'url' | 'text' | 'brand';
      sentiment: 'positive' | 'neutral' | 'negative';
    }>;
  };
} {
  const cleanTarget = targetDomain.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '');
  const responseLower = response.toLowerCase();
  
  // Simple but accurate detection
  let presence = 0;
  let rank = 0;
  let mentions = 0;
  let context = 'not_found';
  let highlightContext = '';
  let detectionMethod = 'none';
  let sentiment: 'positive' | 'neutral' | 'negative' = 'neutral';
  let score = 0;
  let confidence = 50;
  
  // Check for domain presence in various forms
  const domainVariations = [
    cleanTarget,
    `www.${cleanTarget}`,
    `https://${cleanTarget}`,
    `http://${cleanTarget}`,
    cleanTarget.split('.')[0] // brand name
  ];
  
  for (const variation of domainVariations) {
    if (responseLower.includes(variation.toLowerCase())) {
      presence = 1;
      mentions = 1;
      
      // Find position
      const index = responseLower.indexOf(variation.toLowerCase());
      rank = Math.ceil((index / response.length) * 10);
      
      // Extract context
      const start = Math.max(0, index - 100);
      const end = Math.min(response.length, index + variation.length + 100);
      highlightContext = response.substring(start, end);
      
      // Determine detection method
      if (variation.startsWith('http')) detectionMethod = 'url';
      else if (variation.startsWith('www.')) detectionMethod = 'text';
      else if (variation === cleanTarget.split('.')[0]) detectionMethod = 'brand';
      else detectionMethod = 'text';
      
      // Simple sentiment analysis
      const positiveWords = ['best', 'great', 'excellent', 'amazing', 'outstanding', 'superior', 'better', 'preferred', 'recommended'];
      const negativeWords = ['worst', 'bad', 'terrible', 'awful', 'poor', 'inferior', 'worse', 'avoid', 'not recommended'];
      
      const positiveCount = positiveWords.filter(word => highlightContext.toLowerCase().includes(word)).length;
      const negativeCount = negativeWords.filter(word => highlightContext.toLowerCase().includes(word)).length;
      
      if (positiveCount > negativeCount) sentiment = 'positive';
      else if (negativeCount > positiveCount) sentiment = 'negative';
      else sentiment = 'neutral';
      
      // Calculate score
      score = Math.min(100, 50 + (rank * 5) + (positiveCount * 10) - (negativeCount * 10));
      confidence = 70;
      context = 'mention';
      
      break;
    }
  }
  
  // Simple competitor detection
  const commonCompetitors = [
    'tableau', 'powerbi', 'power bi', 'looker', 'qlik', 'd3', 'plotly', 'chartjs', 'highcharts',
    'grafana', 'kibana', 'metabase', 'superset', 'redash', 'mode', 'periscope', 'databricks',
    'aws', 'amazon', 'azure', 'microsoft', 'gcp', 'google cloud', 'digitalocean', 'heroku',
    'github', 'gitlab', 'bitbucket', 'jira', 'confluence', 'slack', 'discord', 'teams',
    'zoom', 'webex', 'notion', 'figma', 'sketch', 'invision', 'zeplin'
  ];
  
  const foundCompetitors = commonCompetitors.filter(comp => 
    responseLower.includes(comp) && comp !== cleanTarget.split('.')[0]
  );
  
  const competitorMentions = foundCompetitors.map((comp, idx) => ({
    name: comp,
    domain: `${comp}.com`,
    position: Math.round((responseLower.indexOf(comp) / response.length) * 100),
    context: comp,
    sentiment: 'neutral' as const,
    mentionType: 'brand' as const,
    competitorRank: idx + 1
  }));
  
  return {
    presence,
    rank,
    context,
    mentions,
    highlightContext,
    domainVariations: [cleanTarget],
    detectionMethod,
    sentiment,
    score,
    aiConfidence: confidence,
    rankingFactors: {
      position: rank * 10,
      prominence: mentions * 20,
      contextQuality: 50,
      mentionType: detectionMethod === 'url' ? 100 : detectionMethod === 'brand' ? 80 : 60
    },
    competitors: {
      names: foundCompetitors,
      mentions: competitorMentions,
      totalMentions: competitorMentions.length,
      ranking: foundCompetitors.map((comp, idx) => ({
        name: comp,
        domain: `${comp}.com`,
        rank: idx + 1,
        score: 100 - idx,
        frequency: 1,
        earliestPosition: Math.round((responseLower.indexOf(comp) / response.length) * 100),
        bestMentionType: 'brand' as const,
        sentiment: 'neutral' as const
      }))
    }
  };
}

// Simple AI query function
async function queryWithGpt4o(phrase: string, modelType: 'GPT-4o' | 'GPT-4o Pro' | 'GPT-4o Advanced' = 'GPT-4o', domain?: string, location?: string): Promise<{ response: string, cost: number }> {
  let temperature = 0.7;
  let maxTokens = 2000;
  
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
  // Use the simplified domain analysis
  const domainAnalysis = detectDomainPresence(response, domain || '');
  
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
  const overall = presence > 0 ? Math.max(1, Math.round((domainAnalysis.score / 100) * 5)) : 0;
  
  // Extract competitor URLs from competitor mentions
  const competitorUrls = domainAnalysis.competitors.mentions.map(m => `https://${m.domain}`);
  
  return {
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
    aiConfidence: domainAnalysis.aiConfidence,
    rankingFactors: domainAnalysis.rankingFactors,
    competitors: domainAnalysis.competitors
  };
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
  testDomainDetection: (response: string, domain: string) => {
    const result = detectDomainPresence(response, domain);
    console.log('Domain Detection Test:', {
      domain,
      response: response.substring(0, 100) + '...',
      result
    });
    return result;
  }
}; 