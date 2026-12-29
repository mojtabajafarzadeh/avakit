import DenoisePage from './pages/DenoisePage';
import HomePage from './pages/HomePage';
import LibraryPage from './pages/LibraryPage';
import ModelsPage from './pages/ModelsPage';
import NoticesPage from './pages/NoticesPage';
import OcrPage from './pages/OcrPage';
import PipelinesPage from './pages/PipelinesPage';
import SettingsPage from './pages/SettingsPage';
import SttPage from './pages/SttPage';
import SummarizePage from './pages/SummarizePage';
import TranslatePage from './pages/TranslatePage';
import TtsPage from './pages/TtsPage';

export default function App() {
  const path = window.location.pathname;
  if (path === '/stt' || path.startsWith('/stt/')) return <SttPage />;
  if (path === '/denoise' || path.startsWith('/denoise/')) return <DenoisePage />;
  if (path === '/tts' || path.startsWith('/tts/')) return <TtsPage />;
  if (path === '/ocr' || path.startsWith('/ocr/')) return <OcrPage />;
  if (path === '/summarize' || path.startsWith('/summarize/')) return <SummarizePage />;
  if (path === '/translate' || path.startsWith('/translate/')) return <TranslatePage />;
  if (path === '/pipelines' || path.startsWith('/pipelines/')) return <PipelinesPage />;
  if (path === '/library' || path.startsWith('/library/')) return <LibraryPage />;
  if (path === '/models' || path.startsWith('/models/')) return <ModelsPage />;
  if (path === '/settings' || path.startsWith('/settings/')) return <SettingsPage />;
  if (path === '/notices' || path.startsWith('/notices/')) return <NoticesPage />;
  return <HomePage />;
}
