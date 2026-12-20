/** A player's colored initial and name. `status` adds a short trailing word ("in", "judge"). */
export function PlayerTag({ player, status, score, onRemove, size = 'md' }) {
  return (
    <span className={`player-tag size-${size} ${player.connected ? '' : 'is-away'}`}>
      <span className="player-dot" style={{ background: player.color }} aria-hidden="true">
        {player.name.slice(0, 1).toUpperCase()}
      </span>
      <span className="player-name">{player.name}</span>
      {score !== undefined && <span className="player-score">{score}</span>}
      {status && <span className="player-status">{status}</span>}
      {!player.connected && <span className="player-status">away</span>}
      {onRemove && (
        <button type="button" className="player-remove" onClick={onRemove} aria-label={`Remove ${player.name}`}>
          ×
        </button>
      )}
    </span>
  );
}
