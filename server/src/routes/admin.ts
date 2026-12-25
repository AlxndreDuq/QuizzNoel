import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Router, type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import { MEDIA_DIR, PORT } from '../config';
import { joinUrl } from '../network';
import { getSettings, prisma } from '../db';
import { engine } from '../game/engine';

const MEDIA_TYPES: Record<string, 'image' | 'video' | 'audio'> = {
  '.jpg': 'image',
  '.jpeg': 'image',
  '.png': 'image',
  '.gif': 'image',
  '.mp4': 'video',
  '.mp3': 'audio',
};

fs.mkdirSync(MEDIA_DIR, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: MEDIA_DIR,
    filename: (_req, file, cb) => cb(null, crypto.randomUUID() + path.extname(file.originalname).toLowerCase()),
  }),
  fileFilter: (_req, file, cb) => {
    if (MEDIA_TYPES[path.extname(file.originalname).toLowerCase()]) cb(null, true);
    else cb(new HttpError(400, 'Format non accepté : JPG, PNG, GIF, MP4 ou MP3 uniquement.'));
  },
});

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => fn(req, res).catch(next);

function removeMediaFile(file: string | null | undefined) {
  if (file) fs.rm(path.join(MEDIA_DIR, path.basename(file)), { force: true }, () => {});
}

async function usedQuestionIds() {
  const game = await prisma.game.findFirst({ where: { status: 'active' }, orderBy: { id: 'desc' } });
  if (!game) return new Set<number>();
  const used = await prisma.roundQuestion.findMany({
    where: { round: { gameId: game.id }, playedAt: { not: null } },
    select: { questionId: true },
  });
  return new Set(used.map((u) => u.questionId));
}

function parseQuestionBody(body: Record<string, string>) {
  const themeId = Number(body.themeId);
  const text = String(body.text ?? '').trim();
  if (!Number.isInteger(themeId)) throw new HttpError(400, 'Choisis une thématique.');
  if (!text) throw new HttpError(400, "L'énoncé est obligatoire.");

  // Blindtest : pas de choix ni de chrono, le présentateur attribue les points (titre / artiste).
  if (body.kind === 'blindtest') {
    const songTitle = String(body.songTitle ?? '').trim();
    const songArtist = String(body.songArtist ?? '').trim() || null;
    if (!songTitle) throw new HttpError(400, 'Indique le titre du morceau.');
    return {
      themeId, text, kind: 'blindtest', choices: '[]', correctIndex: 0, songTitle, songArtist, timeLimit: 30,
    };
  }

  let choices: string[];
  try {
    choices = (JSON.parse(body.choices ?? '[]') as unknown[]).map((c) => String(c).trim());
  } catch {
    throw new HttpError(400, 'Réponses invalides.');
  }
  const correctIndex = Number(body.correctIndex);
  const timeLimit = Number(body.timeLimit ?? 30);
  if (choices.length !== 2 && choices.length !== 4) throw new HttpError(400, 'Une question a 2 ou 4 réponses.');
  if (choices.some((c) => !c)) throw new HttpError(400, 'Toutes les réponses doivent être remplies.');
  if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex >= choices.length) {
    throw new HttpError(400, 'Indique la bonne réponse.');
  }
  if (!Number.isInteger(timeLimit) || timeLimit < 5 || timeLimit > 600) {
    throw new HttpError(400, 'Le temps limite doit être compris entre 5 et 600 secondes.');
  }
  return {
    themeId, text, kind: 'qcm', choices: JSON.stringify(choices), correctIndex, songTitle: null, songArtist: null, timeLimit,
  };
}

/** Un blindtest doit avoir un extrait audio (MP3). */
function checkBlindtestMedia(kind: string, mediaType: string | null | undefined) {
  if (kind === 'blindtest' && mediaType !== 'audio') {
    throw new HttpError(400, 'Un blindtest a besoin d\'un extrait audio (MP3).');
  }
}

function toQuestionDto(q: Awaited<ReturnType<typeof prisma.question.findFirstOrThrow>>, used: Set<number>) {
  return {
    id: q.id,
    themeId: q.themeId,
    text: q.text,
    kind: q.kind === 'blindtest' ? 'blindtest' : 'qcm',
    choices: JSON.parse(q.choices) as string[],
    correctIndex: q.correctIndex,
    songTitle: q.songTitle,
    songArtist: q.songArtist,
    timeLimit: q.timeLimit,
    mediaType: q.mediaType,
    mediaUrl: q.mediaFile ? `/media/${q.mediaFile}` : null,
    played: used.has(q.id),
  };
}

export const api = Router();

// ── Thématiques ──

api.get('/themes', wrap(async (_req, res) => {
  const themes = await prisma.theme.findMany({ orderBy: { name: 'asc' }, include: { _count: { select: { questions: true } } } });
  res.json(themes.map((t) => ({ id: t.id, name: t.name, questionCount: t._count.questions })));
}));

api.post('/themes', wrap(async (req, res) => {
  const name = String(req.body?.name ?? '').trim();
  if (!name) throw new HttpError(400, 'Le nom est obligatoire.');
  if (await prisma.theme.findUnique({ where: { name } })) throw new HttpError(409, 'Cette thématique existe déjà.');
  const theme = await prisma.theme.create({ data: { name } });
  await engine.onContentChanged();
  res.status(201).json(theme);
}));

