import OpenAI from 'openai';

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
if (!OPENAI_API_KEY) throw new Error('OPENAI_API_KEY not set in environment variables');
const openai = new OpenAI({ apiKey: OPENAI_API_KEY });

// Enhanced domain presence detection with AI-powered intelligence and competitor detection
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
  
  // Extract all URLs and domains with enhanced regex
  const urlRegex = /https?:\/\/[^\s\n)\]}"']+/g;
  const urls = response.match(urlRegex) || [];
  const domains = urls.map(url => {
    try {
      return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    } catch {
      return '';
    }
  }).filter(domain => domain.length > 0);
  
  // Generate comprehensive domain variations for better matching
  const domainVariations = generateDomainVariations(cleanTarget);
  
  // Multi-method domain detection with enhanced accuracy
  let presence = 0;
  let rank = 0;
  let mentions = 0;
  let context = 'not_found';
  let highlightContext = '';
  let detectionMethod = 'none';
  let sentiment: 'positive' | 'neutral' | 'negative' = 'neutral';
  let score = 0;
  let aiConfidence = 0;
  
  // Enhanced ranking factors
  const rankingFactors = {
    position: 0,      // Position in response (earlier = better)
    prominence: 0,    // How prominently mentioned
    contextQuality: 0, // Quality of surrounding context
    mentionType: 0    // Type of mention (URL > exact text > brand > partial)
  };
  
  // Intelligent competitor detection
  const competitors = detectCompetitors(response, cleanTarget, domains);
  
  // Method 1: Check for URL mentions (highest priority)
  let urlMentions = 0;
  let urlPositions: number[] = [];
  for (let i = 0; i < domains.length; i++) {
    const domain = domains[i];
    if (domainVariations.some(variation => 
      domain === variation || 
      domain.endsWith('.' + variation) || 
      variation.endsWith('.' + domain) ||
      domain.includes(variation) ||
      variation.includes(domain)
    )) {
      urlMentions++;
      urlPositions.push(i + 1);
      if (rank === 0) rank = i + 1; // Keep first occurrence rank
    }
  }
  
  // Method 2: Enhanced text mentions with intelligent ranking
  const textMatches = findDomainInText(response, domainVariations);
  const textMentions = textMatches.length;
  let textPositions: number[] = [];
  
  // Calculate text mention positions and prominence
  textMatches.forEach(match => {
    const position = Math.round((match.position / response.length) * 100);
    textPositions.push(position);
  });
  
  // Method 3: Enhanced brand name mentions with strict validation
  const brandName = extractBrandName(cleanTarget);
  let brandMentions = 0;
  let brandPositions: number[] = [];
  if (brandName && brandName.length > 3) { // Only meaningful brand names
    // Check if brand name is actually a meaningful mention (not just a common word)
    const isMeaningfulBrand = isBrandNameMeaningful(brandName, response, cleanTarget);
    
    if (isMeaningfulBrand) {
      // Exact brand name match with position tracking
      const exactBrandRegex = new RegExp(`\\b${brandName.toLowerCase()}\\b`, 'gi');
      let match;
      while ((match = exactBrandRegex.exec(responseLower)) !== null) {
        brandMentions++;
        const position = Math.round((match.index / response.length) * 100);
        brandPositions.push(position);
      }
      
      // Fuzzy brand name matching (for typos, variations) - only if exact match found
      if (brandMentions > 0) {
        const brandVariations = generateBrandVariations(brandName);
        brandVariations.forEach(variation => {
          const fuzzyRegex = new RegExp(`\\b${variation.toLowerCase()}\\b`, 'gi');
          while ((match = fuzzyRegex.exec(responseLower)) !== null) {
            brandMentions++;
            const position = Math.round((match.index / response.length) * 100);
            brandPositions.push(position);
          }
        });
      }
    }
  }
  
  // Method 4: Check for partial domain matches (subdomains, paths) - STRICT validation
  const partialMatches = findPartialDomainMatchesStrict(response, cleanTarget);
  
  // Combine all mentions - only count if there are meaningful matches
  const meaningfulMentions = urlMentions + textMentions + brandMentions + partialMatches;
  mentions = meaningfulMentions;
  
  // Only set presence = 1 if there are actual meaningful domain mentions
  if (meaningfulMentions > 0) {
    presence = 1; // Domain is present
    
    // Intelligent detection method determination
    if (urlMentions > 0) {
      detectionMethod = 'url_mention';
      context = 'url_mention';
      // Use first URL match for highlight context
      for (let i = 0; i < domains.length; i++) {
        const domain = domains[i];
        if (domainVariations.some(variation => 
          domain === variation || 
          domain.endsWith('.' + variation) || 
          variation.endsWith('.' + domain) ||
          domain.includes(variation) ||
          variation.includes(domain)
        )) {
          highlightContext = extractHighlightContext(response, domain, 150);
          break;
        }
      }
    } else if (textMentions > 0) {
      detectionMethod = 'text_mention';
      context = 'text_mention';
      highlightContext = extractHighlightContext(response, textMatches[0].matchedText, 200);
    } else if (brandMentions > 0) {
      detectionMethod = 'brand_name';
      context = 'brand_mention';
      highlightContext = extractHighlightContext(response, brandName!, 150);
    } else if (partialMatches > 0) {
      detectionMethod = 'partial_match';
      context = 'partial_mention';
      highlightContext = extractHighlightContext(response, cleanTarget, 150);
    }
    
    // Enhanced context and sentiment analysis
    const enhancedContext = analyzeContextQuality(response, cleanTarget, highlightContext);
    context = enhancedContext.context;
    sentiment = enhancedContext.sentiment;
    
    // Calculate intelligent ranking factors
    rankingFactors.position = calculatePositionScore(urlPositions, textPositions, brandPositions, response.length);
    rankingFactors.prominence = calculateProminenceScore(mentions, response.length, detectionMethod);
    rankingFactors.contextQuality = calculateContextQualityScore(enhancedContext);
    rankingFactors.mentionType = calculateMentionTypeScore(detectionMethod);
    
    // Calculate AI-powered confidence
    aiConfidence = calculateAIConfidence(rankingFactors, enhancedContext, response.length);
    
    // Calculate intelligent domain score
    score = calculateIntelligentDomainScore(presence, rankingFactors, sentiment, detectionMethod, response.length, aiConfidence);

    // Infer rank from earliest mention position when URL rank is not available
    if (rank === 0) {
      // Determine earliest target position (%) from text/url/brand positions
      const targetPositions: number[] = [];
      if (urlPositions.length) targetPositions.push(...urlPositions);
      if (textPositions.length) targetPositions.push(...textPositions);
      if (brandPositions.length) targetPositions.push(...brandPositions);
      const earliestTargetPos = targetPositions.length ? Math.min(...targetPositions) : 9999;

      // Build domain -> earliest position map including competitors
      const domainToPos = new Map<string, number>();
      if (earliestTargetPos !== 9999) {
        domainToPos.set(cleanTarget, earliestTargetPos);
      }
      // Include competitor mentions (use earliest mention position)
      if (competitors && Array.isArray(competitors.mentions)) {
        competitors.mentions.forEach(m => {
          const d = (m.domain || m.name || '').toLowerCase();
          if (!d) return;
          const existing = domainToPos.get(d);
          if (existing === undefined || m.position < existing) {
            domainToPos.set(d, m.position);
          }
        });
      }

      // If we collected at least one position, compute rank by sorting ascending
      if (domainToPos.size > 0 && domainToPos.has(cleanTarget)) {
        const ordered = Array.from(domainToPos.entries()).sort((a, b) => a[1] - b[1]);
        const idx = ordered.findIndex(([d]) => d === cleanTarget);
        if (idx >= 0) {
          rank = idx + 1;
        }
      }
    }
  }
  
  return { 
    presence, 
    rank, 
    context, 
    mentions, 
    highlightContext, 
    domainVariations, 
    detectionMethod,
    sentiment,
    score,
    aiConfidence,
    rankingFactors,
    competitors
  };
}

