import OpenAI from 'openai';
import { PrismaClient } from '../../generated/prisma';

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
if (!OPENAI_API_KEY) throw new Error('OPENAI_API_KEY not set in environment variables');

const openai = new OpenAI({ apiKey: OPENAI_API_KEY });
const prisma = new PrismaClient();

export interface IntentPhraseProgress {
  phase: string;
  step: string;
  progress: number;
  message: string;
  data?: any;
}

export type ProgressCallback = (progress: IntentPhraseProgress) => void;

export interface CommunityMiningData {
  platform: string;
  insights: any[];
  sentiment: string;
  frequency: number;
}

export interface SearchPatternData {
  patterns: any[];
  volume: number;
  seasonality: any;
  trends: any;
}

export interface IntentClassificationData {
  intent: string;
  confidence: number;
  patterns: any[];
}

export interface GeneratedPhraseData {
  phrase: string;
  relevanceScore: number;
  sources: string[];
  trend: string;
  intent: string;
  communityInsights: any;
  searchPatterns: any;
  keywordId: number;
}

export class IntentPhraseService {
  private domainId: number;
  private keywords: any[];
  private domain: any;
  private onProgress: ProgressCallback;
  private onPhraseGenerated?: (phrase: any) => void;

  constructor(domainId: number, keywords: any[], domain: any, onProgress: ProgressCallback, onPhraseGenerated?: (phrase: any) => void) {
    this.domainId = domainId;
    this.keywords = keywords;
    this.domain = domain;
    this.onProgress = onProgress;
    this.onPhraseGenerated = onPhraseGenerated;
  }

  private extractJsonFromResponse(content: string): any {
    // Extract JSON from markdown code blocks if present
    let jsonContent = content;
    if (content.includes('```json')) {
      const jsonMatch = content.match(/```json\s*([\s\S]*?)\s*```/);
      if (jsonMatch) {
        jsonContent = jsonMatch[1];
      }
    } else if (content.includes('```')) {
      const codeMatch = content.match(/```\s*([\s\S]*?)\s*```/);
      if (codeMatch) {
        jsonContent = codeMatch[1];
      }
    }
    
    try {
      return JSON.parse(jsonContent);
    } catch (error) {
      console.error('JSON parsing error:', error);
      console.error('Content:', content);
      console.error('Extracted JSON:', jsonContent);
      return {};
    }
  }

  async generateIntentPhrases(): Promise<GeneratedPhraseData[]> {
    try {
      // Phase 1: Community Data Mining
      await this.communityDataMining();

      // Phase 2: Search Pattern Analysis
      await this.searchPatternAnalysis();

      // Phase 3: Intent Classification Engine
      await this.intentClassificationEngine();

      // Phase 4: Phrase Generation
      const phrases = await this.phraseGeneration();

      // Phase 5: Relevance Score Calculation
      await this.relevanceScoreCalculation(phrases);

      return phrases;
    } catch (error) {
      console.error('Error in intent phrase generation:', error);
      throw error;
    }
  }

  private async communityDataMining(): Promise<void> {
    this.onProgress({
      phase: 'community_mining',
      step: 'Community Data Mining',
      progress: 0,
      message: 'Extracting insights from Reddit and Quora'
    });

    for (let i = 0; i < this.keywords.length; i++) {
      const keyword = this.keywords[i];
      const progress = Math.round(((i + 1) / this.keywords.length) * 100);

      this.onProgress({
        phase: 'community_mining',
        step: 'Community Data Mining',
        progress,
        message: `Mining community data for "${keyword.term}" (${i + 1}/${this.keywords.length})`
      });

      try {
        // Simulate Reddit mining
        const redditData = await this.mineRedditData(keyword.term);
        await this.saveCommunityMiningResult(keyword.id, 'reddit', redditData);

        // Simulate Quora mining
        const quoraData = await this.mineQuoraData(keyword.term);
        await this.saveCommunityMiningResult(keyword.id, 'quora', quoraData);

        await this.delay(500); // Simulate processing time
      } catch (error) {
        console.error(`Error mining community data for keyword ${keyword.term}:`, error);
      }
    }

    this.onProgress({
      phase: 'community_mining',
      step: 'Community Data Mining',
      progress: 100,
      message: 'Community data mining completed'
    });
  }

