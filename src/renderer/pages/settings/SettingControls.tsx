import { PencilIcon, Trash2Icon } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';
import { useId } from 'react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { useI18n } from '../../i18n';

export function SettingsListHeader({ heading, actions }: { heading: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-2 [&>p]:col-span-full [&>p]:mt-0">
      {heading}
      {actions && <div className="col-start-2 row-start-1">{actions}</div>}
    </header>
  );
}

export function SettingsItemCard({
  title,
  badge,
  actions,
  disabled,
  onEdit,
  onDelete,
  children,
}: {
  title: string;
  badge?: ReactNode;
  actions?: ReactNode;
  disabled: boolean;
  onEdit: () => void;
  onDelete: () => void;
  children: ReactNode;
}) {
  const i18n = useI18n();
  const editLabel = i18n('common.actions.editLabel', [title]);
  const deleteLabel = i18n('common.actions.deleteLabel', [title]);

  return (
    <article className="grid grid-cols-1 gap-3 rounded-lg bg-page p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex min-w-[min(100%,9rem)] flex-1 items-center gap-2">
          <h2 className="m-0 truncate text-base font-semibold" title={title}>
            {title}
          </h2>
          {badge}
        </div>
        <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-1 [&>button:hover]:bg-workspace-control">
          {actions}
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={editLabel}
            title={editLabel}
            disabled={disabled}
            onClick={onEdit}
          >
            <PencilIcon className="size-[16px]" aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={deleteLabel}
            title={deleteLabel}
            disabled={disabled}
            onClick={onDelete}
          >
            <Trash2Icon className="size-[16px]" aria-hidden />
          </Button>
        </div>
      </div>
      {children}
    </article>
  );
}

export function SettingGroup({
  title,
  description,
  action,
  children,
}: {
  title?: string;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section>
      {(title || description || action) && (
        <header className="mb-3 px-1">
          {(title || action) && (
            <div className="flex items-baseline gap-3">
              {title && <h2 className="m-0 text-sm font-semibold text-ink">{title}</h2>}
              {action && <div className="ml-auto shrink-0">{action}</div>}
            </div>
          )}
          {description && <div className="mt-1 text-sm text-muted-foreground">{description}</div>}
        </header>
      )}
      <div className="divide-y divide-line/80 rounded-2xl bg-page px-4">{children}</div>
    </section>
  );
}

export function SettingRow({
  title,
  description,
  children,
}: {
  title: string;
  description: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-16 flex-wrap items-center justify-between gap-x-6 gap-y-2 py-4">
      <div className="min-w-[min(100%,9rem)] flex-1">
        <p className="m-0 text-base font-medium">{title}</p>
        <p className="mt-1 mb-0 text-sm leading-5 text-muted-foreground">{description}</p>
      </div>
      <div className="max-w-full shrink-0">{children}</div>
    </div>
  );
}

export function SettingField({
  label,
  description,
  ...props
}: ComponentProps<typeof Input> & { label: string; description: string }) {
  const id = useId();
  const descriptionId = `${id}-description`;

  return (
    <div className="grid gap-1.5 text-sm">
      <label htmlFor={id} className="text-black dark:text-white">
        {label}
      </label>
      <p id={descriptionId} className="m-0 text-xs text-muted-foreground">
        {description}
      </p>
      <Input {...props} id={id} aria-describedby={descriptionId} />
    </div>
  );
}