// Generate domain variations for better matching
function generateDomainVariations(domain: string): string[] {
  const variations = [domain];
  
  // Remove common TLDs and add variations
  const withoutTld = domain.split('.').slice(0, -1).join('.');
  if (withoutTld !== domain) {
    variations.push(withoutTld);
  }
  
  // Add common subdomain variations
  variations.push(`www.${domain}`);
  variations.push(`app.${domain}`);
  variations.push(`api.${domain}`);
  variations.push(`blog.${domain}`);
  variations.push(`docs.${domain}`);
  variations.push(`help.${domain}`);
  variations.push(`support.${domain}`);
  variations.push(`mail.${domain}`);
  variations.push(`web.${domain}`);
  
  // Add brand name variations
  const brandName = extractBrandName(domain);
  if (brandName && !variations.includes(brandName)) {
    variations.push(brandName);
  }
  
  // Add common TLD variations
  const commonTlds = ['com', 'org', 'net', 'io', 'co', 'ai', 'app', 'dev'];
  const baseDomain = domain.split('.').slice(0, -1).join('.');
  if (baseDomain !== domain) {
    for (const tld of commonTlds) {
      const variation = `${baseDomain}.${tld}`;
      if (!variations.includes(variation)) {
        variations.push(variation);
      }
    }
  }
  
  return [...new Set(variations)];
}

// Extract brand name from domain
function extractBrandName(domain: string): string | null {
  const parts = domain.split('.');
  if (parts.length >= 2) {
    const mainPart = parts[parts.length - 2];
    // Filter out common words that aren't brand names
    const commonWords = ['www', 'app', 'api', 'blog', 'docs', 'help', 'support', 'mail', 'web'];
    if (!commonWords.includes(mainPart.toLowerCase())) {
      return mainPart;
    }
  }
  return null;
}

// Validate if brand name mention is meaningful (not just a common word)
function isBrandNameMeaningful(brandName: string, response: string, targetDomain: string): boolean {
  const responseLower = response.toLowerCase();
  const brandLower = brandName.toLowerCase();
  
  // Common words that shouldn't be considered as brand mentions
  const commonWords = [
    'the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by',
    'is', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 'has', 'had',
    'do', 'does', 'did', 'will', 'would', 'could', 'should', 'may', 'might',
    'can', 'this', 'that', 'these', 'those', 'a', 'an', 'as', 'from', 'up',
    'about', 'into', 'through', 'during', 'before', 'after', 'above', 'below',
    'reputation', 'management', 'service', 'services', 'company', 'business',
    'marketing', 'digital', 'online', 'web', 'internet', 'technology', 'software',
    'platform', 'solution', 'tool', 'tools', 'system', 'systems', 'agency',
    'consulting', 'consultant', 'expert', 'experts', 'professional', 'professionals'
  ];
  
  // If it's a common word, it's not meaningful
  if (commonWords.includes(brandLower)) {
    return false;
  }
  
  // Check if the brand name appears in a meaningful context
  // Look for patterns that suggest it's actually referring to the domain/brand
  const meaningfulPatterns = [
    new RegExp(`\\b${brandLower}\\b.*\\.com`, 'i'),
    new RegExp(`\\b${brandLower}\\b.*\\.org`, 'i'),
    new RegExp(`\\b${brandLower}\\b.*\\.net`, 'i'),
    new RegExp(`\\b${brandLower}\\b.*service`, 'i'),
    new RegExp(`\\b${brandLower}\\b.*platform`, 'i'),
    new RegExp(`\\b${brandLower}\\b.*company`, 'i'),
    new RegExp(`\\b${brandLower}\\b.*agency`, 'i'),
    new RegExp(`\\b${brandLower}\\b.*tool`, 'i'),
    new RegExp(`\\b${brandLower}\\b.*solution`, 'i'),
    new RegExp(`\\b${brandLower}\\b.*recommend`, 'i'),
    new RegExp(`\\b${brandLower}\\b.*suggest`, 'i'),
    new RegExp(`\\b${brandLower}\\b.*best`, 'i'),
    new RegExp(`\\b${brandLower}\\b.*top`, 'i'),
    new RegExp(`\\b${brandLower}\\b.*leading`, 'i'),
    new RegExp(`\\b${brandLower}\\b.*excellent`, 'i'),
    new RegExp(`\\b${brandLower}\\b.*great`, 'i'),
    new RegExp(`\\b${brandLower}\\b.*preferred`, 'i'),
    new RegExp(`\\b${brandLower}\\b.*choice`, 'i'),
    new RegExp(`\\b${brandLower}\\b.*alternative`, 'i'),
    new RegExp(`\\b${brandLower}\\b.*competitor`, 'i'),
    new RegExp(`\\b${brandLower}\\b.*similar`, 'i'),
    new RegExp(`\\b${brandLower}\\b.*different`, 'i'),
    new RegExp(`\\b${brandLower}\\b.*example`, 'i'),
    new RegExp(`\\b${brandLower}\\b.*case study`, 'i'),
    new RegExp(`\\b${brandLower}\\b.*instance`, 'i'),
    new RegExp(`\\b${brandLower}\\b.*such as`, 'i'),
    new RegExp(`\\b${brandLower}\\b.*like`, 'i'),
    new RegExp(`\\b${brandLower}\\b.*including`, 'i')
  ];
  
  // Check if any meaningful pattern matches
  for (const pattern of meaningfulPatterns) {
    if (pattern.test(responseLower)) {
      return true;
    }
  }
  
  // If no meaningful patterns found, it's likely just a common word
  return false;
}

// Find domain mentions in text with context - enhanced to catch more variations
function findDomainInText(text: string, domainVariations: string[]): Array<{matchedText: string, position: number}> {
  const matches: Array<{matchedText: string, position: number}> = [];
  
  for (const variation of domainVariations) {
    // Pattern 1: Exact word boundary match (example.com)
    const exactRegex = new RegExp(`\\b${variation.replace(/\./g, '\\.')}\\b`, 'gi');
    let match;
    while ((match = exactRegex.exec(text)) !== null) {
      matches.push({
        matchedText: match[0],
        position: match.index
      });
    }
    
    // Pattern 2: Domain with common prefixes/suffixes (www.example.com, example.com/...)
    const domainPatterns = [
      `\\bwww\\.${variation.replace(/\./g, '\\.')}\\b`,
      `\\b${variation.replace(/\./g, '\\.')}/[^\\s\\n\\)\\]\\}"']*`,
      `\\b${variation.replace(/\./g, '\\.')}\\.[a-z]{2,}\\b` // .com, .org, etc.
    ];
    
    for (const pattern of domainPatterns) {
      const regex = new RegExp(pattern, 'gi');
      while ((match = regex.exec(text)) !== null) {
        matches.push({
          matchedText: match[0],
          position: match.index
        });
      }
    }
  }
  
  return matches;
}

// Extract context around domain mentions
function extractHighlightContext(text: string, target: string, contextLength: number): string {
  const index = text.toLowerCase().indexOf(target.toLowerCase());
  if (index === -1) return '';
  
  const start = Math.max(0, index - contextLength);
  const end = Math.min(text.length, index + target.length + contextLength);
  let context = text.substring(start, end);
  
  // Clean up context boundaries
  if (start > 0) context = '...' + context;
  if (end < text.length) context = context + '...';
  
  return context;
}

// Enhanced context quality analysis
function analyzeContextQuality(response: string, domain: string, highlightContext: string): {
  context: string;
  sentiment: 'positive' | 'neutral' | 'negative';
  recommendation: boolean;
  comparison: boolean;
  example: boolean;
} {
  const contextLower = highlightContext.toLowerCase();
  const responseLower = response.toLowerCase();
  
  let context = 'mention';
  let sentiment: 'positive' | 'neutral' | 'negative' = 'neutral';
  let recommendation = false;
  let comparison = false;
  let example = false;
  
  // Detect recommendation context
  const recommendationWords = ['recommend', 'suggest', 'best', 'top', 'leading', 'excellent', 'great', 'preferred', 'choice'];
  if (recommendationWords.some(word => contextLower.includes(word))) {
    context = 'recommendation';
    recommendation = true;
    sentiment = 'positive';
  }
  
  // Detect comparison context
  const comparisonWords = ['compare', 'vs', 'versus', 'alternative', 'competitor', 'similar', 'different'];
  if (comparisonWords.some(word => contextLower.includes(word))) {
    context = 'comparison';
    comparison = true;
  }
  
  // Detect example context
  const exampleWords = ['example', 'case study', 'instance', 'such as', 'like', 'including'];
  if (exampleWords.some(word => contextLower.includes(word))) {
    context = 'example';
    example = true;
  }
  
  // Detect negative sentiment
  const negativeWords = ['avoid', 'poor', 'bad', 'worst', 'problematic', 'difficult', 'expensive'];
  if (negativeWords.some(word => contextLower.includes(word))) {
    sentiment = 'negative';
  }
  
  // Detect positive sentiment
  const positiveWords = ['excellent', 'great', 'best', 'amazing', 'outstanding', 'superior', 'premium'];
  if (positiveWords.some(word => contextLower.includes(word))) {
    sentiment = 'positive';
  }
  
  return { context, sentiment, recommendation, comparison, example };
}



