import { Check } from 'lucide-react'
import { cn } from '../../utils/cn'
import { getPasswordChecks } from '../../utils/validation'

/**
 * Calm inline password requirement checklist for registration and password reset.
 */
export function PasswordRequirements({ password, className }) {
  const checks = getPasswordChecks(password)

  return (
    <ul
      aria-label="Password requirements"
      className={cn('grid grid-cols-2 gap-x-3 gap-y-1.5 pt-1', className)}
    >
      {checks.map((item) => (
        <li
          key={item.id}
          className={cn(
            'inline-flex items-center gap-1.5 text-xs transition-colors duration-150',
            item.met ? 'text-forest font-medium' : 'text-forest-muted',
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              'inline-flex h-4 w-4 items-center justify-center rounded-full border transition-colors duration-150',
              item.met
                ? 'bg-sage border-muted-green text-forest'
                : 'bg-surface border-border-subtle text-transparent',
            )}
          >
            <Check className="h-2.5 w-2.5" strokeWidth={2.5} />
          </span>
          <span>{item.label}</span>
        </li>
      ))}
    </ul>
  )
}
