# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Christmas-dinner quiz played on a home LAN: questions on a TV, players answer on phones, a presenter drives the game from a tablet, an admin page manages questions. The **README.md (in French) is the functional spec** — every game rule lives there. When the user changes a rule, update the README as well as the code. User-facing text and code comments are in French.

## Commands

```bash
demarrer.bat                        # Windows launcher: writes PUBLIC_URL (LAN IP) to .env, then docker compose up -d --build
docker compose up -d --build        # full app on :3000 (builds client + server, applies migrations)

cd server && npm run dev            # server with tsx watch on :3000 (needs server/.env, already present)
cd server && npm run typecheck
cd server && npx prisma migrate dev --name <name>   # after editing prisma/schema.prisma — never edit the DB by hand

cd client && npm start              # ng serve on :4200, proxies /api /media /socket.io to :3000
cd client && npx ng build
```

There is no unit-test suite. Game logic was verified with throwaway Socket.IO scripts (socket.io-client from `client/node_modules`, connecting with `auth: { role }`); write a similar script to check engine changes end to end.

## Architecture

- **server/** — Express + Socket.IO + Prisma (SQLite). In production one process serves the API, `/media/*` uploads, Socket.IO and the Angular build (`PUBLIC_DIR`).
  - `src/game/engine.ts` — `GameEngine` singleton, the heart of the app. All live state (phase, current question, timer, media playback, pause, connected sockets) is **in memory**. Only durable facts go to the DB: players, rounds, drawn questions (`RoundQuestion`), answers, presenter adjustments. Answers are kept in memory during a question and persisted on "passer à la suite" (so phone scores don't leak correctness early). After any change, `broadcast()` pushes a full, role-specific state: `tvState()`, `presenterState()`, `playerState(id)`. Clients never compute game logic.
  - Phases: `lobby → question ⇄ reveal → roundResults → … → final → awards`. Pause = manual pause OR a player disconnected during `question`/`reveal` (`missing` set); `updatePause()` freezes/resumes the timer and media.
  - Clients send `presenter:action` `{ type, … }` (switch in `presenterAction`), `player:join|claim|answer|buzz|logout`, `tv:mediaReady|mediaEnded`. Answers stay blocked until the TV reports the media loaded.
  - Choice shuffling: `RoundQuestion.choiceOrder[slot] = original index`; only 4-choice questions are shuffled. "Slots" 0–3 map to ★ ♥ ● ▲ (`client/src/app/core/choices.ts`).
  - Blindtest (`Question.kind = 'blindtest'`, audio only, no choices): buzzer state lives in `CurrentQuestion.blind` (who has the floor, who is locked out, who found title / artist). The presenter awards points while a player holds the floor (`blindAward`, `blindUnlock`); on "passer à la suite" `collectBlindAnswers()` turns buzzes into `Answer` rows (`slot = -1`, title = base points, artist = +50 %).
  - `src/game/stats.ts` — rankings, end-of-game per-player stats and awards, all derived from DB answers.
  - `src/routes/admin.ts` — REST for themes, questions (multer upload to `MEDIA_DIR`), settings (barème), game reset, network info for the QR code.
- **client/** — Angular 19 standalone components with signals, one per interface: `player` (`/`), `tv` (`/tele`), `presenter` (`/presentateur`), `admin` (`/admin`). `core/game-socket.ts` wraps the socket (`GameSocket`) and a local `Countdown` (server sends remaining ms, client counts down with its own clock).
- **Shared types**: `server/src/game/types.ts` is duplicated into `client/src/app/core/models.ts` — keep both in sync.

## Gotchas

- Docker: DB at `/data/db/quizz.db`, media at `/data/media` (named volumes); `prisma migrate deploy` runs at container start. `prisma` is a runtime dependency for that reason.
- QR code URL (player URL, no `/tele`): the TV uses its own `location.origin` unless opened via localhost; then it polls `/api/network`, which returns the last non-localhost `Host` seen by the server (`server/src/network.ts`), else `PUBLIC_URL`. Docker Desktop can't see the host's LAN IP, so `demarrer.ps1` (via `demarrer.bat`) detects it on Windows and writes `PUBLIC_URL` to the root `.env` read by compose.
- Phones keep the screen awake via `nosleep.js` (video fallback, since the app is plain HTTP and the Wake Lock API needs HTTPS); it is enabled on the first tap.
- Socket.IO ping is 5 s/5 s so phone disconnects (which pause the game mid-round) are detected quickly.
