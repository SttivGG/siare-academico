import React from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import '@fontsource-variable/fredoka/wght.css';
import '@fontsource-variable/nunito/wght.css';
import { AccountOnly, Layout } from './components/Layout.jsx';
import { startPlayer } from './store/player.js';
import { Home } from './views/Home.jsx';
import { Worlds } from './views/Worlds.jsx';
import { Game } from './views/Game.jsx';
import { Missions } from './views/Missions.jsx';
import { Wardrobe } from './views/Wardrobe.jsx';
import { Profile } from './views/Profile.jsx';
import { Account } from './views/Account.jsx';
import { Library } from './views/Library.jsx';
import { Study } from './views/Study.jsx';
import './styles.css';
import './views/trail.css';

const stopPlayer = startPlayer();
if (import.meta.hot) import.meta.hot.dispose(stopPlayer);

createRoot(document.getElementById('root')).render(<HashRouter future={{ v7_startTransition:true, v7_relativeSplatPath:true }}><Routes>
  <Route element={<Layout/>}>
    <Route index element={<Home/>}/>
    <Route path="mapa" element={<Worlds/>}/>
    <Route path="guia" element={<Study/>}/>
    <Route path="jugar/:subject/:level" element={<Game/>}/>
    <Route path="misiones" element={<Missions/>}/>
    <Route path="vestuario" element={<Wardrobe/>}/>
    <Route path="perfil" element={<Profile/>}/>
    <Route path="cuenta" element={<Account/>}/>
    <Route path="biblioteca" element={<AccountOnly><Library/></AccountOnly>}/>
    <Route path="*" element={<Navigate to="/" replace/>}/>
  </Route>
</Routes></HashRouter>);