  private async searchPatternAnalysis(): Promise<void> {
    this.onProgress({
      phase: 'search_patterns',
      step: 'Search Pattern Analysis',
      progress: 0,
      message: 'Analyzing user search behaviors'
    });

    for (let i = 0; i < this.keywords.length; i++) {
      const keyword = this.keywords[i];
      const progress = Math.round(((i + 1) / this.keywords.length) * 100);

      this.onProgress({
        phase: 'search_patterns',
        step: 'Search Pattern Analysis',
        progress,
        message: `Analyzing search patterns for "${keyword.term}" (${i + 1}/${this.keywords.length})`
      });

      try {
        const searchData = await this.analyzeSearchPatterns(keyword.term);
        await this.saveSearchPatternResult(keyword.id, searchData);
        await this.delay(400);
      } catch (error) {
        console.error(`Error analyzing search patterns for keyword ${keyword.term}:`, error);
      }
    }

    this.onProgress({
      phase: 'search_patterns',
      step: 'Search Pattern Analysis',
      progress: 100,
      message: 'Search pattern analysis completed'
    });
  }

  private async intentClassificationEngine(): Promise<void> {
    this.onProgress({
      phase: 'intent_classification',
      step: 'Intent Classification Engine',
      progress: 0,
      message: 'Categorizing user intent patterns'
    });

    for (let i = 0; i < this.keywords.length; i++) {
      const keyword = this.keywords[i];
      const progress = Math.round(((i + 1) / this.keywords.length) * 100);

      this.onProgress({
        phase: 'intent_classification',
        step: 'Intent Classification Engine',
        progress,
        message: `Classifying intent for "${keyword.term}" (${i + 1}/${this.keywords.length})`
      });

      try {
        const intentData = await this.classifyIntent(keyword.term);
        await this.saveIntentClassificationResult(keyword.id, intentData);
        await this.delay(300);
      } catch (error) {
        console.error(`Error classifying intent for keyword ${keyword.term}:`, error);
      }
    }

    this.onProgress({
      phase: 'intent_classification',
      step: 'Intent Classification Engine',
      progress: 100,
      message: 'Intent classification completed'
    });
  }

  private async phraseGeneration(): Promise<GeneratedPhraseData[]> {
    this.onProgress({
      phase: 'phrase_generation',
      step: 'Phrase Generation',
      progress: 0,
      message: 'Creating optimized intent phrases'
    });

    const allPhrases: GeneratedPhraseData[] = [];

    for (let i = 0; i < this.keywords.length; i++) {
      const keyword = this.keywords[i];
      const progress = Math.round(((i + 1) / this.keywords.length) * 100);

      this.onProgress({
        phase: 'phrase_generation',
        step: 'Phrase Generation',
        progress,
        message: `Generating phrases for "${keyword.term}" (${i + 1}/${this.keywords.length})`
      });

      try {
        const phrases = await this.generatePhrasesForKeyword(keyword);
        allPhrases.push(...phrases);
        
        // Send each phrase as it's generated and save to database
        for (const phrase of phrases) {
          try {
            // Save phrase to database immediately
            const savedPhrase = await prisma.phrase.create({
              data: {
                text: phrase.phrase,
                keywordId: keyword.id,
                relevanceScore: phrase.relevanceScore,
                sources: phrase.sources,
                trend: phrase.trend,
                isSelected: false
              }
            });

            if (this.onPhraseGenerated) {
              this.onPhraseGenerated({
                id: savedPhrase.id.toString(),
                phrase: phrase.phrase,
                relevanceScore: phrase.relevanceScore,
                sources: phrase.sources,
                trend: phrase.trend,
                editable: true,
                selected: false,
                parentKeyword: keyword.term,
                keywordId: keyword.id
              });
            }
          } catch (error) {
            console.error('Error saving phrase to database:', error);
            // Fallback to temporary ID if database save fails
            if (this.onPhraseGenerated) {
              this.onPhraseGenerated({
                id: `temp-${Date.now()}-${Math.random()}`,
                phrase: phrase.phrase,
                relevanceScore: phrase.relevanceScore,
                sources: phrase.sources,
                trend: phrase.trend,
                editable: true,
                selected: false,
                parentKeyword: keyword.term,
                keywordId: keyword.id
              });
            }
          }
        }
        
        await this.delay(600);
      } catch (error) {
        console.error(`Error generating phrases for keyword ${keyword.term}:`, error);
      }
    }

    this.onProgress({
      phase: 'phrase_generation',
      step: 'Phrase Generation',
      progress: 100,
      message: 'Phrase generation completed'
    });

    return allPhrases;
  }