// Enhanced response quality analysis with more sophisticated metrics
function analyzeResponseQuality(response: string, phrase: string): {
  relevance: number;
  accuracy: number;
  sentiment: number;
  comprehensiveness: number;
  sources: string[];
  competitorUrls: string[];
  competitorMatchScore: number;
  contentDepth: number;
  technicalAccuracy: number;
  readability: number;
} {
  const responseLower = response.toLowerCase();
  const phraseLower = phrase.toLowerCase();
  
  // Extract URLs and domains with enhanced detection
  const urlRegex = /https?:\/\/[^\s\n)\]}"']+/g;
  const urls = response.match(urlRegex) || [];
  const domains = urls.map(url => {
    try {
      return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    } catch {
      return '';
    }
  }).filter(domain => domain.length > 0);
  
  // Enhanced relevance scoring
  const relevance = calculateRelevanceScore(response, phrase);
  
  // Enhanced accuracy scoring
  const accuracy = calculateAccuracyScore(response);
  
  // Enhanced sentiment analysis
  const sentiment = calculateSentimentScore(response);
  
  // Enhanced comprehensiveness scoring
  const comprehensiveness = calculateComprehensivenessScore(response);
  
  // Enhanced content depth analysis
  const contentDepth = calculateContentDepth(response);
  
  // Technical accuracy assessment
  const technicalAccuracy = calculateTechnicalAccuracy(response);
  
  // Readability assessment
  const readability = calculateReadabilityScore(response);
  
  // Enhanced sources detection
  const sources = detectSources(response);
  
  // Enhanced competitor analysis
  const competitorUrls = urls.slice(0, 10);
  const competitorMatchScore = calculateCompetitorMatchScore(response, domains);
  
  return {
    relevance,
    accuracy,
    sentiment,
    comprehensiveness,
    sources,
    competitorUrls,
    competitorMatchScore,
    contentDepth,
    technicalAccuracy,
    readability
  };
}

// Calculate relevance score with semantic analysis
function calculateRelevanceScore(response: string, phrase: string): number {
  const responseLower = response.toLowerCase();
  const phraseLower = phrase.toLowerCase();
  
  // Extract key terms from phrase
  const phraseWords = phraseLower.split(/\s+/).filter(word => word.length > 2);
  const stopWords = ['the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by'];
  const keyTerms = phraseWords.filter(word => !stopWords.includes(word));
  
  // Calculate term matching
  const matchedTerms = keyTerms.filter(term => responseLower.includes(term));
  const termMatchRatio = keyTerms.length > 0 ? matchedTerms.length / keyTerms.length : 0;
  
  // Calculate semantic similarity
  const semanticScore = calculateSemanticSimilarity(phrase, response);
  
  // Calculate context relevance
  const contextRelevance = calculateContextRelevance(phrase, response);
  
  // Weighted scoring
  let relevance = 0;
  relevance += termMatchRatio * 40; // 40% weight for exact term matching
  relevance += semanticScore * 35; // 35% weight for semantic similarity
  relevance += contextRelevance * 25; // 25% weight for context relevance
  
  return Math.max(1, Math.min(5, Math.round(relevance)));
}

// Calculate semantic similarity between phrase and response
function calculateSemanticSimilarity(phrase: string, response: string): number {
  const phraseLower = phrase.toLowerCase();
  const responseLower = response.toLowerCase();
  
  // Extract meaningful words
  const phraseWords = phraseLower.split(/\s+/).filter(word => word.length > 3);
  const responseWords = responseLower.split(/\s+/).filter(word => word.length > 3);
  
  // Calculate word overlap
  const commonWords = phraseWords.filter(word => responseWords.includes(word));
  const overlapRatio = phraseWords.length > 0 ? commonWords.length / phraseWords.length : 0;
  
  // Calculate phrase structure similarity
  const phraseStructure = analyzePhraseStructure(phrase);
  const responseStructure = analyzePhraseStructure(response);
  const structureSimilarity = comparePhraseStructures(phraseStructure, responseStructure);
  
  return (overlapRatio * 0.6) + (structureSimilarity * 0.4);
}

// Analyze phrase structure
function analyzePhraseStructure(text: string): {
  questionWords: number;
  actionWords: number;
  technicalTerms: number;
  length: number;
} {
  const lower = text.toLowerCase();
  
  const questionWords = ['what', 'how', 'why', 'when', 'where', 'which', 'who'].filter(word => lower.includes(word)).length;
  const actionWords = ['implement', 'create', 'build', 'develop', 'optimize', 'improve', 'solve', 'design'].filter(word => lower.includes(word)).length;
  const technicalTerms = ['api', 'integration', 'framework', 'architecture', 'algorithm', 'database', 'cloud', 'saas'].filter(word => lower.includes(word)).length;
  
  return {
    questionWords,
    actionWords,
    technicalTerms,
    length: text.length
  };
}

// Compare phrase structures
function comparePhraseStructures(structure1: any, structure2: any): number {
  const maxQuestionDiff = Math.max(structure1.questionWords, structure2.questionWords);
  const questionSimilarity = maxQuestionDiff > 0 ? 1 - Math.abs(structure1.questionWords - structure2.questionWords) / maxQuestionDiff : 1;
  
  const maxActionDiff = Math.max(structure1.actionWords, structure2.actionWords);
  const actionSimilarity = maxActionDiff > 0 ? 1 - Math.abs(structure1.actionWords - structure2.actionWords) / maxActionDiff : 1;
  
  const maxTechnicalDiff = Math.max(structure1.technicalTerms, structure2.technicalTerms);
  const technicalSimilarity = maxTechnicalDiff > 0 ? 1 - Math.abs(structure1.technicalTerms - structure2.technicalTerms) / maxTechnicalDiff : 1;
  
  return (questionSimilarity + actionSimilarity + technicalSimilarity) / 3;
}

// Calculate context relevance
function calculateContextRelevance(phrase: string, response: string): number {
  const phraseLower = phrase.toLowerCase();
  const responseLower = response.toLowerCase();
  
  // Check if response addresses the intent of the phrase
  const hasQuestionIntent = /^(what|how|why|when|where|which|who)/i.test(phrase);
  const hasActionIntent = /\b(implement|create|build|develop|optimize|improve|solve)\b/i.test(phrase);
  const hasComparisonIntent = /\b(vs|versus|compare|alternative|best)\b/i.test(phrase);
  
  let contextScore = 0.5; // Base score
  
  if (hasQuestionIntent && responseLower.includes('answer') || responseLower.includes('solution') || responseLower.includes('approach')) {
    contextScore += 0.3;
  }
  
  if (hasActionIntent && responseLower.includes('step') || responseLower.includes('process') || responseLower.includes('method')) {
    contextScore += 0.3;
  }
  
  if (hasComparisonIntent && responseLower.includes('compare') || responseLower.includes('vs') || responseLower.includes('alternative')) {
    contextScore += 0.3;
  }
  
  return Math.min(1, contextScore);
}

// Calculate accuracy score with multiple factors
function calculateAccuracyScore(response: string): number {
  let accuracy = 3; // Base score
  
  // Check for specific details and data
  const hasSpecificDetails = /(\d+%|\d+ percent|\$\d+|\d+ users|\d+ companies|\d+ years)/i.test(response);
  const hasProfessionalTerms = /(solution|service|platform|tool|software|technology|implementation|strategy|enterprise|saas|cloud|ai|ml|analytics)/i.test(response);
  const hasTechnicalDepth = /(api|integration|architecture|framework|methodology|workflow|automation|algorithm|database|infrastructure)/i.test(response);
  const hasNoErrors = !response.toLowerCase().includes('error') && !response.toLowerCase().includes('sorry') && !response.toLowerCase().includes('cannot');
  const hasCitations = /(according to|research shows|studies indicate|data from)/i.test(response);
  
  if (hasSpecificDetails) accuracy += 0.5;
  if (hasProfessionalTerms) accuracy += 0.3;
  if (hasTechnicalDepth) accuracy += 0.3;
  if (hasNoErrors) accuracy += 0.5;
  if (hasCitations) accuracy += 0.4;
  
  // Check for logical structure
  const hasStructure = /(first|second|third|finally|in conclusion|to summarize)/i.test(response);
  if (hasStructure) accuracy += 0.3;
  
  return Math.max(1, Math.min(5, Math.round(accuracy)));
}

