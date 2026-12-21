import type { HTMLAttributes } from 'react';

type FormErrorProps = HTMLAttributes<HTMLParagraphElement> & {
  message: string | null;
};

export function FormError({ message, className, ...props }: FormErrorProps) {
  if (!message) return null;
  return (
    <p
      role="alert"
      {...props}
      className={`rounded-md border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger${className ? ` ${className}` : ''}`}
    >
      {message}
    </p>
  );
}
