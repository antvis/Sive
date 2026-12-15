"use client";

import type { MessageKey, Translator } from '@shared/i18n';
import { useI18n } from '../../i18n';
import { translateError } from '@shared/i18n';

import type { DynamicToolUIPart, ToolUIPart } from "ai";
import { isToolOutputErrorUIPart } from "ai";
import type { ComponentProps, ReactNode } from "react";

import { Badge } from "../ui/badge";
import {
  Collapsible,
  CollapsibleInlineTrigger,
} from "../ui/collapsible";
import { cn } from "../../lib/utils";
import {
  ClockIcon,
  WrenchIcon,
  XCircleIcon,
} from "lucide-react";
import { isValidElement } from "react";

import { CodeBlock } from "./code-block";

export type ToolProps = ComponentProps<typeof Collapsible>;

export const Tool = ({ className, ...props }: ToolProps) => (
  <Collapsible
    className={cn("group not-prose w-full", className)}
    {...props}
  />
);

export type ToolPart = ToolUIPart | DynamicToolUIPart;

export function getToolErrorText(i18n: Translator, call: ToolPart) {
  if (isToolOutputErrorUIPart(call)) return translateError(i18n.locale, call.errorText);
  if (call.state === "output-denied") return i18n("errors.tool.executionDenied");
}

export type ToolHeaderProps = {
  title: string;
  icon?: ReactNode;
  state: ToolPart["state"];
};

const statusLabelKeys: Partial<Record<ToolPart["state"], MessageKey>> = {
  "approval-requested": "tool.status.awaitingApproval",
  "output-denied": "tool.status.denied",
};

const statusIcons: Partial<Record<ToolPart["state"], ReactNode>> = {
  "approval-requested": <ClockIcon className="size-4 text-yellow-600" />,
  "output-denied": <XCircleIcon className="size-4 text-orange-600" />,
};

export const getStatusBadge = (status: ToolPart["state"], i18n: Translator) => {
  const labelKey = statusLabelKeys[status];
  return labelKey ? (
    <Badge className="gap-1.5 rounded-full border-0 bg-transparent px-0 text-xs text-inherit" variant="secondary">
      {statusIcons[status]}
      {i18n(labelKey)}
    </Badge>
  ) : null;
};

export const ToolHeader = ({ title, icon, state }: ToolHeaderProps) => {
  const i18n = useI18n();
  const running = state === "input-streaming" || state === "input-available";

  return (
    <CollapsibleInlineTrigger endContent={getStatusBadge(state, i18n)}>
      {icon ?? <WrenchIcon className="size-4 text-muted-foreground" aria-hidden />}
      <span className={cn(
        running && "motion-safe:animate-chat-tool-shimmer motion-safe:bg-[linear-gradient(90deg,var(--muted-foreground)_35%,var(--foreground)_50%,var(--muted-foreground)_65%)] motion-safe:bg-size-[200%_100%] motion-safe:bg-clip-text motion-safe:[-webkit-text-fill-color:transparent]"
      )}>{running ? i18n("tool.status.runningTitle", [title]) : title}</span>
    </CollapsibleInlineTrigger>
  );
};

export type ToolInputProps = ComponentProps<"div"> & {
  input: ToolPart["input"];
};

export const ToolInput = ({ className, input, ...props }: ToolInputProps) => {
  const i18n = useI18n();
  return (
    <div className={cn("space-y-2 overflow-hidden", className)} {...props}>
      <h4 className="font-medium text-muted-foreground text-xs uppercase tracking-wide">
        {i18n("tool.input.title")}
      </h4>
      <div className="rounded-md bg-muted/50">
        <CodeBlock code={JSON.stringify(input, null, 2)} language="json" />
      </div>
    </div>
  );
};

export type ToolOutputProps = ComponentProps<"div"> & {
  output: ToolPart["output"];
  errorText: ToolPart["errorText"];
};

function parseToolValue(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const first = value.trimStart()[0];
  if (first !== "{" && first !== "[") return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

export const ToolOutput = ({
  className,
  output,
  errorText,
  ...props
}: ToolOutputProps) => {
  if (!(output || errorText)) {
    return null;
  }

  const value = parseToolValue(output);
  let Output = <div>{value as ReactNode}</div>;

  if (typeof value === "object" && !isValidElement(value)) {
    const code = JSON.stringify(value, (_, item) => parseToolValue(item), 2);
    Output = <CodeBlock code={code} language="json" />;
  } else if (typeof value === "string") {
    Output = <CodeBlock code={value} language="json" />;
  }

  return (
    <div className={className} {...props}>
      <div
        role={errorText ? "alert" : undefined}
        className={cn(
          "overflow-x-auto rounded-md text-sm leading-6",
          errorText && "bg-destructive/10 p-3 whitespace-pre-wrap break-words text-destructive"
        )}
      >
        {errorText || Output}
      </div>
    </div>
  );
};
