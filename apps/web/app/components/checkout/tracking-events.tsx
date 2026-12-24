import { TRACKING_EVENT_LABELS, type TrackingEvent } from '@app/contracts';
import { Badge } from '~/components/ui/feedback';
import { formatDateTimeIST } from '~/lib/format';

/**
 * What the carrier has reported about a shipment, as its buyer sees it, oldest first: each
 * event with its time, in plain words. It says only what has happened. Nothing that is still
 * to come is listed, and no time is given for it.
 *
 * Shows nothing while there is no event: the facts above it already say how the shipment stands.
 */
export function TrackingEvents({ events }: { events: readonly TrackingEvent[] }) {
  if (events.length === 0) return null;
  return (
    <div className="mt-5 border-t border-border pt-4">
      <h3 className="text-base font-semibold text-ink-muted">What the carrier reported</h3>
      <ol className="mt-1 divide-y divide-border" data-testid="tracking-events">
        {events.map((event, index) => (
          <li
            // An event is known by its place: a shipment that is sent again is booked twice.
            key={index}
            className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-2"
          >
            <span className="flex flex-wrap items-center gap-2 font-semibold">
              {TRACKING_EVENT_LABELS[event.kind]}
              {event.demo ? <Badge tone="demo">Demo</Badge> : null}
            </span>
            <time dateTime={event.at} className="text-sm text-ink-muted">
              {formatDateTimeIST(event.at)}
            </time>
          </li>
        ))}
      </ol>
      {events.some((event) => event.demo) ? (
        <p className="mt-2 max-w-prose text-sm text-ink-muted">
          An event marked “Demo” comes from a simulator: no carrier moved anything.
        </p>
      ) : null}
    </div>
  );
}
