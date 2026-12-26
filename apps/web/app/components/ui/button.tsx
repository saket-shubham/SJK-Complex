import type { ButtonHTMLAttributes } from 'react';
import { Link, type LinkProps } from 'react-router';

/**
 * primary    the one main action of a view: the accent with dark text
 * secondary  any other action on a light background: dark outline
 * inverse    an action on the dark header, footer or band: white outline
 */
export type ButtonVariant = 'primary' | 'secondary' | 'inverse';

// 44 px tall, so it is easy to hit with a finger (docs/UI_UX_SPEC.md, touch targets).
const BASE =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-sm px-5 text-base font-semibold transition-colors';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-accent text-ink hover:bg-accent-hover',
  secondary: 'border border-ink bg-surface text-ink hover:bg-sunken',
  inverse: 'border border-white text-white hover:bg-white/15',
};

/**
 * The classes of a button, for the rare element that is neither `Button` nor `ButtonLink`.
 *
 * `extra` is for spacing and sizing. Do not pass a display class such as `hidden` in it: the
 * button already has one, and which of two wins is not ours to choose. Hide a wrapper instead.
 */
export function buttonClasses(variant: ButtonVariant = 'primary', extra = ''): string {
  return `${BASE} ${VARIANTS[variant]} ${extra}`.trim();
}

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
}

/** Does something on this page. `type` is "button" unless the caller says "submit". */
export function Button({ variant = 'primary', className = '', type, ...props }: ButtonProps) {
  return (
    <button type={type ?? 'button'} className={buttonClasses(variant, className)} {...props} />
  );
}

interface ButtonLinkProps extends LinkProps {
  variant?: ButtonVariant;
}

/** Goes to another page, but is styled as a button because it is a main action. */
export function ButtonLink({ variant = 'primary', className = '', ...props }: ButtonLinkProps) {
  return <Link className={buttonClasses(variant, className)} {...props} />;
}

/** Classes for a link inside text: brown, underlined, 5.86:1 against the page background. */
export const TEXT_LINK = 'font-semibold text-link underline underline-offset-2 hover:text-ink';