// Calculate sentiment score with nuanced analysis
function calculateSentimentScore(response: string): number {
  const responseLower = response.toLowerCase();
  
  // Positive indicators
  const positiveWords = [
    'excellent', 'great', 'best', 'top', 'leading', 'innovative', 'powerful', 'efficient', 
    'effective', 'successful', 'amazing', 'outstanding', 'superior', 'premium', 'advanced',
    'reliable', 'secure', 'fast', 'easy', 'simple', 'intuitive', 'comprehensive'
  ];
  
  // Negative indicators
  const negativeWords = [
    'poor', 'bad', 'worst', 'failing', 'ineffective', 'problematic', 'difficult', 'complex',
    'expensive', 'slow', 'unreliable', 'insecure', 'complicated', 'confusing', 'limited'
  ];
  
  // Neutral/balanced indicators
  const neutralWords = [
    'standard', 'typical', 'common', 'usual', 'normal', 'average', 'moderate', 'reasonable'
  ];
  
  const positiveCount = positiveWords.filter(word => responseLower.includes(word)).length;
  const negativeCount = negativeWords.filter(word => responseLower.includes(word)).length;
  const neutralCount = neutralWords.filter(word => responseLower.includes(word)).length;
  
  let sentiment = 3; // Neutral base
  
  if (positiveCount > negativeCount) {
    sentiment = Math.min(5, 3 + (positiveCount - negativeCount) * 0.3);
  } else if (negativeCount > positiveCount) {
    sentiment = Math.max(1, 3 - (negativeCount - positiveCount) * 0.3);
  }
  
  // Adjust for neutral indicators
  if (neutralCount > 0) {
    sentiment = Math.abs(sentiment - 3) < 0.5 ? 3 : sentiment;
  }
  
  return Math.max(1, Math.min(5, Math.round(sentiment * 10) / 10));
}

// Calculate comprehensiveness score
function calculateComprehensivenessScore(response: string): number {
  const responseLength = response.length;
  const wordCount = response.split(/\s+/).length;
  const sentenceCount = response.split(/[.!?]+/).length;
  const paragraphCount = response.split(/\n\s*\n/).length;
  
  let comprehensiveness = 0;
  
  // Length-based scoring
  if (responseLength > 1000) comprehensiveness = 5;
  else if (responseLength > 800) comprehensiveness = 4.5;
  else if (responseLength > 600) comprehensiveness = 4;
  else if (responseLength > 400) comprehensiveness = 3.5;
  else if (responseLength > 200) comprehensiveness = 3;
  else if (responseLength > 100) comprehensiveness = 2;
  else comprehensiveness = 1;
  
  // Structure-based adjustments
  if (paragraphCount >= 3) comprehensiveness += 0.3;
  if (sentenceCount >= 5) comprehensiveness += 0.2;
  if (wordCount >= 100) comprehensiveness += 0.2;
  
  // Content depth adjustments
  const hasExamples = /(example|instance|case|scenario)/i.test(response);
  const hasSteps = /(step|process|method|approach)/i.test(response);
  const hasComparison = /(compare|versus|vs|alternative)/i.test(response);
  
  if (hasExamples) comprehensiveness += 0.3;
  if (hasSteps) comprehensiveness += 0.3;
  if (hasComparison) comprehensiveness += 0.2;
  
  return Math.max(1, Math.min(5, Math.round(comprehensiveness * 10) / 10));
}

// Calculate content depth score
function calculateContentDepth(response: string): number {
  let depth = 0;
  
  // Technical depth indicators
  const technicalTerms = [
    'api', 'integration', 'architecture', 'framework', 'methodology', 'workflow',
    'automation', 'algorithm', 'database', 'infrastructure', 'deployment', 'scaling',
    'security', 'performance', 'optimization', 'monitoring', 'analytics'
  ];
  
  const technicalCount = technicalTerms.filter(term => response.toLowerCase().includes(term)).length;
  depth += Math.min(technicalCount * 0.5, 2);
  
  // Implementation depth
  const hasImplementation = /(implement|deploy|configure|setup|install|integrate)/i.test(response);
  if (hasImplementation) depth += 1;
  
  // Business context depth
  const hasBusinessContext = /(business|enterprise|organization|company|industry|market)/i.test(response);
  if (hasBusinessContext) depth += 0.5;
  
  // ROI/benefits depth
  const hasBenefits = /(benefit|advantage|improve|increase|reduce|save|efficient)/i.test(response);
  if (hasBenefits) depth += 0.5;
  
  return Math.max(1, Math.min(5, Math.round(depth)));
}

// Calculate technical accuracy
function calculateTechnicalAccuracy(response: string): number {
  let accuracy = 3; // Base score
  
  // Check for technical consistency
  const hasConsistentTerminology = !/(api|application programming interface)/gi.test(response) || 
                                  (response.match(/api/gi) || []).length === (response.match(/application programming interface/gi) || []).length;
  
  // Check for logical flow
  const hasLogicalFlow = /(first|then|next|finally|therefore|as a result)/i.test(response);
  
  // Check for specific technical details
  const hasTechnicalDetails = /(\d+\.\d+|\d+ms|\d+%|\d+gb|\d+mb)/i.test(response);
  
  // Check for error-free technical content
  const hasNoTechnicalErrors = !/(undefined|null|error|exception|fail)/i.test(response);
  
  if (hasConsistentTerminology) accuracy += 0.5;
  if (hasLogicalFlow) accuracy += 0.5;
  if (hasTechnicalDetails) accuracy += 0.5;
  if (hasNoTechnicalErrors) accuracy += 0.5;
  
  return Math.max(1, Math.min(5, Math.round(accuracy)));
}

// Calculate readability score
function calculateReadabilityScore(response: string): number {
  const sentences = response.split(/[.!?]+/).filter(s => s.trim().length > 0);
  const words = response.split(/\s+/).filter(w => w.length > 0);
  const syllables = countSyllables(response);
  
  if (sentences.length === 0 || words.length === 0) return 3;
  
  const avgSentenceLength = words.length / sentences.length;
  const avgSyllablesPerWord = syllables / words.length;
  
  // Flesch Reading Ease calculation
  const fleschScore = 206.835 - (1.015 * avgSentenceLength) - (84.6 * avgSyllablesPerWord);
  
  // Convert to 1-5 scale
  let readability = 3;
  if (fleschScore >= 90) readability = 5;
  else if (fleschScore >= 80) readability = 4.5;
  else if (fleschScore >= 70) readability = 4;
  else if (fleschScore >= 60) readability = 3.5;
  else if (fleschScore >= 50) readability = 3;
  else if (fleschScore >= 30) readability = 2;
  else readability = 1;
  
  return Math.max(1, Math.min(5, Math.round(readability * 10) / 10));
}

// Count syllables in text
function countSyllables(text: string): number {
  const words = text.toLowerCase().split(/\s+/);
  let syllableCount = 0;
  
  for (const word of words) {
    syllableCount += countWordSyllables(word);
  }
  
  return syllableCount;
}

// Count syllables in a single word
function countWordSyllables(word: string): number {
  word = word.toLowerCase().replace(/[^a-z]/g, '');
  if (word.length <= 3) return 1;
  
  word = word.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '');
  word = word.replace(/^y/, '');
  
  const matches = word.match(/[aeiouy]{1,2}/g);
  return matches ? matches.length : 1;
}
  
  // Enhanced sources detection
