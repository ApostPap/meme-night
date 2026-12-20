import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import DecksPage from './pages/DecksPage';
import Home from './pages/Home';
import PlayPage from './pages/PlayPage';
import TvPage from './pages/TvPage';

// Screen fixtures for design work. Only bundled in development.
const PreviewPage = import.meta.env.DEV ? lazy(() => import('./pages/PreviewPage')) : null;

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/tv" element={<TvPage />} />
        <Route path="/play" element={<PlayPage />} />
        <Route path="/deck" element={<DecksPage />} />
        {PreviewPage && (
          <Route
            path="/preview"
            element={
              <Suspense fallback={null}>
                <PreviewPage />
              </Suspense>
            }
          />
        )}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
