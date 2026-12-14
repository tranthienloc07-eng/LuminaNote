import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function handleGeminiError(res: express.Response, error: unknown, fallbackMessage: string) {
  console.error('Gemini API error:', error);
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('PERMISSION_DENIED') || raw.includes('API_KEY_INVALID') || raw.includes('403') || raw.includes('400')) {
    return res.status(400).json({
      error: 'Khóa Gemini API chưa hợp lệ hoặc thiếu quyền. Vui lòng kiểm tra mục Settings > Secrets.',
    });
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return res.status(429).json({
      error: 'Đã chạm giới hạn lưu lượng AI. Vui lòng thử lại sau giây lát.',
    });
  }
  return res.status(500).json({ error: fallbackMessage });
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/ai/summarize', async (req, res) => {
    const { title, content, stage, category } = req.body ?? {};
    if (typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ error: 'Vui lòng nhập tiêu đề ghi chú trước khi tóm tắt.' });
    }
    const cleanContent = typeof content === 'string' ? content.trim() : '';
    if (!cleanContent) {
      return res.status(400).json({ error: 'Ghi chú chưa có nội dung để AI tóm tắt.' });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Chưa cấu hình GEMINI_API_KEY trong môi trường máy chủ (Settings > Secrets).',
      });
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Tiêu đề: ${title.slice(0, 200)}\nTrạng thái quy trình: ${String(stage || 'idea')}\nDanh mục: ${String(category || 'Chung')}\nNội dung ghi chú:\n${cleanContent.slice(0, 8000)}`,
        config: {
          systemInstruction:
            'Bạn là trợ lý năng suất cá nhân. Hãy tóm tắt ghi chú ngắn gọn, súc tích bằng tiếng Việt (cùng ngôn ngữ nếu ghi chú hoàn toàn bằng tiếng Anh), rút ra các ý chính, hành động tiếp theo rõ ràng, và gợi ý 2-4 thẻ từ khóa ngắn không dấu #.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {
                type: Type.STRING,
                description: 'Bản tóm tắt 1-3 câu cô đọng trọng tâm ghi chú.',
              },
              keyPoints: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Danh sách 2-4 điểm cốt lõi.',
              },
              nextActions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Danh sách 2-4 bước hành động cụ thể tiếp theo.',
              },
              suggestedTags: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '2-4 thẻ phân loại ngắn gọn.',
              },
            },
            required: ['summary', 'keyPoints', 'nextActions', 'suggestedTags'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      return res.json(parsed);
    } catch (error) {
      return handleGeminiError(res, error, 'Không thể tóm tắt ghi chú bằng AI lúc này.');
    }
  });

  app.post('/api/ai/suggest', async (req, res) => {
    const { title, content, stage, category, recentTitles } = req.body ?? {};
    const seedText = [typeof title === 'string' ? title : '', typeof content === 'string' ? content : '']
      .filter(Boolean)
      .join('\n')
      .trim();

    if (!seedText) {
      return res.status(400).json({ error: 'Hãy nhập chủ đề hoặc ý tưởng ban đầu để AI gợi ý.' });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Chưa cấu hình GEMINI_API_KEY trong môi trường máy chủ (Settings > Secrets).',
      });
    }

    try {
      const contextLine = Array.isArray(recentTitles) && recentTitles.length > 0
        ? `Các ghi chú gần đây trong không gian làm việc: ${recentTitles.slice(0, 8).join('; ')}`
        : '';

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Chủ đề/Ghi chú hiện tại (${String(stage || 'idea')} · ${String(category || 'Chung')}):\n${seedText.slice(0, 6000)}\n${contextLine}`,
        config: {
          systemInstruction:
            'Bạn là cố vấn chiến lược và sáng tạo ý tưởng. Dựa trên ghi chú người dùng, hãy đề xuất 3 ý tưởng mở rộng thực tế hoặc hướng triển khai thông minh bằng tiếng Việt, kèm lý do ngắn, giai đoạn đề xuất (idea | in_progress | upcoming), và gợi ý danh mục phù hợp.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              recommendedCategory: {
                type: Type.STRING,
                description: 'Tên danh mục phù hợp nhất (VD: Sản phẩm, Công việc, Học tập, Sáng tạo).',
              },
              ideas: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING, description: 'Tên ý tưởng hoặc đầu việc ngắn gọn.' },
                    rationale: { type: Type.STRING, description: 'Giải thích giá trị và cách làm trong 1-2 câu.' },
                    recommendedStage: {
                      type: Type.STRING,
                      description: 'Một trong: idea, in_progress, upcoming',
                    },
                    suggestedDeadlineDays: {
                      type: Type.INTEGER,
                      description: 'Số ngày đề xuất hoàn thành sớm (1-14).',
                    },
                  },
                  required: ['title', 'rationale', 'recommendedStage', 'suggestedDeadlineDays'],
                },
              },
            },
            required: ['recommendedCategory', 'ideas'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      return res.json(parsed);
    } catch (error) {
      return handleGeminiError(res, error, 'Không thể tạo gợi ý ý tưởng từ AI lúc này.');
    }
  });

  app.post('/api/ai/plan-deadline', async (req, res) => {
    const { title, description, dueAt } = req.body ?? {};
    if (typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ error: 'Cần có tên sự kiện hoặc deadline để lập kế hoạch.' });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Chưa cấu hình GEMINI_API_KEY trong môi trường máy chủ (Settings > Secrets).',
      });
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Sự kiện/Deadline: ${title.slice(0, 200)}\nHạn chót: ${String(dueAt || 'Chưa đặt')}\nMô tả: ${String(description || '').slice(0, 2000)}`,
        config: {
          systemInstruction:
            'Bạn là chuyên gia quản lý thời gian. Hãy đề xuất 3 bước chuẩn bị sớm trước deadline để tránh trễ hạn, số phút nhắc trước hợp lý (15, 30, 60, 120, 1440), và 1 lưu ý rủi ro ngắn gọn bằng tiếng Việt.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              checklist: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3 bước cần làm sớm trước hạn.',
              },
              recommendedLeadMinutes: {
                type: Type.INTEGER,
                description: 'Thời gian nhắc trước đề xuất (phút).',
              },
              riskNote: {
                type: Type.STRING,
                description: 'Lưu ý ngắn để không bỏ lỡ deadline.',
              },
            },
            required: ['checklist', 'recommendedLeadMinutes', 'riskNote'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      return res.json(parsed);
    } catch (error) {
      return handleGeminiError(res, error, 'Không thể lập kế hoạch cho sự kiện lúc này.');
    }
  });

  const httpServer = http.createServer(app);

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ws: { server: httpServer },
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*path}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
