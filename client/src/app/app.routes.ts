import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./player/player.component').then((m) => m.PlayerComponent), title: 'Quizz de Noël' },
  { path: 'tele', loadComponent: () => import('./tv/tv.component').then((m) => m.TvComponent), title: 'Quizz de Noël – Télé' },
  {
    path: 'presentateur',
    loadComponent: () => import('./presenter/presenter.component').then((m) => m.PresenterComponent),
    title: 'Quizz de Noël – Présentateur',
  },
  { path: 'admin', loadComponent: () => import('./admin/admin.component').then((m) => m.AdminComponent), title: 'Quizz de Noël – Admin' },
  { path: '**', redirectTo: '' },
];
