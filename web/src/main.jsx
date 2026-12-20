import '@fontsource/anton/400.css';
// Anton has no Greek or Cyrillic. These subsets only download when such letters appear.
import '@fontsource/fira-sans-extra-condensed/greek-900.css';
import '@fontsource/fira-sans-extra-condensed/cyrillic-900.css';
import '@fontsource-variable/bricolage-grotesque';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';

// No StrictMode: its double-run of effects would open two rooms on the TV's first load.
createRoot(document.getElementById('root')).render(<App />);
