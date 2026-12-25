import { Component, computed, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { CHOICE_STYLES } from '../core/choices';
import type { MediaType, Question, QuestionKind, Settings, Theme } from '../core/models';

type Tab = 'questions' | 'scoring' | 'game';

interface QuestionForm {
  id: number | null;
  themeId: number | null;
  text: string;
  kind: QuestionKind;
  choiceCount: 2 | 4;
  songTitle: string;
  songArtist: string;
  choices: string[];
  correctIndex: number;
  timeLimit: number;
  mediaUrl: string | null;
  mediaType: MediaType | null;
  file: File | null;
  removeMedia: boolean;
}

const VIDEO_AUDIO = /\.(mp4|mp3)$/i;
const BLINDTEST_TEXT = 'Quel est ce morceau ?';

@Component({
  selector: 'app-admin',
  imports: [FormsModule],
  templateUrl: './admin.component.html',
  styleUrl: './admin.component.scss',
})
export class AdminComponent {
  private readonly http = inject(HttpClient);
  readonly styles = CHOICE_STYLES;

  readonly tab = signal<Tab>('questions');
  readonly themes = signal<Theme[]>([]);
  readonly questions = signal<Question[]>([]);
  readonly selectedThemeId = signal<number | null>(null);
  readonly error = signal('');
  readonly notice = signal('');
  readonly confirming = signal<string | null>(null);

  readonly newThemeName = signal('');
  readonly renaming = signal<{ id: number; name: string } | null>(null);
  readonly form = signal<QuestionForm | null>(null);
  readonly saving = signal(false);
  settings: Settings = { basePoints: 100, bonus1: 10, bonus2: 5, bonus3: 3 };

  readonly selectedTheme = computed(() => this.themes().find((t) => t.id === this.selectedThemeId()) ?? null);
  readonly themeQuestions = computed(() => this.questions().filter((q) => q.themeId === this.selectedThemeId()));
  /** Pas de chrono pour les questions vidéo / audio. */
  readonly formHasTimer = computed(() => {
    const f = this.form();
    if (!f) return true;
    if (f.kind === 'blindtest') return false;
    if (f.file) return !VIDEO_AUDIO.test(f.file.name);
    if (f.removeMedia) return true;
    return f.mediaType !== 'video' && f.mediaType !== 'audio';
  });

  constructor() {
    this.reload();
    firstValueFrom(this.http.get<Settings>('/api/settings')).then((s) => (this.settings = s));
  }

  private async call<T>(request: Promise<T>, success?: string): Promise<T | null> {
    this.error.set('');
    try {
      const result = await request;
      if (success) this.flash(success);
      return result;
    } catch (e) {
      const err = e as HttpErrorResponse;
      this.error.set(err.error?.error ?? 'Erreur de communication avec le serveur.');
      return null;
    }
  }

  private flash(text: string) {
    this.notice.set(text);
    setTimeout(() => this.notice() === text && this.notice.set(''), 2500);
  }

  async reload() {
    const [themes, questions] = await Promise.all([
      firstValueFrom(this.http.get<Theme[]>('/api/themes')),
      firstValueFrom(this.http.get<Question[]>('/api/questions')),
    ]);
    this.themes.set(themes);
    this.questions.set(questions);
    if (!themes.some((t) => t.id === this.selectedThemeId())) this.selectedThemeId.set(themes[0]?.id ?? null);
  }

  // ── Thématiques ──

  async addTheme() {
    const name = this.newThemeName().trim();
    if (!name) return;
    const t = await this.call(firstValueFrom(this.http.post<Theme>('/api/themes', { name })), 'Thématique ajoutée');
    if (t) {
      this.newThemeName.set('');
      await this.reload();
      this.selectedThemeId.set(t.id);
    }
  }

  async saveRename() {
    const r = this.renaming();
    if (!r) return;
    if (await this.call(firstValueFrom(this.http.put(`/api/themes/${r.id}`, { name: r.name })), 'Thématique renommée')) {
      this.renaming.set(null);
      await this.reload();
    }
  }

  async deleteTheme(t: Theme) {
    this.confirming.set(null);
    await this.call(firstValueFrom(this.http.delete(`/api/themes/${t.id}`)), 'Thématique supprimée');
    await this.reload();
  }

  // ── Questions ──

  newQuestion() {
    this.form.set({
      id: null,
      themeId: this.selectedThemeId(),
      text: '',
      kind: 'qcm',
      choiceCount: 4,
      songTitle: '',
      songArtist: '',
      choices: ['', '', '', ''],
      correctIndex: 0,
      timeLimit: 30,
      mediaUrl: null,
      mediaType: null,
      file: null,
      removeMedia: false,
    });
  }

  editQuestion(q: Question) {
    this.form.set({
      id: q.id,
      themeId: q.themeId,
      text: q.text,
      kind: q.kind,
      choiceCount: q.kind === 'blindtest' ? 4 : (q.choices.length as 2 | 4),
      songTitle: q.songTitle ?? '',
      songArtist: q.songArtist ?? '',
      choices: [...q.choices, '', ''].slice(0, 4),
      correctIndex: q.correctIndex,
      timeLimit: q.timeLimit,
      mediaUrl: q.mediaUrl,
      mediaType: q.mediaType,
      file: null,
      removeMedia: false,
    });
  }

  patchForm(patch: Partial<QuestionForm>) {
    this.form.update((f) => (f ? { ...f, ...patch } : f));
  }

  setChoice(i: number, value: string) {
    this.form.update((f) => (f ? { ...f, choices: f.choices.map((c, j) => (j === i ? value : c)) } : f));
  }

  setChoiceCount(n: 2 | 4) {
    this.form.update((f) =>
      f ? { ...f, kind: 'qcm', choiceCount: n, correctIndex: Math.min(f.correctIndex, n - 1) } : f,
    );
  }

  /** Blindtest : énoncé proposé par défaut, pas de réponses à saisir mais le titre (et l'artiste). */
  setBlindtest() {
    this.form.update((f) => (f ? { ...f, kind: 'blindtest', text: f.text.trim() ? f.text : BLINDTEST_TEXT } : f));
  }

  onFile(event: Event) {
    const input = event.target as HTMLInputElement;
    this.patchForm({ file: input.files?.[0] ?? null, removeMedia: false });
  }

  async saveQuestion() {
    const f = this.form();
    if (!f) return;
    const data = new FormData();
    data.set('themeId', String(f.themeId ?? ''));
    data.set('text', f.text);
    data.set('kind', f.kind);
    data.set('songTitle', f.songTitle);
    data.set('songArtist', f.songArtist);
    data.set('choices', JSON.stringify(f.choices.slice(0, f.choiceCount)));
    data.set('correctIndex', String(f.correctIndex));
    data.set('timeLimit', String(f.timeLimit));
    if (f.file) data.set('media', f.file);
    if (f.removeMedia) data.set('removeMedia', '1');

    this.saving.set(true);
    const request = f.id
      ? this.http.put<Question>(`/api/questions/${f.id}`, data)
      : this.http.post<Question>('/api/questions', data);
    const saved = await this.call(firstValueFrom(request), f.id ? 'Question modifiée' : 'Question ajoutée');
    this.saving.set(false);
    if (saved) {
      this.form.set(null);
      await this.reload();
      this.selectedThemeId.set(saved.themeId);
    }
  }

  async deleteQuestion(q: Question) {
    this.confirming.set(null);
    await this.call(firstValueFrom(this.http.delete(`/api/questions/${q.id}`)), 'Question supprimée');
    await this.reload();
  }

  // ── Barème / partie ──

  async saveSettings() {
    const s = await this.call(firstValueFrom(this.http.put<Settings>('/api/settings', this.settings)), 'Barème enregistré');
    if (s) this.settings = s;
  }

  async resetGame() {
    this.confirming.set(null);
    await this.call(firstValueFrom(this.http.post('/api/game/reset', {})), 'Nouvelle partie prête');
    await this.reload();
  }

  /** Points de l'artiste au blindtest : 50 % des points de base (arrondi comme côté serveur). */
  halfBase() {
    return Math.round(this.settings.basePoints / 2);
  }

  mediaLabel(type: MediaType | null) {
    return type === 'image' ? '🖼️ Image' : type === 'video' ? '🎬 Vidéo' : type === 'audio' ? '🎵 Audio' : '';
  }
}
