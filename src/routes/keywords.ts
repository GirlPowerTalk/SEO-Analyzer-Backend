import { Router, Request, Response } from 'express';
import { PrismaClient } from '../../generated/prisma';
import { authenticateToken, AuthenticatedRequest } from '../middleware/auth';

const router = Router();
const prisma = new PrismaClient();

// GET /api/keywords/:domainId - Get keywords for a domain
router.get('/:domainId', authenticateToken, async (req: Request, res: Response) => {
  const authReq = req as AuthenticatedRequest;
  const domainId = Number(req.params.domainId);
  const { selected } = req.query;
  
  if (!domainId) {
    return res.status(400).json({ error: 'Invalid domainId' });
  }

  try {
    // Verify domain access
    const domain = await prisma.domain.findUnique({
      where: { id: domainId },
      select: { id: true, userId: true }
    });

    if (!domain || domain.userId !== authReq.user.userId) {
      return res.status(403).json({ error: 'Access denied' });
    }

    // Build where clause based on query parameters
    const whereClause: any = { domainId };
    
    if (selected === 'true') {
      whereClause.isSelected = true;
    }

    // Get keywords for the domain
    const keywords = await prisma.keyword.findMany({
      where: whereClause,
      orderBy: { volume: 'desc' },
      select: {
        id: true,
        term: true,
        volume: true,
        difficulty: true,
        cpc: true,
        domainId: true,
        isSelected: true,
        createdAt: true,
        updatedAt: true
      }
    });

    res.json({
      success: true,
      keywords,
      totalKeywords: keywords.length
    });

  } catch (error) {
    console.error('Error fetching keywords:', error);
    res.status(500).json({ error: 'Failed to fetch keywords' });
  }
});

// POST /api/keywords/:domainId/select - Select/deselect keywords
router.post('/:domainId/select', authenticateToken, async (req: Request, res: Response) => {
  const authReq = req as AuthenticatedRequest;
  const domainId = Number(req.params.domainId);
  const { keywordIds, selected } = req.body;

  if (!domainId || !keywordIds || typeof selected !== 'boolean') {
    return res.status(400).json({ error: 'DomainId, keywordIds, and selected are required' });
  }

  try {
    // Verify domain access
    const domain = await prisma.domain.findUnique({
      where: { id: domainId },
      select: { id: true, userId: true }
    });

    if (!domain || domain.userId !== authReq.user.userId) {
      return res.status(403).json({ error: 'Access denied' });
    }

    // Convert keywordIds to integers and update keyword selection status
    const numericKeywordIds = keywordIds.map((id: any) => Number(id));
    
    await prisma.keyword.updateMany({
      where: {
        id: { in: numericKeywordIds },
        domainId
      },
      data: { isSelected: selected }
    });

    res.json({ success: true, message: `Keywords ${selected ? 'selected' : 'deselected'} successfully` });

  } catch (error) {
    console.error('Error updating keyword selection:', error);
    res.status(500).json({ error: 'Failed to update keyword selection' });
  }
});

export default router; 