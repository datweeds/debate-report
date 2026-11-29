// The ✕ in the corner of every pop-up: a large target that fills red on hover,
// the same in light and dark themes (styles: .dr-close in app/globals.css).
export default function CloseButton({ onClick, label = 'Close', className = '' }: {
  onClick: () => void; label?: string; className?: string;
}) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className={`dr-close ${className}`}>
      <span aria-hidden="true">✕</span>
    </button>
  );
}
