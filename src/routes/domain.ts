import { Router, Request, Response } from 'express';
import { PrismaClient } from '../../generated/prisma';
import { crawlAndExtractWithGpt4o, ProgressCallback, generateKeywordsForDomain } from '../services/geminiService';
import { analyzeSemanticContent } from '../services/semanticAnalysisService';
import { analyzeCompetitors } from '../services/geminiService';
import { classifySearchVolumes } from '../services/searchVolumeService';
import { classifyIntent } from '../services/intentClassificationService';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth';

const router = Router();
const prisma = new PrismaClient();

// Add asyncHandler utility at the top if not present
function asyncHandler(fn: (req: Request, res: Response, next: any) => Promise<any>) {
  return function (req: Request, res: Response, next: any) {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

// GET /domain/check/:url - Check if domain exists
router.get('/check/:url', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  try {
    const { url } = req.params;
    const authReq = req as AuthenticatedRequest;
    
    // Try multiple URL formats to find the domain
    const possibleUrls = [
      url, // Original URL as provided
      url.startsWith('http') ? url : `https://${url}`, // With https://
      url.startsWith('http') ? url : `http://${url}`, // With http://
      url.replace(/^https?:\/\//, '') // Without protocol
    ];
    
    let domain: any = null;
    
    // Try to find the domain with any of the possible URL formats
    for (const possibleUrl of possibleUrls) {
      domain = await prisma.domain.findUnique({
        where: { url: possibleUrl },
        include: {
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

    return res.json({
      exists: true,
      domainId: domain.id,
      url: domain.url,
      hasAnalysis: !!domain.dashboardAnalyses[0],
      lastAnalyzed: domain.dashboardAnalyses[0]?.updatedAt || domain.updatedAt
    });
  } catch (error) {
    console.error('Domain check error:', error);
    res.status(500).json({ error: 'Failed to check domain' });
  }
}));

// POST /domain - create/find domain, run multi-phase analysis, and stream progress
router.post('/', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const authReq = req as AuthenticatedRequest;
  const { url, subdomains, customPaths, priorityUrls, location } = req.body;
  
  // Validate input before setting SSE headers
  if (!url) {
    res.status(400).json({ error: 'URL is required' });
    return;
  }

  // Set up SSE headers
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const sendEvent = (data: object) => {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  const sendErrorAndEnd = (error: string, details?: string) => {
    sendEvent({ type: 'error', error, details });
    res.end();
  };

  // Helper function to update analysis phase
  const updateAnalysisPhase = async (domainId: number, phase: string, status: string, progress: number, result?: any, error?: string) => {
    try {
      await prisma.analysisPhase.upsert({
        where: { domainId_phase: { domainId, phase } },
        update: {
          status,
          progress,
          result: result ? JSON.stringify(result) : undefined,
          error,
          endTime: status === 'completed' || status === 'failed' ? new Date() : undefined,
        },
        create: {
          domainId,
          phase,
          status,
          progress,
          startTime: new Date(),
          result: result ? JSON.stringify(result) : undefined,
          error,
        },
      });
    } catch (err) {
      console.error(`Error updating analysis phase ${phase}:`, err);
    }
  };

  try {
    // 1. Normalize URL and find/create domain
    let normalizedUrl = url;
    if (!url.startsWith('http')) {
      normalizedUrl = `https://${url}`;
    }

    sendEvent({ type: 'progress', phase: 'domain_extraction', step: 'Validating domain and checking existing analysis...', progress: 5 });

    // Check if domain already exists
    let domain = await prisma.domain.findUnique({
      where: { url: normalizedUrl }
    });

    let isNewDomain = false;
    if (!domain) {
      // Create new domain
      domain = await prisma.domain.create({
        data: {
          url: normalizedUrl,
          userId: authReq.user.userId,
          location: location || null
        }
      });
      isNewDomain = true;
    } else if (domain.userId !== authReq.user.userId) {
      sendErrorAndEnd('Domain already exists and is owned by another user');
      return;
    }
    
    sendEvent({ type: 'domain_created', domainId: domain.id, isNewDomain });

    // Initialize all analysis phases
    const phases = ['domain_extraction', 'semantic_analysis', 'keyword_generation', 'competitor_analysis', 'search_volume', 'intent_classification'];
    for (const phase of phases) {
      await updateAnalysisPhase(domain.id, phase, 'pending', 0);
    }

    let totalTokenUsage = 0;
    let semanticResult: any = null;
    let keywordResult: any = null;
    let competitorResult: any = null;
    let volumeResult: any = null;
    let intentResult: any = null;

    // PHASE 1: Domain Extraction (Existing functionality)
    sendEvent({ type: 'progress', phase: 'domain_extraction', step: 'Starting domain extraction and content crawling...', progress: 10 });
    await updateAnalysisPhase(domain.id, 'domain_extraction', 'running', 10);

    const onProgress: ProgressCallback = (progressData) => {
      let enhancedMessage = progressData.step;
      
      if (progressData.phase === 'discovery') {
        if (progressData.step.includes('Validating')) {
          enhancedMessage = 'Validating domain accessibility and technical requirements...';
        } else if (progressData.step.includes('Scanning')) {
          enhancedMessage = 'Scanning website architecture and content structure...';
        } else if (progressData.step.includes('Mapping')) {
          enhancedMessage = 'Mapping content hierarchy and navigation patterns...';
        }
      } else if (progressData.phase === 'content') {
        if (progressData.step.includes('Extracting')) {
          enhancedMessage = 'Extracting and analyzing page content with advanced parsing...';
        } else if (progressData.step.includes('Processing')) {
          enhancedMessage = 'Processing metadata and structured data for comprehensive analysis...';
        }
      } else if (progressData.phase === 'ai_processing') {
        if (progressData.step.includes('Running')) {
          enhancedMessage = 'Running advanced AI analysis for brand context extraction...';
        } else if (progressData.step.includes('Extracting')) {
          enhancedMessage = 'Extracting brand context and market positioning insights...';
        } else if (progressData.step.includes('Generating')) {
          enhancedMessage = 'Generating comprehensive business intelligence and SEO insights...';
        }
      } else if (progressData.phase === 'validation') {
        if (progressData.step.includes('Validating')) {
          enhancedMessage = 'Validating analysis results and quality assurance checks...';
        } else if (progressData.step.includes('Quality')) {
          enhancedMessage = 'Quality assurance and data validation in progress...';
        } else if (progressData.step.includes('Finalizing')) {
          enhancedMessage = 'Finalizing comprehensive brand analysis and preparing insights...';
        }
      }
      
      const phaseProgress = Math.min(90, 10 + (progressData.progress * 0.8)); // Domain extraction gets 10-90%
      sendEvent({ type: 'progress', phase: 'domain_extraction', step: enhancedMessage, progress: phaseProgress, stats: progressData.stats });
    };

    // Determine crawl mode
    const hasPriorityUrls = Array.isArray(priorityUrls) && priorityUrls.length > 0;
    const hasCustomPaths = Array.isArray(customPaths) && customPaths.length > 0;
    let extraction;
    
    const domainName = domain.url.replace(/^https?:\/\//, '').replace(/^www\./, '');
    
    try {
      if (!hasPriorityUrls && !hasCustomPaths) {
        extraction = await crawlAndExtractWithGpt4o(domainName, onProgress);
      } else {
        extraction = await crawlAndExtractWithGpt4o(domainName, onProgress, customPaths, priorityUrls);
      }
      totalTokenUsage += extraction.tokenUsage || 0;
    } catch (extractionError) {
      console.error('Extraction error:', extractionError);
      await updateAnalysisPhase(domain.id, 'domain_extraction', 'failed', 0, null, extractionError instanceof Error ? extractionError.message : 'Unknown extraction error');
      sendErrorAndEnd('Extraction failed', extractionError instanceof Error ? extractionError.message : 'Unknown extraction error');
      return;
    }
    
    // Save crawl result
    sendEvent({ type: 'progress', phase: 'domain_extraction', step: 'Saving domain extraction results...', progress: 95 });
    
    const crawlResult = await prisma.crawlResult.create({
      data: {
        domainId: domain.id,
        pagesScanned: extraction.pagesScanned,
        analyzedUrls: JSON.stringify(extraction.analyzedUrls),
        extractedContext: extraction.extractedContext,
        tokenUsage: extraction.tokenUsage || 0,
      },
    });

    await updateAnalysisPhase(domain.id, 'domain_extraction', 'completed', 100, crawlResult, undefined);
    sendEvent({ type: 'progress', phase: 'domain_extraction', step: 'Domain extraction completed successfully!', progress: 100 });

    // Update domain context
    await prisma.domain.update({
      where: { id: domain.id },
      data: { context: extraction.extractedContext },
    });

    // PHASE 2: Semantic Content Analysis
    sendEvent({ type: 'progress', phase: 'semantic_analysis', step: 'Starting semantic content analysis...', progress: 10 });
    await updateAnalysisPhase(domain.id, 'semantic_analysis', 'running', 10);

    try {
      sendEvent({ type: 'progress', phase: 'semantic_analysis', step: 'Analyzing content themes and brand voice...', progress: 30 });
      semanticResult = await analyzeSemanticContent(extraction.extractedContext, domain.url, location);
      totalTokenUsage += semanticResult.tokenUsage;

      sendEvent({ type: 'progress', phase: 'semantic_analysis', step: 'Identifying target audience and content gaps...', progress: 70 });
      
      const semanticAnalysis = await prisma.semanticAnalysis.create({
        data: {
          domainId: domain.id,
          contentSummary: semanticResult.contentSummary,
          keyThemes: semanticResult.keyThemes,
          brandVoice: semanticResult.brandVoice,
          targetAudience: semanticResult.targetAudience,
          contentGaps: semanticResult.contentGaps,
          tokenUsage: semanticResult.tokenUsage,
        },
      });

      await updateAnalysisPhase(domain.id, 'semantic_analysis', 'completed', 100, semanticAnalysis, undefined);
      sendEvent({ type: 'progress', phase: 'semantic_analysis', step: 'Semantic analysis completed successfully!', progress: 100 });

    } catch (semanticError) {
      console.error('Semantic analysis error:', semanticError);
      await updateAnalysisPhase(domain.id, 'semantic_analysis', 'failed', 0, null, semanticError instanceof Error ? semanticError.message : 'Unknown semantic analysis error');
      sendEvent({ type: 'progress', phase: 'semantic_analysis', step: 'Semantic analysis failed, continuing with other phases...', progress: 0 });
    }

    // PHASE 3: Keyword Generation
    sendEvent({ type: 'progress', phase: 'keyword_generation', step: 'Starting keyword generation and analysis...', progress: 10 });
    await updateAnalysisPhase(domain.id, 'keyword_generation', 'running', 10);

    try {
      sendEvent({ type: 'progress', phase: 'keyword_generation', step: 'Generating relevant keywords from content...', progress: 30 });
      
      // Use the generateKeywordsForDomain function from geminiService
      const keywordResult = await generateKeywordsForDomain(domain.url, extraction.extractedContext, location);
      totalTokenUsage += keywordResult.tokenUsage;

      sendEvent({ type: 'progress', phase: 'keyword_generation', step: 'Calculating keyword metrics and competition...', progress: 70 });

      // Save keywords to database
      const keywordData = keywordResult.keywords.map((keyword: any) => ({
        term: keyword.term,
        volume: keyword.volume,
        difficulty: keyword.difficulty,
        cpc: keyword.cpc,
        domainId: domain.id,
        isSelected: false,
      }));

      await prisma.keyword.createMany({
        data: keywordData,
        skipDuplicates: true,
      });

      const keywordAnalysis = await prisma.keywordAnalysis.create({
        data: {
          domainId: domain.id,
          keywords: keywordResult.keywords,
          searchVolumeData: {},
          intentClassification: {},
          competitiveAnalysis: {},
          tokenUsage: keywordResult.tokenUsage,
        },
      });

      await updateAnalysisPhase(domain.id, 'keyword_generation', 'completed', 100, keywordAnalysis, undefined);
      sendEvent({ type: 'progress', phase: 'keyword_generation', step: 'Keyword generation completed successfully!', progress: 100 });

    } catch (keywordError) {
      console.error('Keyword generation error:', keywordError);
      await updateAnalysisPhase(domain.id, 'keyword_generation', 'failed', 0, null, keywordError instanceof Error ? keywordError.message : 'Unknown keyword generation error');
      sendEvent({ type: 'progress', phase: 'keyword_generation', step: 'Keyword generation failed, continuing with other phases...', progress: 0 });
    }

    // PHASE 4: Competitor Analysis
    sendEvent({ type: 'progress', phase: 'competitor_analysis', step: 'Starting competitor analysis and market research...', progress: 10 });
    await updateAnalysisPhase(domain.id, 'competitor_analysis', 'running', 10);

    try {
      sendEvent({ type: 'progress', phase: 'competitor_analysis', step: 'Identifying and analyzing competitors...', progress: 30 });
      competitorResult = await analyzeCompetitors(domain.url, extraction.extractedContext, [], location);
      totalTokenUsage += competitorResult.tokenUsage;

      sendEvent({ type: 'progress', phase: 'competitor_analysis', step: 'Generating strategic recommendations...', progress: 70 });

      const competitorAnalysis = await prisma.competitorAnalysis.create({
        data: {
          domainId: domain.id,
          competitors: competitorResult.competitors,
          marketInsights: competitorResult.marketInsights,
          strategicRecommendations: competitorResult.strategicRecommendations,
          competitiveAnalysis: competitorResult.competitiveAnalysis,
          competitorList: JSON.stringify(competitorResult.competitors.map((c: any) => c.domain)),
        },
      });

      await updateAnalysisPhase(domain.id, 'competitor_analysis', 'completed', 100, competitorAnalysis, undefined);
      sendEvent({ type: 'progress', phase: 'competitor_analysis', step: 'Competitor analysis completed successfully!', progress: 100 });

    } catch (competitorError) {
      console.error('Competitor analysis error:', competitorError);
      await updateAnalysisPhase(domain.id, 'competitor_analysis', 'failed', 0, null, competitorError instanceof Error ? competitorError.message : 'Unknown competitor analysis error');
      sendEvent({ type: 'progress', phase: 'competitor_analysis', step: 'Competitor analysis failed, continuing with other phases...', progress: 0 });
    }

    // PHASE 5: Search Volume Classification
    sendEvent({ type: 'progress', phase: 'search_volume', step: 'Starting search volume classification...', progress: 10 });
    await updateAnalysisPhase(domain.id, 'search_volume', 'running', 10);

    try {
      sendEvent({ type: 'progress', phase: 'search_volume', step: 'Classifying keywords by search volume...', progress: 30 });
      volumeResult = await classifySearchVolumes(keywordResult?.keywords || [], domain.url, location);
      totalTokenUsage += volumeResult.tokenUsage;

      sendEvent({ type: 'progress', phase: 'search_volume', step: 'Analyzing seasonal patterns and trends...', progress: 70 });

      const searchVolumeClassification = await prisma.searchVolumeClassification.create({
        data: {
          domainId: domain.id,
          highVolumeKeywords: volumeResult.highVolumeKeywords,
          mediumVolumeKeywords: volumeResult.mediumVolumeKeywords,
          lowVolumeKeywords: volumeResult.lowVolumeKeywords,
          volumeTrends: volumeResult.volumeTrends,
          seasonalPatterns: volumeResult.seasonalPatterns,
          tokenUsage: volumeResult.tokenUsage,
        },
      });

      await updateAnalysisPhase(domain.id, 'search_volume', 'completed', 100, searchVolumeClassification, undefined);
      sendEvent({ type: 'progress', phase: 'search_volume', step: 'Search volume classification completed successfully!', progress: 100 });

    } catch (volumeError) {
      console.error('Search volume classification error:', volumeError);
      await updateAnalysisPhase(domain.id, 'search_volume', 'failed', 0, null, volumeError instanceof Error ? volumeError.message : 'Unknown search volume classification error');
      sendEvent({ type: 'progress', phase: 'search_volume', step: 'Search volume classification failed, continuing with other phases...', progress: 0 });
    }

    // PHASE 6: Intent Classification
    sendEvent({ type: 'progress', phase: 'intent_classification', step: 'Starting intent classification and user journey mapping...', progress: 10 });
    await updateAnalysisPhase(domain.id, 'intent_classification', 'running', 10);

    try {
      sendEvent({ type: 'progress', phase: 'intent_classification', step: 'Classifying keywords by user intent...', progress: 30 });
      intentResult = await classifyIntent(keywordResult?.keywords || [], domain.url, location);
      totalTokenUsage += intentResult.tokenUsage;

      sendEvent({ type: 'progress', phase: 'intent_classification', step: 'Mapping keywords to user journey stages...', progress: 70 });

      const intentClassification = await prisma.intentClassification.create({
        data: {
          domainId: domain.id,
          informationalKeywords: intentResult.informationalKeywords,
          navigationalKeywords: intentResult.navigationalKeywords,
          transactionalKeywords: intentResult.transactionalKeywords,
          commercialKeywords: intentResult.commercialKeywords,
          intentDistribution: intentResult.intentDistribution,
          tokenUsage: intentResult.tokenUsage,
        },
      });

      await updateAnalysisPhase(domain.id, 'intent_classification', 'completed', 100, intentClassification, undefined);
      sendEvent({ type: 'progress', phase: 'intent_classification', step: 'Intent classification completed successfully!', progress: 100 });

    } catch (intentError) {
      console.error('Intent classification error:', intentError);
      await updateAnalysisPhase(domain.id, 'intent_classification', 'failed', 0, null, intentError instanceof Error ? intentError.message : 'Unknown intent classification error');
      sendEvent({ type: 'progress', phase: 'intent_classification', step: 'Intent classification failed, finalizing analysis...', progress: 0 });
    }

    // Final completion
    sendEvent({ type: 'progress', step: 'Finalizing comprehensive analysis...', progress: 98 });
    
    // Send final result and close connection
    sendEvent({ 
      type: 'complete', 
      result: { 
        domain, 
        extraction: crawlResult,
        isNewDomain,
        tokenUsage: totalTokenUsage,
        phases: {
          domain_extraction: 'completed',
          semantic_analysis: semanticResult ? 'completed' : 'failed',
          keyword_generation: keywordResult ? 'completed' : 'failed',
          competitor_analysis: competitorResult ? 'completed' : 'failed',
          search_volume: volumeResult ? 'completed' : 'failed',
          intent_classification: intentResult ? 'completed' : 'failed'
        }
      } 
    });
    res.end();

  } catch (error) {
    console.error('Domain processing error:', error);
    sendErrorAndEnd('Processing failed', error instanceof Error ? error.message : 'Unknown error');
  }
}));

// GET /api/domain/:id - Get domain information
router.get('/:id', authenticateToken, asyncHandler(async (req: Request, res: Response) => {
  const authReq = req as AuthenticatedRequest;
  const domainId = Number(req.params.id);

  if (!domainId) {
    return res.status(400).json({ error: 'Invalid domain ID' });
  }

  try {
    const domain = await prisma.domain.findFirst({
      where: {
        id: domainId,
        userId: authReq.user.userId
      },
      include: {
        crawlResults: {
          orderBy: { createdAt: 'desc' },
          take: 1
        },
        semanticAnalyses: {
          orderBy: { createdAt: 'desc' },
          take: 1
        },
        keywordAnalyses: {
          orderBy: { createdAt: 'desc' },
          take: 1
        },
        searchVolumeClassifications: {
          orderBy: { createdAt: 'desc' },
          take: 1
        },
        intentClassifications: {
          orderBy: { createdAt: 'desc' },
          take: 1
        },
        competitorAnalyses: {
          orderBy: { createdAt: 'desc' },
          take: 1
        }
      }
    });

    if (!domain) {
      return res.status(404).json({ error: 'Domain not found' });
    }

    res.json({
      success: true,
      ...domain
    });

  } catch (error) {
    console.error('Error fetching domain:', error);
    res.status(500).json({ error: 'Failed to fetch domain information' });
  }
}));

export default router; 