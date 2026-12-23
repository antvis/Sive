import { createContext, useContext } from 'react';

export const SourceNames = createContext<ReadonlyMap<string, string> | undefined>(undefined);

export function TableName({ name }: { name: string }) {
  const names = useContext(SourceNames);
  const separator = name.indexOf('.');
  const dataset = separator > 0 && names?.get(name.slice(0, separator));
  return (
    <>
      {name}
      {dataset && <span className="font-normal text-muted-foreground">（{dataset}）</span>}
    </>
  );
}