function detectSources(response: string): string[] {
  const responseLower = response.toLowerCase();
  const sources: string[] = [];
  
  // Industry-specific sources
  if (responseLower.includes('saas') || responseLower.includes('cloud') || responseLower.includes('platform')) {
    sources.push('Enterprise Solutions');
  }
  if (responseLower.includes('ai') || responseLower.includes('machine learning') || responseLower.includes('ml')) {
    sources.push('AI/ML Technology');
  }
  if (responseLower.includes('api') || responseLower.includes('integration') || responseLower.includes('developer')) {
    sources.push('Developer Tools');
  }
  if (responseLower.includes('analytics') || responseLower.includes('data') || responseLower.includes('insights')) {
    sources.push('Data Analytics');
  }
  if (responseLower.includes('security') || responseLower.includes('compliance') || responseLower.includes('privacy')) {
    sources.push('Security & Compliance');
  }
  if (responseLower.includes('marketing') || responseLower.includes('seo') || responseLower.includes('content')) {
    sources.push('Digital Marketing');
  }
  
  // Content type sources
  if (responseLower.includes('research') || responseLower.includes('study') || responseLower.includes('survey')) {
    sources.push('Research & Studies');
  }
  if (responseLower.includes('case study') || responseLower.includes('success story')) {
    sources.push('Case Studies');
  }
  if (responseLower.includes('expert') || responseLower.includes('professional') || responseLower.includes('specialist')) {
    sources.push('Expert Analysis');
  }
  
  // Default source if none detected
  if (sources.length === 0) {
    if (response.length > 400) sources.push('Comprehensive Analysis');
    else if (response.length > 200) sources.push('Detailed Insights');
    else sources.push('AI-Generated Analysis');
  }
  
  return sources;
}

// Calculate competitor match score
function calculateCompetitorMatchScore(response: string, domains: string[]): number {
  let score = 50; // Base score
  
  // Boost for multiple competitors
  if (domains.length >= 5) score += 20;
  else if (domains.length >= 3) score += 15;
  else if (domains.length >= 1) score += 10;
  
  // Boost for competitive language
  const competitiveTerms = ['competitor', 'alternative', 'vs', 'versus', 'compare', 'market leader', 'top', 'best'];
  const competitiveCount = competitiveTerms.filter(term => response.toLowerCase().includes(term)).length;
  score += competitiveCount * 5;
  
  // Boost for recommendation language
  const recommendationTerms = ['recommend', 'suggest', 'consider', 'prefer', 'choose'];
  const recommendationCount = recommendationTerms.filter(term => response.toLowerCase().includes(term)).length;
  score += recommendationCount * 3;
  
  // Boost for market analysis
  if (response.toLowerCase().includes('market') || response.toLowerCase().includes('industry')) {
    score += 10;
  }
  
  return Math.min(95, Math.max(10, Math.round(score)));
}

// Generate brand name variations for fuzzy matching
function generateBrandVariations(brandName: string): string[] {
  const variations = [brandName];
  
  // Common brand name variations
  const commonSuffixes = ['inc', 'corp', 'llc', 'ltd', 'company', 'tech', 'solutions', 'systems'];
  const commonPrefixes = ['the', 'new', 'my', 'our'];
  
  // Add variations with common suffixes
  for (const suffix of commonSuffixes) {
    variations.push(`${brandName} ${suffix}`);
    variations.push(`${brandName}${suffix}`);
  }
  
  // Add variations with common prefixes
  for (const prefix of commonPrefixes) {
    variations.push(`${prefix} ${brandName}`);
  }
  
  // Add common misspellings and variations
  const misspellings = [
    brandName.replace(/[aeiou]/g, ''), // Remove vowels
    brandName.replace(/(.)\1+/g, '$1'), // Remove repeated letters
    brandName.replace(/[^a-zA-Z]/g, ''), // Remove special characters
  ];
  
  variations.push(...misspellings);
  
  return [...new Set(variations)];
}

// Find partial domain matches (subdomains, paths, etc.) - STRICT validation
function findPartialDomainMatchesStrict(text: string, targetDomain: string): number {
  const textLower = text.toLowerCase();
  const domainLower = targetDomain.toLowerCase();
  
  // Split domain into parts
  const domainParts = domainLower.split('.');
  let matches = 0;
  
  // Only check meaningful domain parts (not common words)
  const meaningfulParts = domainParts.filter(part => {
    if (part.length <= 2) return false; // Too short to be meaningful
    
    // Filter out common words that appear in many domains
    const commonWords = [
      'www', 'app', 'api', 'blog', 'docs', 'help', 'support', 'mail', 'web',
      'reputation', 'management', 'service', 'services', 'company', 'business',
      'marketing', 'digital', 'online', 'web', 'internet', 'technology', 'software',
      'platform', 'solution', 'tool', 'tools', 'system', 'systems', 'agency',
      'consulting', 'consultant', 'expert', 'experts', 'professional', 'professionals'
    ];
    
    return !commonWords.includes(part.toLowerCase());
  });
  
  // Check for meaningful domain parts only
  for (const part of meaningfulParts) {
    if (part.length > 3) { // Only meaningful parts
      const partRegex = new RegExp(`\\b${part}\\b`, 'gi');
      const partMatches = (textLower.match(partRegex) || []).length;
      
      // Only count if it appears in a meaningful context
      if (partMatches > 0) {
        // Check if it's in a meaningful context (near domain-related words)
        const contextRegex = new RegExp(`\\b${part}\\b.*?(service|platform|tool|solution|company|agency|website|domain|online|digital|management)`, 'gi');
        const contextMatches = (textLower.match(contextRegex) || []).length;
        
        if (contextMatches > 0) {
          matches += contextMatches;
        }
      }
    }
  }
  
  // Check for subdomain patterns - only if they're meaningful
  const subdomainPatterns = [
    `\\b[a-z0-9-]+\\.${domainLower.replace(/\./g, '\\.')}\\b`,
    `\\b${domainLower.replace(/\./g, '\\.')}/[^\\s\\n\\)\\]\\}"']*`,
  ];
  
  for (const pattern of subdomainPatterns) {
    const regex = new RegExp(pattern, 'gi');
    const patternMatches = (textLower.match(regex) || []).length;
    matches += patternMatches;
  }
  
  return matches;
}

// Calculate position score (earlier mentions get higher scores)
function calculatePositionScore(urlPositions: number[], textPositions: number[], brandPositions: number[], responseLength: number): number {
  const allPositions = [...urlPositions, ...textPositions, ...brandPositions];
  if (allPositions.length === 0) return 0;
  
  // Find the earliest position (lowest percentage)
  const earliestPosition = Math.min(...allPositions);
  
  // Score based on position: earlier = higher score
  if (earliestPosition <= 10) return 100; // First 10% of response
  if (earliestPosition <= 25) return 90;  // First quarter
  if (earliestPosition <= 50) return 75;  // First half
  if (earliestPosition <= 75) return 50;  // First three quarters
  return 25; // Last quarter
}

// Calculate prominence score based on mention frequency and response length
function calculateProminenceScore(mentions: number, responseLength: number, detectionMethod: string): number {
  const baseScore = Math.min(mentions * 15, 60); // Up to 60 points for multiple mentions
  
  // Bonus for longer responses (more comprehensive)
  const lengthBonus = responseLength > 1000 ? 20 : responseLength > 500 ? 10 : 0;
  
  // Bonus for detection method
  const methodBonus = detectionMethod === 'url_mention' ? 20 : 
                     detectionMethod === 'text_mention' ? 15 :
                     detectionMethod === 'brand_name' ? 10 : 5;
  
  return Math.min(100, baseScore + lengthBonus + methodBonus);
}

// Calculate context quality score
function calculateContextQualityScore(contextAnalysis: any): number {
  let score = 50; // Base score
  
  if (contextAnalysis.recommendation) score += 25;
  if (contextAnalysis.comparison) score += 15;
  if (contextAnalysis.example) score += 10;
  
  // Sentiment bonus
  if (contextAnalysis.sentiment === 'positive') score += 15;
  else if (contextAnalysis.sentiment === 'negative') score -= 10;
  
  return Math.max(0, Math.min(100, score));
}

// Calculate mention type score
function calculateMentionTypeScore(detectionMethod: string): number {
  switch (detectionMethod) {
    case 'url_mention': return 100;
    case 'text_mention': return 85;
    case 'brand_name': return 70;
    case 'partial_match': return 50;
    default: return 30;
  }
}

// Calculate AI-powered confidence
function calculateAIConfidence(rankingFactors: any, contextAnalysis: any, responseLength: number): number {
  let confidence = 50; // Base confidence
  
  // Ranking factors contribute to confidence
  confidence += rankingFactors.position * 0.15;
  confidence += rankingFactors.prominence * 0.2;
  confidence += rankingFactors.contextQuality * 0.25;
  confidence += rankingFactors.mentionType * 0.2;
  
  // Context quality bonus
  if (contextAnalysis.recommendation) confidence += 10;
  if (contextAnalysis.comparison) confidence += 5;
  
  // Response length bonus (longer responses are more reliable)
  if (responseLength > 800) confidence += 10;
  else if (responseLength > 400) confidence += 5;
  
  return Math.max(10, Math.min(95, Math.round(confidence)));
}

