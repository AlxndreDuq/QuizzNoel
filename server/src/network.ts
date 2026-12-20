import type { NextFunction, Request, Response } from 'express';
import { PUBLIC_URL } from './config';

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]', '::1'];

/** Dernière adresse par laquelle un appareil du réseau (tablette, téléphone…) a joint le serveur. */
let seenUrl: string | null = null;

/**
 * Retient l'adresse utilisée par les appareils du réseau : c'est forcément une adresse joignable,
 * même quand le serveur tourne dans Docker et ne connaît pas l'IP du PC.
 */
export function rememberHost(req: Request, _res: Response, next: NextFunction) {
  const host = req.get('host');
  if (host && !LOCAL_HOSTS.includes(req.hostname)) seenUrl = `${req.protocol}://${host}`;
  next();
}

/** Adresse à mettre dans le QR code : celle vue en vrai d'abord (PUBLIC_URL peut dater d'une ancienne IP). */
export function joinUrl() {
  return seenUrl ?? PUBLIC_URL;
}