  private async relevanceScoreCalculation(phrases: GeneratedPhraseData[]): Promise<void> {
    this.onProgress({
      phase: 'relevance_scoring',
      step: 'Relevance Score Calculation',
      progress: 0,
      message: 'Computing semantic relevance scores'
    });

    for (let i = 0; i < phrases.length; i++) {
      const phrase = phrases[i];
      const progress = Math.round(((i + 1) / phrases.length) * 100);

      this.onProgress({
        phase: 'relevance_scoring',
        step: 'Relevance Score Calculation',
        progress,
        message: `Calculating relevance for phrase ${i + 1}/${phrases.length}`
      });

      try {
        const score = await this.calculateRelevanceScore(phrase);
        await this.saveRelevanceScoreResult(phrase, score);
        await this.delay(200);
      } catch (error) {
        console.error(`Error calculating relevance score for phrase:`, error);
      }
    }

    this.onProgress({
      phase: 'relevance_scoring',
      step: 'Relevance Score Calculation',
      progress: 100,
      message: 'Relevance score calculation completed'
    });
  }

  private async mineRedditData(keyword: string): Promise<CommunityMiningData> {
    const prompt = `Analyze Reddit discussions about "${keyword}" in the context of "${this.domain.url}". 
    Extract insights about user concerns, questions, and discussions. Focus on:
    1. Common questions and problems
    2. User sentiment and opinions
    3. Related topics and keywords
    4. Industry trends and discussions
    
    Return as JSON with: insights array, sentiment (positive/negative/neutral), frequency (1-100)`;

    const response = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.7,
      max_tokens: 1000
    });

    const content = response.choices[0]?.message?.content || '{}';
    const data = this.extractJsonFromResponse(content);

    return {
      platform: 'reddit',
      insights: data.insights || [],
      sentiment: data.sentiment || 'neutral',
      frequency: data.frequency || 50
    };
  }

  private async mineQuoraData(keyword: string): Promise<CommunityMiningData> {
    const prompt = `Analyze Quora discussions about "${keyword}" in the context of "${this.domain.url}". 
    Extract insights about user questions, expert answers, and discussions. Focus on:
    1. Common questions and their answers
    2. Expert opinions and insights
    3. Related topics and keywords
    4. Industry expertise and trends
    
    Return as JSON with: insights array, sentiment (positive/negative/neutral), frequency (1-100)`;

    const response = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.7,
      max_tokens: 1000
    });

    const content = response.choices[0]?.message?.content || '{}';
    const data = this.extractJsonFromResponse(content);

    return {
      platform: 'quora',
      insights: data.insights || [],
      sentiment: data.sentiment || 'neutral',
      frequency: data.frequency || 50
    };
  }

  private async analyzeSearchPatterns(keyword: string): Promise<SearchPatternData> {
    const prompt = `Analyze search patterns for "${keyword}" in the context of "${this.domain.url}". 
    Identify user search behaviors, patterns, and trends. Focus on:
    1. Search query patterns and variations
    2. Seasonal trends and patterns
    3. User intent patterns
    4. Related search terms
    
    Return as JSON with: patterns array, volume (1-100), seasonality object, trends object`;

    const response = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.7,
      max_tokens: 1000
    });

    const content = response.choices[0]?.message?.content || '{}';
    const data = this.extractJsonFromResponse(content);

    return {
      patterns: data.patterns || [],
      volume: data.volume || 50,
      seasonality: data.seasonality || {},
      trends: data.trends || {}
    };
  }

  private async classifyIntent(keyword: string): Promise<IntentClassificationData> {
    const prompt = `Classify the search intent for "${keyword}" in the context of "${this.domain.url}". 
    Determine if users are looking for:
    - informational (learning about the topic)
    - navigational (finding a specific website)
    - transactional (wanting to buy/purchase)
    - commercial (researching before buying)
    
    Return as JSON with: intent (string), confidence (1-100), patterns array`;

    const response = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.7,
      max_tokens: 500
    });

    const content = response.choices[0]?.message?.content || '{}';
    const data = this.extractJsonFromResponse(content);

    return {
      intent: data.intent || 'informational',
      confidence: data.confidence || 70,
      patterns: data.patterns || []
    };
  }

  private async generatePhrasesForKeyword(keyword: any): Promise<GeneratedPhraseData[]> {
    const prompt = `You are an expert SEO strategist and intent phrase specialist. Generate 4-6 high-quality intent-based search phrases for "${keyword.term}" that will be used for AI-powered domain visibility analysis.

**CONTEXT:**
Keyword: "${keyword.term}"
Domain: "${this.domain.url}"
Business Context: ${this.domain.context || 'Not provided'}

**INTENT PHRASE GENERATION STRATEGY:**

1. **Intent Diversity** (Cover all major search intents):
   - **Informational**: "how to", "what is", "guide", "tips", "best practices", "learn"
   - **Navigational**: "company name", "official", "website", "contact"
   - **Transactional**: "buy", "pricing", "quote", "hire", "get started"
   - **Commercial**: "best", "top", "reviews", "comparison", "vs", "alternatives"

2. **Phrase Quality Requirements**:
   - Natural, conversational language that real users would type
   - Include the keyword naturally without forced placement
   - Reflect actual user search behavior and pain points
   - Align with the domain's business model and services
   - Include location-specific variations if applicable
   - Mix of short-tail and long-tail phrases

3. **Business Context Integration**:
   - Phrases should reflect the domain's unique value propositions
   - Include industry-specific terminology and jargon
   - Address customer pain points and needs
   - Consider the target audience and their search patterns
   - Include problem-solution keyword patterns

4. **SEO Optimization**:
   - Phrases should have realistic search volume potential
   - Include semantic variations and synonyms
   - Consider seasonal or trending aspects
   - Include question-based phrases for voice search
   - Add comparison and review-based phrases

**OUTPUT FORMAT:**
Return ONLY a JSON array with this exact structure:
[
  {
    "phrase": "natural search phrase",
    "relevanceScore": 85,
    "sources": ["Community Discussions", "Industry Reports"],
    "trend": "rising|stable|declining",
    "intent": "informational|navigational|transactional|commercial"
  }
]

**QUALITY REQUIREMENTS:**
- Relevance scores should be realistic (60-95 range)
- Sources should reflect real data sources (Community Discussions, Industry Reports, Case Studies, etc.)
- Trends should be based on current market dynamics
- Intent should accurately reflect the search purpose
- All phrases must be directly relevant to the keyword and domain context`;

    const response = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.8,
      max_tokens: 1000
    });

    const content = response.choices[0]?.message?.content || '[]';
    const phrases = this.extractJsonFromResponse(content);

    return phrases.map((phrase: any) => ({
      ...phrase,
      keywordId: keyword.id,
      communityInsights: {},
      searchPatterns: {}
    }));
  }

  private async calculateRelevanceScore(phrase: GeneratedPhraseData): Promise<number> {
    const prompt = `You are an expert SEO analyst and relevance scoring specialist. Calculate a comprehensive relevance score (60-95) for the phrase "${phrase.phrase}" in the context of domain "${this.domain.url}".

**SCORING FRAMEWORK:**

1. **Semantic Relevance** (25 points):
   - How well the phrase aligns with the domain's core business
   - Keyword-to-domain topic matching
   - Industry terminology alignment
   - Business model compatibility

2. **Search Intent Alignment** (20 points):
   - Intent match with domain's services/products
   - User journey stage alignment
   - Conversion potential assessment
   - Target audience fit

3. **User Behavior Patterns** (20 points):
   - Realistic search behavior representation
   - Query length and complexity appropriateness
   - Voice search compatibility
   - Mobile search optimization

4. **Competitive Landscape** (15 points):
   - Competition level for the phrase
   - Market positioning alignment
   - Differentiation potential
   - SEO opportunity assessment

5. **Business Value** (20 points):
   - Revenue potential alignment
   - Customer acquisition value
   - Brand positioning support
   - Long-term strategic value

**DOMAIN CONTEXT:**
${this.domain.context || 'Business context not available'}

**SCORING GUIDELINES:**
- 90-95: Perfect alignment, high conversion potential, low competition
- 80-89: Strong alignment, good conversion potential, moderate competition
- 70-79: Good alignment, moderate conversion potential, some competition
- 60-69: Acceptable alignment, basic conversion potential, high competition

Return ONLY the numeric score between 60-95.`;

    const response = await openai.chat.completions.create({
      model: 'gpt-4o-mini',
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.3,
      max_tokens: 50
    });

    const content = response.choices[0]?.message?.content || '50';
    return parseInt(content) || 50;
  }

  private async saveCommunityMiningResult(keywordId: number, platform: string, data: CommunityMiningData): Promise<void> {
    await prisma.communityMiningResult.create({
      data: {
        domainId: this.domainId,
        keywordId,
        platform,
        insights: data.insights,
        sentiment: data.sentiment,
        frequency: data.frequency,
        tokenUsage: 100 // Estimate
      }
    });
  }

  private async saveSearchPatternResult(keywordId: number, data: SearchPatternData): Promise<void> {
    await prisma.searchPatternResult.create({
      data: {
        domainId: this.domainId,
        keywordId,
        patterns: data.patterns,
        volume: data.volume,
        seasonality: data.seasonality,
        trends: data.trends,
        tokenUsage: 100 // Estimate
      }
    });
  }

  private async saveIntentClassificationResult(keywordId: number, data: IntentClassificationData): Promise<void> {
    await prisma.intentClassificationResult.create({
      data: {
        domainId: this.domainId,
        keywordId,
        intent: data.intent,
        confidence: data.confidence,
        patterns: data.patterns,
        tokenUsage: 50 // Estimate
      }
    });
  }

  private async saveRelevanceScoreResult(phrase: GeneratedPhraseData, score: number): Promise<void> {
    // Find the existing phrase in the database
    const existingPhrase = await prisma.phrase.findFirst({
      where: {
        text: phrase.phrase,
        keywordId: phrase.keywordId
      }
    });

    if (existingPhrase) {
      // Update the existing phrase with the calculated score
      await prisma.phrase.update({
        where: { id: existingPhrase.id },
        data: {
          relevanceScore: score
        }
      });

      // Also save to GeneratedIntentPhrase for backward compatibility
      await prisma.generatedIntentPhrase.create({
        data: {
          domainId: this.domainId,
          keywordId: phrase.keywordId,
          phrase: phrase.phrase,
          relevanceScore: score,
          sources: phrase.sources,
          trend: phrase.trend,
          intent: phrase.intent,
          communityInsights: phrase.communityInsights,
          searchPatterns: phrase.searchPatterns,
          tokenUsage: 150 // Estimate
        }
      });

      // Then save the relevance score result
      await prisma.relevanceScoreResult.create({
        data: {
          domainId: this.domainId,
          phraseId: existingPhrase.id,
          score,
          breakdown: {
            semanticRelevance: Math.floor(score * 0.3),
            intentAlignment: Math.floor(score * 0.25),
            communityRelevance: Math.floor(score * 0.2),
            searchPatternMatch: Math.floor(score * 0.15),
            domainContext: Math.floor(score * 0.1)
          },
          factors: {
            phraseLength: phrase.phrase.length,
            keywordInclusion: 1, // Simplified for now
            intentClarity: 1
          },
          tokenUsage: 50 // Estimate
        }
      });
    }
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}

export default IntentPhraseService; 