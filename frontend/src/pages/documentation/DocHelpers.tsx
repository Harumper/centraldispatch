// SPDX-License-Identifier: AGPL-3.0-or-later
import { ReactNode } from 'react';
import {
  CheckCircleIcon,
  ExclamationTriangleIcon,
  InformationCircleIcon,
} from '@heroicons/react/24/outline';

type AlertType = 'info' | 'warning' | 'success';

interface AlertProps {
  type: AlertType;
  children: ReactNode;
}

const styles: Record<AlertType, string> = {
  info: 'bg-blue-500/10 border-blue-500/30 text-blue-200',
  warning: 'bg-amber-500/10 border-warning-border text-amber-200',
  success: 'bg-green-500/10 border-success-border text-green-200',
};

const icons: Record<AlertType, React.ComponentType<React.SVGProps<SVGSVGElement>>> = {
  info: InformationCircleIcon,
  warning: ExclamationTriangleIcon,
  success: CheckCircleIcon,
};

export function Alert({ type, children }: AlertProps) {
  const Icon = icons[type];

  return (
    <div className={`flex gap-3 p-4 rounded-lg border ${styles[type]} my-4`}>
      <Icon className="h-5 w-5 flex-shrink-0 mt-0.5" />
      <div className="text-sm">{children}</div>
    </div>
  );
}

interface CodeBlockProps {
  children: ReactNode;
  title?: string;
}

export function CodeBlock({ children, title }: CodeBlockProps) {
  return (
    <div className="my-4">
      {title && (
        <div className="bg-surface-tertiary text-neutral text-xs px-3 py-1 rounded-t-lg border-b border-border-secondary">
          {title}
        </div>
      )}
      <pre className={`bg-surface-secondary p-4 overflow-x-auto text-sm text-neutral ${title ? 'rounded-b-lg' : 'rounded-lg'}`}>
        <code>{children}</code>
      </pre>
    </div>
  );
}
