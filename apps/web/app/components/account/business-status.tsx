import { BUSINESS_STATUS_LABELS, type BusinessStatus } from '@app/contracts';
import { StatusPill, type Tone } from '~/components/status-pill';

const TONES: Record<BusinessStatus, Tone> = {
  submitted: 'neutral',
  approved: 'success',
  rejected: 'warning',
  suspended: 'danger',
};

/** The status of a business account, as a label that does not rely on colour. */
export function BusinessStatusPill({ status }: { status: BusinessStatus }) {
  return <StatusPill tone={TONES[status]}>{BUSINESS_STATUS_LABELS[status]}</StatusPill>;
}

/** What each status means for the person looking at their own company. */
export const BUSINESS_STATUS_MEANING: Record<BusinessStatus, string> = {
  submitted:
    'Your application has been received. A member of our staff checks every application by hand; until then your account works as a personal account.',
  approved:
    'Your business is verified. Where the store has prices or products for verified businesses, they apply to your account. None are published in this demonstration build yet.',
  rejected:
    'We could not verify the business from the details given. Read the note below, correct the details and send the application again.',
  suspended:
    'This business account has been suspended. Your account works as a personal account until it is reinstated.',
};
