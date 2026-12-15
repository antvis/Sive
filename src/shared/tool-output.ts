export function decodeToolText(text: string): unknown {
  try {
    return JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/gi, ''));
  } catch {
    return text;
  }
}

// Only unwrap containers inside tool results. Keep scalar strings such as IDs intact.
export function parseToolValue(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const text = value.trimStart();
  if (!text.startsWith('{') && !text.startsWith('[') && !text.startsWith('```')) return value;
  const parsed = decodeToolText(value);
  return parsed !== null && typeof parsed === 'object' ? parsed : value;
}
