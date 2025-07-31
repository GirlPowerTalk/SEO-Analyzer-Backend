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
var _a;
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
require("dotenv/config");
const domain_1 = __importDefault(require("./routes/domain"));
const keywords_1 = __importDefault(require("./routes/keywords"));
const phrases_1 = __importDefault(require("./routes/phrases"));
const ai_queries_1 = __importDefault(require("./routes/ai-queries"));
const competitor_1 = __importDefault(require("./routes/competitor"));
const dashboard_1 = __importDefault(require("./routes/dashboard"));
const onboarding_1 = __importDefault(require("./routes/onboarding"));
const auth_1 = __importDefault(require("./routes/auth"));
const prisma_1 = require("../generated/prisma");
const app = (0, express_1.default)();
const prisma = new prisma_1.PrismaClient();
// Load environment variables
require("dotenv/config");
const allowedOrigins = [
    'http://localhost:8080',
    'http://localhost:8081',
    'http://localhost:3000',
    'http://localhost:5173',
    'http://localhost:4173',
    'https://aichecker.blueoceanglobaltech.com',
    'https://phrase-score-insight-lxkj.vercel.app',
    'https://domainanalyzer-rosy.vercel.app'
];
const corsOptions = {
    origin: (origin, callback) => {
        // Allow all localhost origins in development
        if (!origin || origin.startsWith('http://localhost:') || allowedOrigins.indexOf(origin) !== -1) {
            callback(null, true);
        }
        else {
            callback(new Error('Not allowed by CORS'));
        }
    },
    credentials: true
};
// Middleware
app.use((0, cors_1.default)(corsOptions));
app.use(express_1.default.json({ limit: '5mb' }));
// Debug endpoint to list all domains
app.get('/api/debug/domains', (req, res) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const domains = yield prisma.domain.findMany({
            select: {
                id: true,
                url: true,
                context: true,
                createdAt: true,
                updatedAt: true,
                userId: true,
                user: {
                    select: {
                        id: true,
                        email: true,
                        name: true
                    }
                },
                _count: {
                    select: {
                        keywords: true,
                        crawlResults: true
                    }
                }
            },
            orderBy: {
                createdAt: 'desc'
            }
        });
        res.json({
            total: domains.length,
            domains: domains
        });
    }
    catch (error) {
        console.error('Error fetching domains:', error);
        res.status(500).json({ error: 'Failed to fetch domains' });
    }
}));
// Routes
app.use('/api/auth', auth_1.default);
app.use('/api/domain', domain_1.default);
app.use('/api/keywords', keywords_1.default);
app.use('/api/phrases', phrases_1.default);
app.use('/api/ai-queries', ai_queries_1.default);
app.use('/api/competitor', competitor_1.default);
app.use('/api/dashboard', dashboard_1.default);
app.use('/api/onboarding', onboarding_1.default);
// Health check endpoint
app.get('/api/health', (req, res) => {
    res.json({ status: 'healthy', timestamp: new Date().toISOString() });
});
// Error handling middleware
app.use((err, req, res, next) => {
    console.error('Error:', err);
    res.status(500).json({
        error: 'Internal Server Error',
        message: process.env.NODE_ENV === 'development' ? err.message : 'Something went wrong'
    });
});
// 404 handler
app.use((req, res) => {
    res.status(404).json({
        error: 'Not Found',
        message: `Cannot ${req.method} ${req.url}`
    });
});
const PORT = Number((_a = process.env) === null || _a === void 0 ? void 0 : _a.PORT) || 3002;
const NODE_ENV = process.env.NODE_ENV || 'development';
app.listen(PORT, () => {
    console.log(`Server running in ${NODE_ENV} mode on port ${PORT}`);
    console.log(`Health check available at http://localhost:${PORT}/api/health`);
    console.log(`Debug domains available at http://localhost:${PORT}/api/debug/domains`);
});
