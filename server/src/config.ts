import path from 'path';

export const PORT = Number(process.env.PORT ?? 3000);
export const MEDIA_DIR = path.resolve(process.env.MEDIA_DIR ?? './media');
/** Dossier du build Angular servi par Express (absent en développement). */
export const PUBLIC_DIR = path.resolve(process.env.PUBLIC_DIR ?? './public');
/** Adresse à mettre dans le QR code si la détection automatique ne suffit pas (ex. http://192.168.1.42:3000). */
export const PUBLIC_URL = process.env.PUBLIC_URL?.trim() || null;