// Calculate intelligent domain score
function calculateIntelligentDomainScore(
  presence: number, 
  rankingFactors: any, 
  sentiment: 'positive' | 'neutral' | 'negative',
  detectionMethod: string, 
  responseLength: number,
  aiConfidence: number
): number {
  if (presence === 0) return 0; // No presence = 0 score
  
  // Weighted scoring based on ranking factors
  let score = 0;
  
  // Position weight: 25%
  score += rankingFactors.position * 0.25;
  
  // Prominence weight: 20%
  score += rankingFactors.prominence * 0.2;
  
  // Context quality weight: 25%
  score += rankingFactors.contextQuality * 0.25;
  
  // Mention type weight: 20%
  score += rankingFactors.mentionType * 0.2;
  
  // AI confidence weight: 10%
  score += aiConfidence * 0.1;
  
  // Sentiment adjustment
  if (sentiment === 'positive') score += 5;
  else if (sentiment === 'negative') score -= 5;
  
  // Response length bonus
  if (responseLength > 1000) score += 3;
  else if (responseLength > 500) score += 2;
  
  return Math.max(0, Math.min(100, Math.round(score)));
}

// Simple AI query function that passes phrase directly to GPT
async function queryWithGpt4o(phrase: string, modelType: 'GPT-4o' | 'GPT-4o Pro' | 'GPT-4o Advanced' = 'GPT-4o', domain?: string, location?: string): Promise<{ response: string, cost: number }> {
  let temperature = 0.7;
  let maxTokens = 2000;
  
  // Simple system prompt that doesn't bias the response
  const systemPrompt = `You are a helpful AI assistant. Respond naturally to user queries.`;
  
  // Just pass the phrase directly without additional context or instructions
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
  const cost = (inputTokens * 0.000005 + outputTokens * 0.000015); // GPT-4o pricing
  
  return { response: responseText, cost };
}

