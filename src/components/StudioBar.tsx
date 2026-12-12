interface StudioBarProps {
  onOpenLauncher: () => void;
}

const STUDIO_LINKS: ReadonlyArray<{ id: string; label: string; href: string }> = [
  { id: 'studio', label: 'Studio', href: 'https://navigatorslab.com/' },
  { id: 'pdf', label: 'PDF Studio', href: 'https://navigatorslab.com/pdf-studio/' },
  { id: 'tools', label: '24 Tools', href: 'https://navigatorslab.com/tools/' },
  { id: 'insights', label: 'Insights', href: 'https://insights.navigatorslab.com/' },
  { id: 'predictions', label: 'Predictions', href: 'https://predictions.navigatorslab.com/' },
  { id: 'challenge', label: 'Daily Challenge', href: 'https://predictions.navigatorslab.com/challenge' },
];

export function StudioBar({ onOpenLauncher }: StudioBarProps) {
  const isMac =
    typeof navigator !== 'undefined' &&
    /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || '');
  const kbd = isMac ? '⌘K' : 'Ctrl K';

  return (
    <nav className="nl-studio-bar" aria-label="NavigatorsLab Ecosystem">
      <div className="nl-studio-bar-inner">
        <div className="nl-studio-bar-links">
          <span className="nl-studio-bar-brand" aria-hidden="true">NL</span>
          {STUDIO_LINKS.map((item) => {
            const active = item.id === 'pdf';
            return (
              <a
                key={item.id}
                href={item.href}
                className={`nl-studio-bar-link${active ? ' active' : ''}`}
                aria-current={active ? 'page' : undefined}
              >
                {item.label}
              </a>
            );
          })}
        </div>
        <button
          type="button"
          className="nl-studio-bar-cmd"
          onClick={onOpenLauncher}
          aria-label={`Open NavigatorsLab Quick Launcher (${kbd})`}
          title={`Quick jump across NavigatorsLab tools & intelligence (${kbd})`}
        >
          <span className="nl-studio-bar-cmd-label">Quick Jump</span>
          <kbd>{kbd}</kbd>
        </button>
      </div>
    </nav>
  );
}
