import { instantMinutes } from '../lib/tz';
import { formatTime } from '../lib/format';
import type { EventInstance } from '../lib/types';
import { href, Link } from '../app/router';

/**
 * Le « ruban » de la journée : une frise horaire où chaque rendez-vous est une pastille,
 * et une aiguille ambre qui marque l'instant présent.
 */
export function DayRibbon({ instances, now, date, isToday }: { instances: EventInstance[]; now: Date; date: string; isToday: boolean }) {
  const timed = instances.filter((i) => !i.allDay);
  const startMin = (i: EventInstance) => (i.startDate < date ? 0 : instantMinutes(i.start));
  const endMin = (i: EventInstance) => (i.endDate > date ? 24 * 60 : Math.max(instantMinutes(i.end), startMin(i) + 15));
  const nowMin = instantMinutes(now);
  // La frise couvre au moins 7 h – 23 h, et s'étend pour inclure l'heure actuelle et tous les rendez-vous.
  const firstH = Math.min(7, ...(isToday ? [Math.floor(nowMin / 60)] : []), ...timed.map((i) => Math.floor(startMin(i) / 60)));
  const lastH = Math.max(23, ...timed.map((i) => Math.ceil(endMin(i) / 60)));
  const span = (lastH - firstH) * 60;
  const pos = (m: number) => ((m - firstH * 60) / span) * 100;

  // Répartition sur des couloirs quand des rendez-vous se chevauchent.
  const lanes: number[] = [];
  const placed = timed
    .slice()
    .sort((a, b) => startMin(a) - startMin(b))
    .map((i) => {
      const s = startMin(i);
      let lane = lanes.findIndex((end) => end <= s);
      if (lane < 0) lane = lanes.length;
      lanes[lane] = endMin(i);
      return { i, lane: Math.min(lane, 2) };
    });
  const laneCount = Math.min(3, Math.max(1, lanes.length));
  const hours = Array.from({ length: lastH - firstH + 1 }, (_, k) => firstH + k);

  return (
    <div className="ribbon" style={{ ['--lanes' as string]: laneCount }}>
      <div className="ribbon-track" role="list" aria-label="Frise horaire de la journée">
        {hours.map((h) => (
          <span key={h} className={`ribbon-hour${h % 3 === 0 ? ' major' : ''}${h % 6 === 0 ? ' six' : ''}`} style={{ left: `${pos(h * 60)}%` }} aria-hidden="true">
            <span>{h % 24} h</span>
          </span>
        ))}
        {placed.map(({ i, lane }) => {
          const past = isToday && endMin(i) <= nowMin;
          const current = isToday && startMin(i) <= nowMin && endMin(i) > nowMin;
          const label = `${formatTime(i.startDate < date ? '00:00' : minutesToHHMM(startMin(i)))}, ${i.event.title}`;
          return (
            <Link
              role="listitem"
              key={i.key}
              to={href('agenda', { jour: date, evenement: i.key })}
              className={`ribbon-event${past ? ' past' : ''}${current ? ' current' : ''}`}
              style={{ left: `${pos(startMin(i))}%`, width: `max(${pos(endMin(i)) - pos(startMin(i))}%, 10px)`, ['--lane' as string]: lane }}
              aria-label={label}
              title={label}
            >
              {endMin(i) - startMin(i) >= 60 && <span className="ribbon-event-label">{i.event.title}</span>}
            </Link>
          );
        })}
        {isToday && nowMin >= firstH * 60 && nowMin <= lastH * 60 && (
          <span className="ribbon-now" style={{ left: `${pos(nowMin)}%` }} aria-label={`Maintenant, ${formatTime(minutesToHHMM(nowMin))}`}>
            <span className="ribbon-now-label">{formatTime(minutesToHHMM(nowMin))}</span>
          </span>
        )}
      </div>
    </div>
  );
}

function minutesToHHMM(m: number): string {
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