api.put('/themes/:id', wrap(async (req, res) => {
  const name = String(req.body?.name ?? '').trim();
  if (!name) throw new HttpError(400, 'Le nom est obligatoire.');
  const other = await prisma.theme.findUnique({ where: { name } });
  if (other && other.id !== Number(req.params.id)) throw new HttpError(409, 'Cette thématique existe déjà.');
  const theme = await prisma.theme.update({ where: { id: Number(req.params.id) }, data: { name } });
  await engine.onContentChanged();
  res.json(theme);
}));

api.delete('/themes/:id', wrap(async (req, res) => {
  const id = Number(req.params.id);
  if (engine.isThemeInPlay(id)) throw new HttpError(409, 'Une manche de cette thématique est en cours.');
  const questions = await prisma.question.findMany({ where: { themeId: id } });
  await prisma.theme.delete({ where: { id } });
  questions.forEach((q) => removeMediaFile(q.mediaFile));
  await engine.onContentChanged();
  res.status(204).end();
}));

// ── Questions ──

api.get('/questions', wrap(async (_req, res) => {
  const used = await usedQuestionIds();
  const questions = await prisma.question.findMany({ orderBy: [{ themeId: 'asc' }, { id: 'asc' }] });
  res.json(questions.map((q) => toQuestionDto(q, used)));
}));

api.post('/questions', upload.single('media'), wrap(async (req, res) => {
  try {
    const data = parseQuestionBody(req.body);
    if (!(await prisma.theme.findUnique({ where: { id: data.themeId } }))) throw new HttpError(400, 'Thématique introuvable.');
    const file = req.file;
    const mediaType = file ? MEDIA_TYPES[path.extname(file.filename)] : null;
    checkBlindtestMedia(data.kind, mediaType);
    const q = await prisma.question.create({
      data: { ...data, mediaFile: file?.filename ?? null, mediaType },
    });
    await engine.onContentChanged();
    res.status(201).json(toQuestionDto(q, new Set()));
  } catch (e) {
    removeMediaFile(req.file?.filename);
    throw e;
  }
}));

api.put('/questions/:id', upload.single('media'), wrap(async (req, res) => {
  try {
    const id = Number(req.params.id);
    const existing = await prisma.question.findUnique({ where: { id } });
    if (!existing) throw new HttpError(404, 'Question introuvable.');
    if (engine.isThemeInPlay(existing.themeId)) throw new HttpError(409, 'Une manche de cette thématique est en cours.');
    const data = parseQuestionBody(req.body);
    const file = req.file;
    const removeMedia = req.body.removeMedia === '1';
    const media = file
      ? { mediaFile: file.filename, mediaType: MEDIA_TYPES[path.extname(file.filename)] }
      : removeMedia
        ? { mediaFile: null, mediaType: null }
        : {};
    checkBlindtestMedia(data.kind, 'mediaType' in media ? media.mediaType : existing.mediaType);
    const q = await prisma.question.update({ where: { id }, data: { ...data, ...media } });
    if (file || removeMedia) removeMediaFile(existing.mediaFile);
    await engine.onContentChanged();
    res.json(toQuestionDto(q, await usedQuestionIds()));
  } catch (e) {
    removeMediaFile(req.file?.filename);
    throw e;
  }
}));

api.delete('/questions/:id', wrap(async (req, res) => {
  const id = Number(req.params.id);
  const q = await prisma.question.findUnique({ where: { id } });
  if (!q) throw new HttpError(404, 'Question introuvable.');
  if (engine.isThemeInPlay(q.themeId)) throw new HttpError(409, 'Une manche de cette thématique est en cours.');
  await prisma.question.delete({ where: { id } });
  removeMediaFile(q.mediaFile);
  await engine.onContentChanged();
  res.status(204).end();
}));

// ── Barème ──

api.get('/settings', wrap(async (_req, res) => {
  res.json(await getSettings());
}));

api.put('/settings', wrap(async (req, res) => {
  const fields = ['basePoints', 'bonus1', 'bonus2', 'bonus3'] as const;
  const data: Record<string, number> = {};
  for (const f of fields) {
    const v = Number(req.body?.[f]);
    if (!Number.isInteger(v) || v < 0) throw new HttpError(400, 'Les valeurs du barème doivent être des nombres entiers positifs.');
    data[f] = v;
  }
  await getSettings();
  res.json(await prisma.settings.update({ where: { id: 1 }, data }));
}));

// ── Partie ──

api.post('/game/reset', wrap(async (_req, res) => {
  await engine.resetGame();
  res.status(204).end();
}));

// ── Réseau (QR code) ──

api.get('/network', (_req, res) => {
  const addresses = Object.values(os.networkInterfaces())
    .flat()
    .filter((i): i is os.NetworkInterfaceInfo => !!i && i.family === 'IPv4' && !i.internal)
    .map((i) => i.address);
  res.json({ publicUrl: joinUrl(), port: PORT, addresses });
});

api.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  console.error(err);
  res.status(500).json({ error: 'Erreur inattendue du serveur.' });
});
