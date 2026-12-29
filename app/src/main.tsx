import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-500.css';
import '@fontsource/dm-sans/latin-600.css';
import '@fontsource/lora/latin-400.css';
import '@fontsource/lora/latin-400-italic.css';
import '@fontsource/lora/latin-500.css';
import './ui/themes.css';
import './ui/base.css';
import './ui/lab/wheel.css';
import './ui/lab/check-in.css';
import './ui/lab/record.css';
import './ui/lab/patterns.css';
import './ui/lab/story.css';
import './ui/lab/stage.css';
import './ui/lab/life.css';
import './ui/lab/week.css';
import './ui/lab/glass.css';
import './ui/lab/look.css';
import './ui/lab/motion.css';
import './ui/lab/journal.css';
import './ui/lab/voice.css';
import './ui/lab/past-questions.css';
import './ui/lab/forms.css';
import './ui/lab/event-form.css';
import './ui/lab/time-field.css';
import './ui/lab/plan.css';
import './ui/lab/dial.css';
import './ui/lab/rail.css';
import './ui/lab/told.css';
import './ui/lab/strips.css';
import './ui/lab/still-true.css';
import './ui/lab/asks.css';
import './ui/lab/season.css';
import './ui/lab/access.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { startApp } from './app.ts';
import { ErrorScreen, Root } from './screens/Root.tsx';

const root = createRoot(document.getElementById('root')!);

startApp().then(
  (app) =>
    root.render(
      <StrictMode>
        <Root app={app} />
      </StrictMode>,
    ),
  (error: unknown) => {
    console.error('Start failed', error);
    root.render(<ErrorScreen />);
  },
);
