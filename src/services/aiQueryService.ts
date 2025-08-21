import OpenAI from 'openai';

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
if (!OPENAI_API_KEY) throw new Error('OPENAI_API_KEY not set in environment variables');
const openai = new OpenAI({ apiKey: OPENAI_API_KEY });

// Enhanced domain presence detection with multiple detection methods
function detectDomainPresence(response: string, targetDomain: string): {
  presence: number;
  rank: number;
  context: string;
  confidence: number;
  mentions: number;
  highlightContext: string;
  domainVariations: string[];
  detectionMethod: string;
} {
  const cleanTarget = targetDomain.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '');
  const responseLower = response.toLowerCase();
  
  // Extract all URLs and domains with better regex
  const urlRegex = /https?:\/\/[^\s\n)\]}"']+/g;
  const urls = response.match(urlRegex) || [];
  const domains = urls.map(url => {
    try {
      return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
    } catch {
      return '';
    }
  }).filter(domain => domain.length > 0);
  
  // Generate domain variations for better matching
  const domainVariations = generateDomainVariations(cleanTarget);
  
  // Multi-method domain detection - treat both URL and text mentions equally
  let presence = 0;
  let rank = 0;
  let mentions = 0;
  let context = 'not_found';
  let highlightContext = '';
  let detectionMethod = 'none';
  
  // Method 1: Check for URL mentions
  let urlMentions = 0;
  for (let i = 0; i < domains.length; i++) {
    const domain = domains[i];
    if (domainVariations.some(variation => domain === variation || domain.endsWith('.' + variation) || variation.endsWith('.' + domain))) {
      urlMentions++;
      if (rank === 0) rank = i + 1; // Keep first occurrence rank
    }
  }
  
  // Method 2: Check for text mentions
  const textMatches = findDomainInText(response, domainVariations);
  const textMentions = textMatches.length;
  
  // Method 3: Check for brand name mentions
  const brandName = extractBrandName(cleanTarget);
  const brandMentions = brandName && responseLower.includes(brandName.toLowerCase()) 
    ? (responseLower.match(new RegExp(brandName.toLowerCase(), 'g')) || []).length 
    : 0;
  
  // Combine all mentions and set presence to 1 if any type of mention is found
  mentions = urlMentions + textMentions + brandMentions;
  
  if (mentions > 0) {
    presence = 1; // Treat all mentions equally as "mentioned"
    
    // Determine detection method and context
    if (urlMentions > 0) {
      detectionMethod = 'url_mention';
      context = 'url_mention';
      // Use first URL match for highlight context
      for (let i = 0; i < domains.length; i++) {
        const domain = domains[i];
        if (domainVariations.some(variation => domain === variation || domain.endsWith('.' + variation) || variation.endsWith('.' + domain))) {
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
    }
    
    // Enhanced context analysis
    const enhancedContext = analyzeContextQuality(response, cleanTarget, highlightContext);
    context = enhancedContext.context;
  }
  
  // Sophisticated confidence calculation
  let confidence = calculateDetectionConfidence(presence, rank, mentions, context, detectionMethod, response.length);
  
  return { 
    presence, 
    rank, 
    context, 
    confidence, 
    mentions, 
    highlightContext, 
    domainVariations, 
    detectionMethod 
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

// Sophisticated confidence calculation
function calculateDetectionConfidence(
  presence: number, 
  rank: number, 
  mentions: number, 
  context: string, 
  detectionMethod: string, 
  responseLength: number
): number {
  let confidence = 0;
  
  // Base confidence by detection method - treat URL and text mentions equally
  switch (detectionMethod) {
    case 'url_mention':
      confidence = 75;
      break;
    case 'text_mention':
      confidence = 75;
      break;
    case 'brand_name':
      confidence = 60;
      break;
    default:
      confidence = 10;
  }
  
  // Adjust for presence level - all mentions are treated equally
  if (presence > 0) {
    confidence += 15; // Higher boost since all mentions are equal
  }
  
  // Adjust for ranking (if URL found)
  if (rank > 0) {
    if (rank <= 1) confidence += 10;
    else if (rank <= 3) confidence += 5;
    else if (rank <= 5) confidence += 2;
    else confidence -= 5;
  }
  
  // Adjust for multiple mentions
  if (mentions > 1) {
    confidence += Math.min(mentions * 3, 15);
  }
  
  // Adjust for context quality
  switch (context) {
    case 'recommendation':
      confidence += 15;
      break;
    case 'comparison':
      confidence += 8;
      break;
    case 'example':
      confidence += 5;
      break;
    case 'url_mention':
      confidence += 8;
      break;
    case 'text_mention':
      confidence += 8;
      break;
  }
  
  // Adjust for response length (longer responses are more reliable)
  if (responseLength > 800) confidence += 5;
  else if (responseLength > 400) confidence += 3;
  else if (responseLength < 100) confidence -= 10;
  
  return Math.max(10, Math.min(95, Math.round(confidence)));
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

// Enhanced AI scoring with better prompts and analysis
async function scoreResponseWithAI(phrase: string, response: string, model: string, domain?: string, location?: string): Promise<{ 
  presence: number; 
  relevance: number; 
  accuracy: number; 
  sentiment: number; 
  overall: number; 
  domainRank?: number; 
  foundDomains?: string[];
  confidence: number;
  sources: string[];
  competitorUrls: string[];
  competitorMatchScore: number;
  comprehensiveness: number;
  context: string;
  mentions: number;
  highlightContext: string;
  detectionMethod: string;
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
   (0=no, 1=mentioned in any form)
2. Relevance: How well does the response address the query? (1-5 scale)
3. Accuracy: Is the information factual and reliable? (1-5 scale)
4. Sentiment: Rate the overall sentiment tone of the response towards the target domain or topic on a 1-5 scale where 1=very negative, 3=neutral, 5=very positive. Consider polarity and intensity, avoid keyword-only judgments.
5. Overall Quality: Overall assessment of the response (1-5 scale)

Return ONLY this JSON:
{
  "presence": 0 or 1,
  "relevance": 1-5,
  "accuracy": 1-5, 
  "sentiment": 1-5,
  "overall": 1-5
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
      presence: 0, rank: 0, context: 'not_found', confidence: 15, mentions: 0,
      highlightContext: '', domainVariations: [], detectionMethod: 'none'
    };
    
    // Enhanced response quality analysis
    const qualityAnalysis = analyzeResponseQuality(response, phrase);
    
    // Use AI scores if available, otherwise use fallback analysis
    const aiPresence = typeof scores.presence === 'number' ? scores.presence : domainPresence.presence;
    const aiRelevance = typeof scores.relevance === 'number' ? scores.relevance : qualityAnalysis.relevance;
    const aiAccuracy = typeof scores.accuracy === 'number' ? scores.accuracy : qualityAnalysis.accuracy;
    const aiSentiment = typeof scores.sentiment === 'number' ? scores.sentiment : qualityAnalysis.sentiment;
    const aiOverall = typeof scores.overall === 'number' ? scores.overall : 0;
    
    // Calculate overall score with proper weighting and safety checks
    const presenceWeight = 0.3;
    const relevanceWeight = 0.25;
    const accuracyWeight = 0.2;
    const sentimentWeight = 0.15;
    const comprehensivenessWeight = 0.1;
    
    // Ensure all values are numbers and have fallbacks
    const safePresence = Number(aiPresence) || Number(domainPresence.presence) || 0;
    const safeRelevance = Number(aiRelevance) || Number(qualityAnalysis.relevance) || 3;
    const safeAccuracy = Number(aiAccuracy) || Number(qualityAnalysis.accuracy) || 3;
    const safeSentiment = Number(aiSentiment) || Number(qualityAnalysis.sentiment) || 3;
    const safeComprehensiveness = Number(qualityAnalysis.comprehensiveness) || 3;
    
    // Debug logging to identify NaN sources
    console.log('Scoring debug values:', {
      aiPresence, domainPresence: domainPresence.presence, safePresence,
      aiRelevance, qualityRelevance: qualityAnalysis.relevance, safeRelevance,
      aiAccuracy, qualityAccuracy: qualityAnalysis.accuracy, safeAccuracy,
      aiSentiment, qualitySentiment: qualityAnalysis.sentiment, safeSentiment,
      qualityComprehensiveness: qualityAnalysis.comprehensiveness, safeComprehensiveness
    });
    
    // New overall calculation policy:
    // - If the domain is not mentioned, overall score must be 0
    // - If present, compute overall with strong rank-based weighting plus other metrics
    let overall = 0;
    if (safePresence > 0) {
      const rank = domainPresence.rank || 0;
      let rankScore = 0.6; // default if rank unknown
      if (rank > 0) {
        if (rank === 1) rankScore = 1.0;
        else if (rank <= 3) rankScore = 0.85;
        else if (rank <= 5) rankScore = 0.7;
        else rankScore = 0.5;
      }
      const relevanceNorm = Math.min(1, Math.max(0, safeRelevance / 5));
      const accuracyNorm = Math.min(1, Math.max(0, safeAccuracy / 5));
      const sentimentNorm = Math.min(1, Math.max(0, safeSentiment / 5));
      const comprehensiveNorm = Math.min(1, Math.max(0, safeComprehensiveness / 5));

      // Rank-driven blend (percent), then convert to 1-5
      const overallPercent = (rankScore * 40) + (relevanceNorm * 25) + (accuracyNorm * 15) + (sentimentNorm * 10) + (comprehensiveNorm * 10);
      overall = Math.round((overallPercent / 100) * 5);
    } else {
      overall = 0;
    }
    
    console.log('Overall score calculation (rank-weighted):', {
      presence: safePresence,
      rank: domainPresence.rank,
      overall
    });
    
    // Realistic confidence calculation based on actual analysis quality
    let finalConfidence = 25; // Base confidence for any analysis
    
    // Boost confidence based on domain presence
    if (safePresence > 0) {
      finalConfidence += 30; // High confidence when domain is linked or mentioned
    }
    
    // Boost confidence based on response quality
    if (safeRelevance >= 4) finalConfidence += 10;
    if (safeAccuracy >= 4) finalConfidence += 10;
    if (safeComprehensiveness >= 4) finalConfidence += 5;
    
    // Boost confidence based on content richness
    if (qualityAnalysis.sources.length > 2) finalConfidence += 5;
    if (qualityAnalysis.competitorUrls.length > 0) finalConfidence += 5;
    if (response.length > 400) finalConfidence += 5;
    
    // Reduce confidence for poor quality responses
    if (safeRelevance <= 2) finalConfidence -= 10;
    if (safeAccuracy <= 2) finalConfidence -= 10;
    if (response.length < 100) finalConfidence -= 10;
    
    finalConfidence = Math.max(10, Math.min(95, Math.round(finalConfidence)));
    
    return {
      presence: safePresence,
      relevance: safeRelevance,
      accuracy: safeAccuracy,
      sentiment: safeSentiment,
      overall, // allow 0 when not present
      domainRank: domainPresence.rank || undefined,
      foundDomains: domainPresence.presence > 0 ? Array.from(new Set([domain, ...domainPresence.domainVariations].filter((d): d is string => Boolean(d)))) : [],
      confidence: finalConfidence,
      sources: qualityAnalysis.sources,
      competitorUrls: qualityAnalysis.competitorUrls,
      competitorMatchScore: qualityAnalysis.competitorMatchScore,
      comprehensiveness: safeComprehensiveness,
      context: domainPresence.context,
      mentions: domainPresence.mentions,
      highlightContext: domainPresence.highlightContext,
      detectionMethod: domainPresence.detectionMethod
    };
  } catch (error) {
    // Robust fallback scoring
    console.error('AI scoring failed, using fallback:', error);
    
    const domainPresence = domain ? detectDomainPresence(response, domain) : {
      presence: 0, rank: 0, context: 'not_found', confidence: 15, mentions: 0,
      highlightContext: '', domainVariations: [], detectionMethod: 'none'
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
      qualityComprehensiveness: qualityAnalysis.comprehensiveness, safeComprehensiveness
    });
    
    // New fallback overall: 0 if not present, else rank-weighted blend
    let overall = 0;
    if (safePresence > 0) {
      const rank = domainPresence.rank || 0;
      let rankScore = 0.6;
      if (rank > 0) {
        if (rank === 1) rankScore = 1.0;
        else if (rank <= 3) rankScore = 0.85;
        else if (rank <= 5) rankScore = 0.7;
        else rankScore = 0.5;
      }
      const relevanceNorm = Math.min(1, Math.max(0, safeRelevance / 5));
      const accuracyNorm = Math.min(1, Math.max(0, safeAccuracy / 5));
      const sentimentNorm = Math.min(1, Math.max(0, safeSentiment / 5));
      const comprehensiveNorm = Math.min(1, Math.max(0, safeComprehensiveness / 5));
      const overallPercent = (rankScore * 40) + (relevanceNorm * 25) + (accuracyNorm * 15) + (sentimentNorm * 10) + (comprehensiveNorm * 10);
      overall = Math.round((overallPercent / 100) * 5);
    } else {
      overall = 0;
    }
    
    console.log('Fallback overall score calculation (rank-weighted):', {
      presenceComponent: safePresence,
      rank: domainPresence.rank,
      overall
    });
    
    // Fallback confidence calculation
    let fallbackConfidence = 20; // Lower base confidence for fallback
    if (safePresence > 0) fallbackConfidence += 25;
    if (safeRelevance >= 4) fallbackConfidence += 8;
    if (safeAccuracy >= 4) fallbackConfidence += 8;
    if (response.length > 300) fallbackConfidence += 5;
    
    fallbackConfidence = Math.max(10, Math.min(85, Math.round(fallbackConfidence)));
    
    return {
      presence: safePresence,
      relevance: safeRelevance,
      accuracy: safeAccuracy,
      sentiment: safeSentiment,
      overall, // allow 0 when not present
      domainRank: domainPresence.rank || undefined,
      foundDomains: domainPresence.presence > 0 ? Array.from(new Set([domain, ...domainPresence.domainVariations].filter((d): d is string => Boolean(d)))) : [],
      confidence: fallbackConfidence,
      sources: qualityAnalysis.sources,
      competitorUrls: qualityAnalysis.competitorUrls,
      competitorMatchScore: qualityAnalysis.competitorMatchScore,
      comprehensiveness: safeComprehensiveness,
      context: domainPresence.context,
      mentions: domainPresence.mentions,
      highlightContext: domainPresence.highlightContext,
      detectionMethod: domainPresence.detectionMethod
    };
  }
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
    confidence: number;
    sources: string[];
    competitorUrls: string[];
    competitorMatchScore: number;
    comprehensiveness: number;
    context: string;
    mentions: number;
    highlightContext: string;
    detectionMethod: string;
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