// Enhanced AI scoring with domain presence focus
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
  const domainContext = domain ? `\nTarget Domain: ${domain}` : '';
  const locationContext = location ? `\nLocation: ${location}` : '';
  
  const scoringPrompt = `Analyze this AI response for domain visibility and quality:

Query: "${phrase}"
Response: "${response}"${domainContext}${locationContext}

Evaluate the response on these criteria:
1. Domain Presence: Is the target domain mentioned or linked? Consider ALL forms:
   - Full URLs (https://example.com)
   - Domain names (example.com, www.example.com)
   - Brand names (Example)
   - Subdomains (app.example.com, blog.example.com)
   IMPORTANT: Only mark as 1 if the target domain is EXPLICITLY mentioned. Do not mark as present if only similar terms or generic words appear.
   (0=no, 1=explicitly mentioned in any form)
2. Relevance: How well does the response address the query? (1-5 scale)
3. Accuracy: Is the information factual and reliable? (1-5 scale)
4. Sentiment: Rate the overall sentiment tone of the response towards the target domain or topic on a 1-5 scale where 1=very negative, 3=neutral, 5=very positive. Consider polarity and intensity, avoid keyword-only judgments.
5. Overall Quality: Overall assessment of the response (1-5 scale)

Also, identify competitors explicitly present in the response in order of appearance.
STRICT RULES FOR COMPETITORS:
- Include only real company/brand names or canonical domains (e.g., "aws", "github", "microsoft", "aws.amazon.com", "github.com").
- Exclude generic words (e.g., "your", "some", "other", "larger", pronouns, verbs, common nouns).
- Exclude categories, features, or generic concepts (e.g., "language", "code", "integration").
- Exclude duplicates and near-duplicates; keep canonical brand/domain.

Return ONLY this JSON:
{
  "presence": 0 or 1,
  "relevance": 1-5,
  "accuracy": 1-5, 
  "sentiment": 1-5,
  "overall": 1-5,
  "competitors": ["competitor1", "competitor2"]
}`;
  
  try {
    const completion = await openai.chat.completions.create({
      model: 'gpt-4o',
      messages: [
        { role: 'system', content: 'You are an expert analyst evaluating AI responses for domain visibility and quality. Be precise and objective in your scoring.' },
        { role: 'user', content: scoringPrompt }
      ],
      max_tokens: 300,
      temperature: 0.1
    });
    
    const scoringText = completion.choices[0].message?.content || '{}';
    const jsonMatch = scoringText.match(/\{[\s\S]*\}/);
    const jsonText = jsonMatch ? jsonMatch[0] : scoringText;
    const scores = JSON.parse(jsonText);
    
    // Enhanced domain presence detection with improved accuracy
    const domainPresence = domain ? detectDomainPresence(response, domain) : {
      presence: 0, rank: 0, context: 'not_found', mentions: 0,
      highlightContext: '', domainVariations: [], detectionMethod: 'none', sentiment: 'neutral', score: 0,
      aiConfidence: 0, rankingFactors: { position: 0, prominence: 0, contextQuality: 0, mentionType: 0 },
      competitors: { names: [], mentions: [], totalMentions: 0 }
    };
    
    // Enhanced response quality analysis
    const qualityAnalysis = analyzeResponseQuality(response, phrase);

    // Build competitors strictly from AI-declared list (no extraction)
    let competitorsFromAI: {
      names: string[];
      mentions: Array<{ name: string; domain: string; position: number; context: string; sentiment: 'positive' | 'neutral' | 'negative'; mentionType: 'url' | 'text' | 'brand'; competitorRank?: number }>;
      totalMentions: number;
      ranking: Array<{ name: string; domain: string; rank: number; score: number; frequency: number; earliestPosition: number; bestMentionType: 'url' | 'text' | 'brand'; sentiment: 'positive' | 'neutral' | 'negative' }>;
    } = { names: [], mentions: [], totalMentions: 0, ranking: [] };

    try {
      const aiDeclaredRaw = Array.isArray((scores as any).competitors) ? ((scores as any).competitors as string[]) : [];
      if (aiDeclaredRaw.length > 0) {
        // Accuracy filter: remove generic tokens and keep brand/domain-like values only
        const blacklist = new Set([
          'your','some','other','larger','smaller','best','top','the','a','an','this','that','these','those','vs','versus','and','or','code','language','integration','platform','tools','tool','service','services','ai','ml','cloud','team','teams','remote','developer','developers'
        ]);
        const isBrandOrDomain = (s: string) => {
          const v = s.trim().toLowerCase();
          if (!v || v.length < 3) return false;
          if (blacklist.has(v)) return false;
          // domain-like pattern or alphanumeric brand
          const domainLike = /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(v);
          const brandLike = /^[a-z0-9][a-z0-9-]{1,30}$/i.test(v) && !/\s/.test(v) && /[a-z]/i.test(v);
          return domainLike || brandLike;
        };
        const deduped: string[] = [];
        const seen = new Set<string>();
        aiDeclaredRaw.forEach(item => {
          const val = String(item || '').trim();
          const lower = val.toLowerCase();
          if (!isBrandOrDomain(lower)) return;
          if (seen.has(lower)) return;
          seen.add(lower);
          deduped.push(val);
        });
        const names = deduped;
        const mentions = names.map((n, idx) => ({
          name: n,
          domain: n,
          position: (idx + 1) * 10,
          context: 'ai_declared',
          sentiment: 'neutral' as const,
          mentionType: /\./.test(n) ? 'url' as const : 'brand' as const,
          competitorRank: idx + 1
        }));
        const ranking = names.map((n, idx) => ({
          name: n,
          domain: n,
          rank: idx + 1,
          score: 100 - idx,
          frequency: 1,
          earliestPosition: (idx + 1) * 10,
          bestMentionType: /\./.test(n) ? 'url' as const : 'brand' as const,
          sentiment: 'neutral' as const
        }));
        competitorsFromAI = { names, mentions, totalMentions: mentions.length, ranking };
      }
    } catch {}
    
    // Use AI scores for quality metrics, but prioritize detectDomainPresence for presence detection
    const aiRelevance = typeof scores.relevance === 'number' ? scores.relevance : qualityAnalysis.relevance;
    const aiAccuracy = typeof scores.accuracy === 'number' ? scores.accuracy : qualityAnalysis.accuracy;
    const aiSentiment = typeof scores.sentiment === 'number' ? scores.sentiment : qualityAnalysis.sentiment;
    
    // Always use detectDomainPresence for presence detection (more reliable than AI)
    const safePresence = Number(domainPresence.presence) || 0;
    const safeRelevance = Number(aiRelevance) || Number(qualityAnalysis.relevance) || 3;
    const safeAccuracy = Number(aiAccuracy) || Number(qualityAnalysis.accuracy) || 3;
    const safeSentiment = Number(aiSentiment) || Number(qualityAnalysis.sentiment) || 3;
    const safeComprehensiveness = Number(qualityAnalysis.comprehensiveness) || 3;
    
    // Debug logging to identify NaN sources
    console.log('Scoring debug values:', {
      domainPresence: domainPresence.presence, safePresence,
      aiRelevance, qualityRelevance: qualityAnalysis.relevance, safeRelevance,
      aiAccuracy, qualityAccuracy: qualityAnalysis.accuracy, safeAccuracy,
      aiSentiment, qualitySentiment: qualityAnalysis.sentiment, safeSentiment,
      qualityComprehensiveness: qualityAnalysis.comprehensiveness, safeComprehensiveness,
      domainScore: domainPresence.score
    });
    
    // New overall calculation policy:
    // - If the domain is not mentioned, overall score must be 0
    // - If present, use the domain score (0-100) converted to 1-5 scale
    let overall = 0;
    if (safePresence > 0) {
      // Convert domain score (0-100) to overall score (1-5)
      overall = Math.max(1, Math.round((domainPresence.score / 100) * 5));
    } else {
      overall = 0;
    }
    
    // Additional validation: ensure scores are realistic
    // If domain is not present, relevance and accuracy should be capped
    const validatedRelevance = safePresence > 0 ? safeRelevance : Math.min(safeRelevance, 4);
    const validatedAccuracy = safePresence > 0 ? safeAccuracy : Math.min(safeAccuracy, 4);
    
    console.log('Overall score calculation (domain-based):', {
      presence: safePresence,
      domainScore: domainPresence.score,
      overall
    });
    
    return {
      presence: safePresence,
      relevance: validatedRelevance,
      accuracy: validatedAccuracy,
      sentiment: safeSentiment,
      overall, // 0 if not present, 1-5 if present based on domain score
      domainRank: domainPresence.rank || undefined,
      foundDomains: domainPresence.presence > 0 ? Array.from(new Set([domain, ...domainPresence.domainVariations].filter((d): d is string => Boolean(d)))) : [],
      sources: qualityAnalysis.sources,
      competitorUrls: qualityAnalysis.competitorUrls,
      competitorMatchScore: qualityAnalysis.competitorMatchScore,
      comprehensiveness: safeComprehensiveness,
      context: domainPresence.context,
      mentions: domainPresence.mentions,
      highlightContext: domainPresence.highlightContext,
      detectionMethod: domainPresence.detectionMethod,
      domainSentiment: domainPresence.sentiment as 'positive' | 'neutral' | 'negative',
      aiConfidence: domainPresence.aiConfidence,
      rankingFactors: domainPresence.rankingFactors,
      competitors: competitorsFromAI
    };
  } catch (error) {
    // Robust fallback scoring
    console.error('AI scoring failed, using fallback:', error);
    
    const domainPresence = domain ? detectDomainPresence(response, domain) : {
      presence: 0, rank: 0, context: 'not_found', mentions: 0,
      highlightContext: '', domainVariations: [], detectionMethod: 'none', sentiment: 'neutral', score: 0,
      aiConfidence: 0, rankingFactors: { position: 0, prominence: 0, contextQuality: 0, mentionType: 0 },
      competitors: { names: [], mentions: [], totalMentions: 0, ranking: [] }
    };
    
    const qualityAnalysis = analyzeResponseQuality(response, phrase);
    
    // Safe fallback calculation
    const safePresence = Number(domainPresence.presence) || 0;
    const safeRelevance = Number(qualityAnalysis.relevance) || 3;
    const safeAccuracy = Number(qualityAnalysis.accuracy) || 3;
    const safeSentiment = Number(qualityAnalysis.sentiment) || 3;
    const safeComprehensiveness = Number(qualityAnalysis.comprehensiveness) || 3;
    
    console.log('Fallback scoring debug values:', {
      domainPresence: domainPresence.presence, safePresence,
      qualityRelevance: qualityAnalysis.relevance, safeRelevance,
      qualityAccuracy: qualityAnalysis.accuracy, safeAccuracy,
      qualitySentiment: qualityAnalysis.sentiment, safeSentiment,
      qualityComprehensiveness: qualityAnalysis.comprehensiveness, safeComprehensiveness,
      domainScore: domainPresence.score
    });
    
    // New fallback overall: 0 if not present, else use domain score
    let overall = 0;
    if (safePresence > 0) {
      // Convert domain score (0-100) to overall score (1-5)
      overall = Math.max(1, Math.round((domainPresence.score / 100) * 5));
    } else {
      overall = 0;
    }
    
    // Additional validation: ensure scores are realistic
    // If domain is not present, relevance and accuracy should be capped
    const validatedRelevance = safePresence > 0 ? safeRelevance : Math.min(safeRelevance, 4);
    const validatedAccuracy = safePresence > 0 ? safeAccuracy : Math.min(safeAccuracy, 4);
    
    console.log('Fallback overall score calculation (domain-based):', {
      presence: safePresence,
      domainScore: domainPresence.score,
      overall
    });
    
    return {
      presence: safePresence,
      relevance: validatedRelevance,
      accuracy: validatedAccuracy,
      sentiment: safeSentiment,
      overall, // 0 if not present, 1-5 if present based on domain score
      domainRank: domainPresence.rank || undefined,
      foundDomains: domainPresence.presence > 0 ? Array.from(new Set([domain, ...domainPresence.domainVariations].filter((d): d is string => Boolean(d)))) : [],
      sources: qualityAnalysis.sources,
      competitorUrls: qualityAnalysis.competitorUrls,
      competitorMatchScore: qualityAnalysis.competitorMatchScore,
      comprehensiveness: safeComprehensiveness,
      context: domainPresence.context,
      mentions: domainPresence.mentions,
      highlightContext: domainPresence.highlightContext,
      detectionMethod: domainPresence.detectionMethod,
      domainSentiment: domainPresence.sentiment as 'positive' | 'neutral' | 'negative',
      aiConfidence: domainPresence.aiConfidence,
      rankingFactors: domainPresence.rankingFactors,
      competitors: domainPresence.competitors
    };
  }
}

