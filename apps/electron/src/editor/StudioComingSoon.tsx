import React from 'react';

/** Placeholder while the full Studio workspace is rebuilt. */
export const StudioComingSoon: React.FC = () => (
  <div className="editor-studio-full editor-studio-coming-soon">
    <div className="editor-studio-coming-soon__inner">
      <h1 className="editor-studio-coming-soon__title">Studio</h1>
      <p className="editor-studio-coming-soon__subtitle">Coming soon</p>
      <p className="editor-studio-coming-soon__hint">
        Storyboard-style planning and AI-assisted scene work will return in a future update.
      </p>
    </div>
  </div>
);