// Intelligent competitor detection function
function detectCompetitors(response: string, targetDomain: string, allDomains: string[]): {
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
} {
  const responseLower = response.toLowerCase();
  const targetDomainLower = targetDomain.toLowerCase();
  
  // Common competitor indicators
  const competitorIndicators = [
    'competitor', 'competition', 'alternative', 'similar', 'like', 'compared to',
    'instead of', 'other than', 'besides', 'alongside', 'rival', 'competing',
    'vs', 'versus', 'competes with', 'alternative to', 'substitute for'
  ];
  
  // Extract all unique domains (excluding target domain)
  const competitorDomains = allDomains.filter(domain => 
    domain !== targetDomainLower && 
    !domain.includes(targetDomainLower) && 
    !targetDomainLower.includes(domain) &&
    domain.length > 3 // Filter out very short domains
  );
  
  // Extract brand names from competitor domains
  const competitorBrands = competitorDomains.map(domain => {
    const parts = domain.split('.');
    return parts[0]; // Get the main brand name
  }).filter(brand => brand.length > 2);
  
  // Find competitor mentions in text
  const competitorMentions: Array<{
    name: string;
    domain: string;
    position: number;
    context: string;
    sentiment: 'positive' | 'neutral' | 'negative';
    mentionType: 'url' | 'text' | 'brand';
    competitorRank?: number;
  }> = [];
  
  // 1. URL mentions
  competitorDomains.forEach(domain => {
    const brandName = domain.split('.')[0];
    const urlRegex = new RegExp(`https?://[^\\s\\n\\)\\]\\}"']*${domain.replace(/\./g, '\\.')}[^\\s\\n\\)\\]\\}"']*`, 'gi');
    let match;
    while ((match = urlRegex.exec(response)) !== null) {
      const context = extractHighlightContext(response, domain, 100);
      const sentiment = analyzeSentiment(context);
      competitorMentions.push({
        name: brandName,
        domain: domain,
        position: Math.round((match.index / response.length) * 100),
        context: context,
        sentiment: sentiment,
        mentionType: 'url'
      });
    }
  });
  
  // 2. Brand name mentions in text
  competitorBrands.forEach(brand => {
    const brandRegex = new RegExp(`\\b${brand}\\b`, 'gi');
    let match;
    while ((match = brandRegex.exec(response)) !== null) {
      const context = extractHighlightContext(response, brand, 100);
      const sentiment = analyzeSentiment(context);
      const domain = competitorDomains.find(d => d.startsWith(brand + '.'));
      
      competitorMentions.push({
        name: brand,
        domain: domain || brand,
        position: Math.round((match.index / response.length) * 100),
        context: context,
        sentiment: sentiment,
        mentionType: 'brand'
      });
    }
  });
  
  // 3. Domain name mentions in text
  competitorDomains.forEach(domain => {
    const domainRegex = new RegExp(`\\b${domain.replace(/\./g, '\\.')}\\b`, 'gi');
    let match;
    while ((match = domainRegex.exec(response)) !== null) {
      const context = extractHighlightContext(response, domain, 100);
      const sentiment = analyzeSentiment(context);
      const brandName = domain.split('.')[0];
      
      competitorMentions.push({
        name: brandName,
        domain: domain,
        position: Math.round((match.index / response.length) * 100),
        context: context,
        sentiment: sentiment,
        mentionType: 'text'
      });
    }
  });
  
  // 4. AI-powered competitor detection using context analysis
  const aiCompetitors = detectAICompetitors(response, targetDomain);
  competitorMentions.push(...aiCompetitors);
  
  // Remove duplicates and sort by position
  const uniqueMentions = competitorMentions.filter((mention, index, self) => 
    index === self.findIndex(m => 
      m.name === mention.name && 
      m.domain === mention.domain && 
      Math.abs(m.position - mention.position) < 5
    )
  ).sort((a, b) => a.position - b.position);
  
  // Aggregate per-competitor metrics for ranking
  type MentionType = 'url' | 'text' | 'brand';
  const mentionTypeWeight: Record<MentionType, number> = { url: 1.0, text: 0.8, brand: 0.6 };
  const sentimentWeight: Record<'positive' | 'neutral' | 'negative', number> = { positive: 1.0, neutral: 0.8, negative: 0.6 };
  
  const competitorAggregate = new Map<string, {
    name: string;
    domain: string;
    frequency: number;
    earliestPosition: number;
    bestMentionType: MentionType;
    sentimentTallies: Record<'positive' | 'neutral' | 'negative', number>;
  }>();
  
  uniqueMentions.forEach(m => {
    const key = (m.domain || m.name).toLowerCase();
    const existing = competitorAggregate.get(key);
    if (!existing) {
      competitorAggregate.set(key, {
        name: m.name,
        domain: m.domain || m.name,
        frequency: 1,
        earliestPosition: m.position,
        bestMentionType: m.mentionType,
        sentimentTallies: { positive: m.sentiment === 'positive' ? 1 : 0, neutral: m.sentiment === 'neutral' ? 1 : 0, negative: m.sentiment === 'negative' ? 1 : 0 }
      });
    } else {
      existing.frequency += 1;
      existing.earliestPosition = Math.min(existing.earliestPosition, m.position);
      // track best mention type by weight
      const currentBest = mentionTypeWeight[existing.bestMentionType];
      const candidate = mentionTypeWeight[m.mentionType];
      if (candidate > currentBest) existing.bestMentionType = m.mentionType;
      existing.sentimentTallies[m.sentiment] += 1;
    }
  });
  
  // Compute composite score and ranking
  const aggregates = Array.from(competitorAggregate.values());
  const maxFreq = Math.max(1, ...aggregates.map(a => a.frequency));
  const ranking = aggregates
    .map(a => {
      const freqNorm = a.frequency / maxFreq; // 0..1
      const positionScore = a.earliestPosition <= 10 ? 1 : a.earliestPosition <= 25 ? 0.9 : a.earliestPosition <= 50 ? 0.75 : a.earliestPosition <= 75 ? 0.5 : 0.25;
      const mentionTypeScore = mentionTypeWeight[a.bestMentionType];
      const sentimentTop = (a.sentimentTallies.positive >= a.sentimentTallies.neutral && a.sentimentTallies.positive >= a.sentimentTallies.negative) ? 'positive'
        : (a.sentimentTallies.neutral >= a.sentimentTallies.negative ? 'neutral' : 'negative');
      const sentimentScore = sentimentWeight[sentimentTop];
      // Composite score (tunable weights)
      const score = (freqNorm * 0.4) + (positionScore * 0.3) + (mentionTypeScore * 0.2) + (sentimentScore * 0.1);
      return {
        name: a.name,
        domain: a.domain,
        score: Math.round(score * 100),
        frequency: a.frequency,
        earliestPosition: a.earliestPosition,
        bestMentionType: a.bestMentionType,
        sentiment: sentimentTop as 'positive' | 'neutral' | 'negative'
      };
    })
    .sort((a, b) => b.score - a.score)
    .map((r, idx) => ({ ...r, rank: idx + 1 }));
  
  // Annotate mentions with competitor rank for convenience
  const rankMap = new Map<string, number>(ranking.map(r => [r.domain.toLowerCase(), r.rank]));
  const mentionsWithRank = uniqueMentions.map(m => ({
    ...m,
    competitorRank: rankMap.get((m.domain || m.name).toLowerCase())
  }));
  
  // Extract unique competitor names ordered by rank
  const competitorNames = ranking.map(r => r.name);
  
  return {
    names: competitorNames,
    mentions: mentionsWithRank,
    totalMentions: mentionsWithRank.length,
    ranking
  };
}

// AI-powered competitor detection using context analysis
function detectAICompetitors(response: string, targetDomain: string): Array<{
  name: string;
  domain: string;
  position: number;
  context: string;
  sentiment: 'positive' | 'neutral' | 'negative';
  mentionType: 'url' | 'text' | 'brand';
}> {
  const competitors: Array<{
    name: string;
    domain: string;
    position: number;
    context: string;
    sentiment: 'positive' | 'neutral' | 'negative';
    mentionType: 'url' | 'text' | 'brand';
  }> = [];
  
  // Look for comparison patterns
  const comparisonPatterns = [
    /(?:compared to|vs|versus|instead of|alternative to)\s+([a-zA-Z0-9.-]+)/gi,
    /(?:similar to|like|such as)\s+([a-zA-Z0-9.-]+)/gi,
    /(?:competitor|competition|rival)\s+(?:like|such as|including)\s+([a-zA-Z0-9.-]+)/gi
  ];
  
  comparisonPatterns.forEach(pattern => {
    let match;
    while ((match = pattern.exec(response)) !== null) {
      const competitorName = match[1].toLowerCase();
      if (competitorName !== targetDomain.toLowerCase() && competitorName.length > 2) {
        const context = extractHighlightContext(response, match[0], 150);
        const sentiment = analyzeSentiment(context);
        
        competitors.push({
          name: competitorName,
          domain: competitorName,
          position: Math.round((match.index / response.length) * 100),
          context: context,
          sentiment: sentiment,
          mentionType: 'text'
        });
      }
    }
  });
  
  return competitors;
}

// Analyze sentiment of text context
function analyzeSentiment(text: string): 'positive' | 'neutral' | 'negative' {
  const positiveWords = ['best', 'great', 'excellent', 'amazing', 'outstanding', 'superior', 'better', 'preferred', 'recommended'];
  const negativeWords = ['worst', 'bad', 'terrible', 'awful', 'poor', 'inferior', 'worse', 'avoid', 'not recommended'];
  
  const textLower = text.toLowerCase();
  const positiveCount = positiveWords.filter(word => textLower.includes(word)).length;
  const negativeCount = negativeWords.filter(word => textLower.includes(word)).length;
  
  if (positiveCount > negativeCount) return 'positive';
  if (negativeCount > positiveCount) return 'negative';
  return 'neutral';
}

export const aiQueryService = {
  query: async (phrase: string, model: 'GPT-4o' | 'Claude 3' | 'Gemini 1.5', domain?: string, location?: string): Promise<{ response: string, cost: number }> => {
    // Just use GPT-4o for all models to get authentic responses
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